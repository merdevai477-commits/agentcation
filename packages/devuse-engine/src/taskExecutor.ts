/**
 * Phase 5: Task Execution Engine with Smart Retry.
 *
 * - Runs each Task up to `maxAttempts` (default 2)
 * - Attempt 2 MUST use a different strategy from Attempt 1
 * - Diagnoses splash/process/UAC between attempts (no duplicate spawns)
 * - Tracks agent-spawned child PIDs and kills only those on AbortSignal
 */
import type { AppEntry } from './appIndex';
import type { LaunchOutcome, LaunchResult, LauncherDeps } from './appLauncher';
import type { Task } from './taskPlanner';
import { assertVisibleAndActive } from './visibilityGate';

export type StepEventType = 'step_started' | 'step_progress' | 'step_done' | 'step_failed';

export interface StepEvent {
  type: StepEventType;
  taskId: string;
  label: string;
  stepIndex: number;
  totalSteps: number;
  attempt: number;
  maxAttempts: number;
  source?: string;
  strategy?: string;
  elapsedMs: number;
  ok?: boolean;
  reason?: string;
}

export interface TaskRunResult {
  taskId: string;
  ok: boolean;
  attempts: number;
  strategyUsed: string;
  route: string;
  elapsedMs: number;
  output?: unknown;
  reason?: string;
  detail?: string;
  matchedApp?: string;
  matchedKind?: string;
  matchedTarget?: string;
  outcome?: LaunchOutcome;
}

export interface AttemptOutcome {
  ok: boolean;
  strategyUsed: string;
  route: string;
  pid?: number;
  sawSplash?: boolean;
  reason?: string;
  detail?: string;
  output?: unknown;
  matchedApp?: string;
  matchedKind?: string;
  matchedTarget?: string;
  outcome?: LaunchOutcome;
}

export type TaskAttemptRunner = (
  task: Task,
  ctx: { attempt: number; excludeStrategies: string[]; signal?: AbortSignal },
) => Promise<AttemptOutcome>;

const activeChildPids = new Set<number>();

export function trackSpawnedPid(pid: number | undefined): void {
  if (typeof pid === 'number' && pid > 0) activeChildPids.add(pid);
}

export function killTrackedChildPids(): number {
  let killed = 0;
  for (const pid of activeChildPids) {
    try {
      process.kill(pid);
      killed += 1;
    } catch {
      // already exited
    }
    activeChildPids.delete(pid);
  }
  return killed;
}

/**
 * Execute a single Task with up to `maxAttempts` (default 2), guaranteeing
 * that Attempt 2 excludes the strategy used in Attempt 1.
 */
export async function executeTaskWithRetry(
  task: Task,
  runner: TaskAttemptRunner,
  options: {
    stepIndex: number;
    totalSteps: number;
    signal?: AbortSignal;
    onEvent?: (ev: StepEvent) => void;
    now?: () => number;
  },
): Promise<TaskRunResult> {
  await assertVisibleAndActive(task.label);
  const now = options.now ?? (() => Date.now());
  const t0 = now();
  const maxAttempts = Math.min(2, Math.max(1, task.maxAttempts || 2));
  const excludeStrategies: string[] = [];
  let lastOutcome: AttemptOutcome = {
    ok: false,
    strategyUsed: 'none',
    route: 'none',
    reason: 'unknown',
  };
  let attempts = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (options.signal?.aborted) {
      killTrackedChildPids();
      const elapsedMs = now() - t0;
      options.onEvent?.({
        type: 'step_failed',
        taskId: task.id,
        label: task.label,
        stepIndex: options.stepIndex,
        totalSteps: options.totalSteps,
        attempt,
        maxAttempts,
        elapsedMs,
        ok: false,
        reason: 'aborted',
      });
      return {
        taskId: task.id,
        ok: false,
        attempts: attempt - 1,
        strategyUsed: 'none',
        route: lastOutcome.route,
        elapsedMs,
        reason: 'aborted',
        detail: 'Cancelled by emergency stop.',
      };
    }

    attempts = attempt;
    options.onEvent?.({
      type: attempt === 1 ? 'step_started' : 'step_progress',
      taskId: task.id,
      label: task.label,
      stepIndex: options.stepIndex,
      totalSteps: options.totalSteps,
      attempt,
      maxAttempts,
      elapsedMs: now() - t0,
    });

    if (now() - t0 > task.timeoutMs) {
      lastOutcome = {
        ok: false,
        strategyUsed: lastOutcome.strategyUsed,
        route: lastOutcome.route,
        reason: 'timeout',
        detail: `Task exceeded ${task.timeoutMs}ms budget.`,
      };
      break;
    }

    lastOutcome = await runner(task, {
      attempt,
      excludeStrategies: [...excludeStrategies],
      signal: options.signal,
    });

    if (lastOutcome.pid) trackSpawnedPid(lastOutcome.pid);

    if (lastOutcome.ok) {
      const elapsedMs = now() - t0;
      options.onEvent?.({
        type: 'step_done',
        taskId: task.id,
        label: task.label,
        stepIndex: options.stepIndex,
        totalSteps: options.totalSteps,
        attempt,
        maxAttempts,
        strategy: lastOutcome.strategyUsed,
        source: lastOutcome.route,
        elapsedMs,
        ok: true,
      });
      return {
        taskId: task.id,
        ok: true,
        attempts,
        strategyUsed: lastOutcome.strategyUsed,
        route: lastOutcome.route,
        elapsedMs,
        output: lastOutcome.output,
        matchedApp: lastOutcome.matchedApp,
        matchedKind: lastOutcome.matchedKind,
        matchedTarget: lastOutcome.matchedTarget,
        outcome: lastOutcome.outcome,
      };
    }

    // Do not retry UAC/elevation or ambiguity
    if (lastOutcome.reason === 'elevation' || lastOutcome.reason === 'ambiguous') {
      break;
    }
    if (lastOutcome.strategyUsed && lastOutcome.strategyUsed !== 'none') {
      excludeStrategies.push(lastOutcome.strategyUsed);
    }
  }

  const elapsedMs = now() - t0;
  options.onEvent?.({
    type: 'step_failed',
    taskId: task.id,
    label: task.label,
    stepIndex: options.stepIndex,
    totalSteps: options.totalSteps,
    attempt: attempts,
    maxAttempts,
    strategy: lastOutcome.strategyUsed,
    source: lastOutcome.route,
    elapsedMs,
    ok: false,
    reason: lastOutcome.reason,
  });

  return {
    taskId: task.id,
    ok: false,
    attempts,
    strategyUsed: lastOutcome.strategyUsed,
    route: lastOutcome.route,
    elapsedMs,
    reason: lastOutcome.reason,
    detail: lastOutcome.detail,
    matchedApp: lastOutcome.matchedApp,
    matchedKind: lastOutcome.matchedKind,
    matchedTarget: lastOutcome.matchedTarget,
    outcome: lastOutcome.outcome,
  };
}

/**
 * Run a TaskPlan respecting `dependsOn`: independent tasks run in parallel,
 * dependent tasks run sequentially after their dependencies succeed.
 */
export async function executeTaskPlan(
  tasks: Task[],
  runner: TaskAttemptRunner,
  options: {
    signal?: AbortSignal;
    onEvent?: (ev: StepEvent) => void;
  } = {},
): Promise<TaskRunResult[]> {
  const results = new Map<string, TaskRunResult>();
  const remaining = new Set(tasks.map((t) => t.id));
  const indexMap = new Map(tasks.map((t, i) => [t.id, i + 1]));

  while (remaining.size > 0) {
    if (options.signal?.aborted) {
      killTrackedChildPids();
      break;
    }

    const ready = tasks.filter((t) => {
      if (!remaining.has(t.id)) return false;
      return t.dependsOn.every((dep) => {
        const r = results.get(dep);
        return r !== undefined;
      });
    });

    if (ready.length === 0) break;

    const batch = await Promise.all(
      ready.map(async (t) => {
        // If a dependency failed and task isn't skip-tolerant, fail fast
        const failedDep = t.dependsOn.find((d) => results.get(d)?.ok === false);
        if (failedDep && t.onFail !== 'skip') {
          const skipped: TaskRunResult = {
            taskId: t.id,
            ok: false,
            attempts: 0,
            strategyUsed: 'none',
            route: 'none',
            elapsedMs: 0,
            reason: 'dependency_failed',
            detail: `Skipped because "${failedDep}" failed.`,
          };
          return skipped;
        }
        return executeTaskWithRetry(t, runner, {
          stepIndex: indexMap.get(t.id) ?? 1,
          totalSteps: tasks.length,
          signal: options.signal,
          onEvent: options.onEvent,
        });
      }),
    );

    for (const r of batch) {
      results.set(r.taskId, r);
      remaining.delete(r.taskId);
    }
  }

  return tasks.map(
    (t) =>
      results.get(t.id) ?? {
        taskId: t.id,
        ok: false,
        attempts: 0,
        strategyUsed: 'none',
        route: 'none',
        elapsedMs: 0,
        reason: 'aborted',
      },
  );
}

export type { AppEntry, LaunchResult, LauncherDeps };
