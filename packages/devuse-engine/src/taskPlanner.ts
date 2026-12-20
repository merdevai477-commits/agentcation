/**
 * Phase 2: Rule-First Task Planner with Strict Zod Validation.
 *
 * Converts a ParsedCommand into a validated Task[] DAG:
 * - Independent steps (e.g. "افتح كلود وجيت هب") have dependsOn: [] (parallel).
 * - Dependent steps (e.g. "افتح كيرسر وبعدين افتح مشروع X") chain via dependsOn.
 * - Any LLM-generated plan is strictly validated via Zod before execution.
 */
import { z } from 'zod';

import type { ParsedCommand } from './commandParser';
import { validateSafeCommand } from './localTools';

export const ALLOWED_PLAN_TOOLS = [
  'open_app',
  'open_url',
  'focus_app',
  'open_project',
  'launch_emulator',
  'run_in_terminal',
  'type_text',
  'press_keys',
  'describe_screen',
  'ask_in_app',
  'vlm_step',
] as const;

export type PlanTool = (typeof ALLOWED_PLAN_TOOLS)[number];

export const SuccessCheckSchema = z.object({
  kind: z.enum(['window', 'process', 'port', 'file', 'foreground', 'none']),
  value: z.string().max(200).optional(),
});

export const TaskSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(120).default('Task'),
  tool: z.enum(ALLOWED_PLAN_TOOLS),
  args: z.record(z.string(), z.unknown()),
  dependsOn: z.array(z.string()).max(10),
  successCheck: SuccessCheckSchema,
  timeoutMs: z.number().int().min(500).max(60_000),
  maxAttempts: z.number().int().min(1).max(2),
  onFail: z.enum(['retry_alt', 'ask_user', 'handoff_vlm', 'skip']),
});

export const TaskPlanSchema = z.object({
  tasks: z.array(TaskSchema).min(1).max(12),
});

export type SuccessCheck = z.infer<typeof SuccessCheckSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type TaskPlan = z.infer<typeof TaskPlanSchema>;

const FORBIDDEN_URL_SCHEME_RE = /^(?:file|javascript|ms-msdt|data|vbscript):/i;
const SHELL_META_RE = /[;&|`$<>]/;

/**
 * Validate a raw TaskPlan object (e.g. from Brain LLM) with strict tool, URL,
 * and command-safety checks. Returns null if invalid.
 */
export function validateTaskPlan(raw: unknown): { ok: true; plan: TaskPlan } | { ok: false; error: string } {
  const parsed = TaskPlanSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
  }

  const ids = new Set(parsed.data.tasks.map((t) => t.id));
  for (const task of parsed.data.tasks) {
    for (const dep of task.dependsOn) {
      if (!ids.has(dep) || dep === task.id) {
        return { ok: false, error: `Invalid dependency "${dep}" in task "${task.id}".` };
      }
    }
    if (task.tool === 'open_url') {
      const url = String(task.args.url ?? '');
      if (FORBIDDEN_URL_SCHEME_RE.test(url) || !/^https:\/\/[^\s"<>|]+$/i.test(url)) {
        return { ok: false, error: `Disallowed URL in open_url: "${url}"` };
      }
    }
    if (task.tool === 'run_in_terminal') {
      const cmd = String(task.args.script ?? task.args.command ?? '');
      const safe = validateSafeCommand(cmd);
      if (!safe.allowed) {
        return { ok: false, error: `Blocked terminal command: ${safe.reason}` };
      }
    }
    if (task.tool === 'open_app' || task.tool === 'focus_app') {
      const q = String(task.args.query ?? '');
      if (!q.trim() || SHELL_META_RE.test(q)) {
        return { ok: false, error: `Invalid app query in ${task.tool}.` };
      }
    }
  }
  return { ok: true, plan: parsed.data };
}

function singleToTasks(cmd: ParsedCommand, startIdx: number, deps: string[]): Task[] {
  const id = `t${startIdx}`;
  switch (cmd.intent) {
    case 'open_app': {
      const tasks: Task[] = [
        {
          id,
          label: `فتح ${cmd.slots.app ?? cmd.rawText}`,
          tool: 'open_app',
          args: { query: cmd.slots.app ?? cmd.rawText, rawText: cmd.rawText },
          dependsOn: [...deps],
          successCheck: { kind: 'window', value: cmd.slots.app },
          timeoutMs: 12_000,
          maxAttempts: 2,
          onFail: 'retry_alt',
        },
      ];
      if (cmd.slots.extraApps) {
        cmd.slots.extraApps.forEach((extra, offset) => {
          tasks.push({
            id: `t${startIdx + 1 + offset}`,
            label: `فتح ${extra}`,
            tool: 'open_app',
            args: { query: extra, rawText: extra },
            dependsOn: [...deps], // independent -> runs in parallel
            successCheck: { kind: 'window', value: extra },
            timeoutMs: 12_000,
            maxAttempts: 2,
            onFail: 'retry_alt',
          });
        });
      }
      return tasks;
    }
    case 'open_url':
      return [
        {
          id,
          label: `فتح ${cmd.slots.url ?? 'الرابط'}`,
          tool: 'open_url',
          args: { url: cmd.slots.url ?? '', query: cmd.slots.app ?? cmd.rawText },
          dependsOn: [...deps],
          successCheck: { kind: 'process', value: 'chrome' },
          timeoutMs: 8_000,
          maxAttempts: 2,
          onFail: 'handoff_vlm',
        },
      ];
    case 'focus_app':
      return [
        {
          id,
          label: `إظهار ${cmd.slots.app ?? ''}`,
          tool: 'focus_app',
          args: {
            query: cmd.slots.app ?? cmd.rawText,
            ...(cmd.slots.windowTitleRegex ? { windowTitleRegex: cmd.slots.windowTitleRegex } : {}),
          },
          dependsOn: [...deps],
          successCheck: { kind: 'foreground', value: cmd.slots.app },
          timeoutMs: 6_000,
          maxAttempts: 1,
          onFail: 'ask_user',
        },
      ];
    case 'open_project':
      return [
        {
          id,
          label: `فتح مشروع ${cmd.slots.project ?? ''}`,
          tool: 'open_project',
          args: { project: cmd.slots.project ?? '', editor: cmd.slots.app ?? 'Cursor' },
          dependsOn: [...deps],
          successCheck: { kind: 'window', value: cmd.slots.project },
          timeoutMs: 12_000,
          maxAttempts: 2,
          onFail: 'ask_user',
        },
      ];
    case 'launch_emulator':
      return [
        {
          id,
          label: 'تشغيل Android Emulator',
          tool: 'launch_emulator',
          args: { query: cmd.slots.query ?? 'pixel' },
          dependsOn: [...deps],
          successCheck: { kind: 'process', value: 'qemu-system' },
          timeoutMs: 15_000,
          maxAttempts: 1,
          onFail: 'skip',
        },
      ];
    case 'run_in_terminal':
      return [
        {
          id,
          label: `تشغيل ${cmd.slots.script ?? ''}`,
          tool: 'run_in_terminal',
          args: { script: cmd.slots.script ?? '' },
          dependsOn: [...deps],
          successCheck: { kind: 'process', value: 'powershell' },
          timeoutMs: 15_000,
          maxAttempts: 1,
          onFail: 'ask_user',
        },
      ];
    case 'type_text':
      return [
        {
          id,
          label: `كتابة نص`,
          tool: 'type_text',
          args: { text: cmd.slots.text ?? '' },
          dependsOn: [...deps],
          successCheck: { kind: 'none' },
          timeoutMs: 5_000,
          maxAttempts: 1,
          onFail: 'handoff_vlm',
        },
      ];
    case 'press_keys':
      return [
        {
          id,
          label: `ضغط ${cmd.slots.keys ?? ''}`,
          tool: 'press_keys',
          args: { keys: cmd.slots.keys ?? '' },
          dependsOn: [...deps],
          successCheck: { kind: 'none' },
          timeoutMs: 5_000,
          maxAttempts: 1,
          onFail: 'handoff_vlm',
        },
      ];
    case 'ask_in_app':
      return [
        {
          id,
          label: `سؤال في ${cmd.slots.app ?? ''}`,
          tool: 'ask_in_app',
          args: {
            app: cmd.slots.app ?? '',
            question: cmd.slots.question ?? '',
            readReply: cmd.slots.target === 'active_window',
          },
          dependsOn: [...deps],
          successCheck: { kind: 'window', value: cmd.slots.app },
          timeoutMs: 45_000,
          maxAttempts: 1,
          onFail: 'handoff_vlm',
        },
      ];
    case 'describe_screen':
      return [
        {
          id,
          label: 'وصف الشاشة',
          tool: 'describe_screen',
          args: {
            query: cmd.slots.question ?? cmd.rawText,
            target: cmd.slots.target ?? 'screen',
          },
          dependsOn: [...deps],
          successCheck: { kind: 'none' },
          timeoutMs: 30_000,
          maxAttempts: 1,
          onFail: 'handoff_vlm',
        },
      ];
    default:
      return [
        {
          id,
          label: cmd.rawText.slice(0, 40),
          tool: 'vlm_step',
          args: { instruction: cmd.rawText },
          dependsOn: [...deps],
          successCheck: { kind: 'none' },
          timeoutMs: 45_000,
          maxAttempts: 1,
          onFail: 'handoff_vlm',
        },
      ];
  }
}

/** Build a validated TaskPlan deterministically from a ParsedCommand. */
export function buildRuleTaskPlan(cmd: ParsedCommand): TaskPlan | null {
  if (cmd.intent === 'chat' && cmd.needsLlm) return null;
  if (cmd.intent === 'compound' && cmd.slots.steps && cmd.slots.steps.length > 0) {
    const isSequential =
      /(?:بعدين|بعدها|بعد\s+كده|بعد\s+ما\s+تخلص|ثم|\bthen\b|\bafter\b)/i.test(
        cmd.normalizedText,
      ) || cmd.slots.steps.some((s) => s.intent !== 'open_app' && s.intent !== 'open_url');
    const tasks: Task[] = [];
    let prevIds: string[] = [];
    for (const step of cmd.slots.steps) {
      const created = singleToTasks(step, tasks.length + 1, isSequential ? prevIds : []).map(
        (t) => ({
          ...t,
          onFail: 'skip' as const,
        }),
      );
      tasks.push(...created);
      prevIds = created.map((t) => t.id);
    }
    const v = validateTaskPlan({ tasks });
    return v.ok ? v.plan : null;
  }
  const tasks = singleToTasks(cmd, 1, []);
  const v = validateTaskPlan({ tasks });
  return v.ok ? v.plan : null;
}
