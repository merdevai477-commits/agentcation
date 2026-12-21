import { setPathsAdapter, type EngineAdapters, type GatewayErrorCode } from './adapters';
import { AppIndexService } from './appIndex';
import { openWebUrl, realDeps } from './appLauncher';
import { setAppLogger } from './appLogger';
import { askInApp, realAskInAppDeps } from './askInApp';
import { parseCommand } from './commandParser';
import { runCommandPipeline, type PipelineRunOptions } from './commandPipeline';
import { findProject, openCursor } from './localTools';
import { LocationMemoryService } from './locationMemory';
import { validateGatewayPlan } from './planValidator';
import { stopPsWorker } from './psWorker';
import { executeTaskPlan, type StepEvent } from './taskExecutor';
import type { Task } from './taskPlanner';
import { pressKeys, typeText } from './typingTools';
import { arrangeWindowsSideBySide } from './winInput';
import {
  beginUserSession,
  clampArmingDelayMs,
  endUserSession,
  lockGateOnStop,
  setVisibilityUiBridge,
} from './visibilityGate';

export interface TaskView {
  id: string;
  label: string;
  tool: string;
}

export interface StepOutcomeView {
  launched: boolean;
  foreground: boolean;
  ready: boolean;
  fallback?: string;
  reason?: string;
}

export type EngineEvent =
  | { type: 'arming'; id: string; remainingMs: number }
  | { type: 'plan'; id: string; tasks: TaskView[] }
  | {
      type: 'step_started' | 'step_progress' | 'step_done' | 'step_failed';
      id: string;
      taskId: string;
      label: string;
      stepIndex: number;
      totalSteps: number;
      elapsedMs: number;
      strategy?: string;
      outcome?: StepOutcomeView;
    }
  | { type: 'question'; id: string; text: string; options: string[] }
  | { type: 'needs_confirmation'; id: string; action: string; risk: 'low' | 'high' }
  | { type: 'describe_result'; id: string; text: string; thumbnailDataUrl?: string }
  | { type: 'result'; id: string; ok: boolean; summary: string };

export interface SubmitCommandInput {
  id: string;
  sessionId: string;
  text: string;
}

export interface DevuseEngine {
  submitCommand(input: SubmitCommandInput): AsyncIterable<EngineEvent>;
  answer(id: string, value: string): void;
  confirm(id: string, approved: boolean): void;
  stop(id?: string): void;
}

export const VLM_UNAVAILABLE_MESSAGE =
  "this needs visual control, which isn't available in this version";

interface ActiveRun {
  id: string;
  sessionId: string;
  controller: AbortController;
  pendingAnswer?: (value: string) => void;
  pendingConfirm?: (approved: boolean) => void;
}

class AsyncEventQueue<T> implements AsyncIterable<T> {
  private readonly buffer: T[] = [];
  private readonly waiters: Array<(res: IteratorResult<T>) => void> = [];
  private closed = false;

  push(item: T): void {
    if (this.closed) return;
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter({ value: item, done: false });
    } else {
      this.buffer.push(item);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      if (waiter) waiter({ value: undefined as unknown as T, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: (): Promise<IteratorResult<T>> => {
        if (this.buffer.length > 0) {
          const item = this.buffer.shift()!;
          return Promise.resolve({ value: item, done: false });
        }
        if (this.closed) {
          return Promise.resolve({ value: undefined as unknown as T, done: true });
        }
        return new Promise<IteratorResult<T>>((resolve) => {
          this.waiters.push(resolve);
        });
      },
    };
  }
}

function mapStepEvent(commandId: string, ev: StepEvent): EngineEvent {
  return {
    type: ev.type,
    id: commandId,
    taskId: ev.taskId,
    label: ev.label,
    stepIndex: ev.stepIndex,
    totalSteps: ev.totalSteps,
    elapsedMs: ev.elapsedMs,
    strategy: ev.strategy,
    outcome: ev.reason
      ? {
          launched: ev.ok === true,
          foreground: ev.ok === true,
          ready: ev.ok === true,
          reason: ev.reason,
        }
      : undefined,
  };
}

function formatGatewayError(code: GatewayErrorCode): string {
  switch (code) {
    case 'unauthenticated':
      return 'Please sign in to use the Devuse Brain. / يرجى تسجيل الدخول لاستخدام Brain.'
    case 'disabled':
      return 'Devuse Brain is currently disabled on the server. / خدمة Brain معطلة حالياً.'
    case 'rate_limited':
      return 'Too many Brain requests. Please wait a moment. / تم تجاوز حد الطلبات مؤقتاً.'
    case 'spend_cap_reached':
      return 'Daily Brain limit reached. Local commands still work. / تم الوصول للحد اليومي.'
    case 'invalid_plan':
      return 'Brain returned an invalid plan and it was blocked. / تم رفض خطة غير صالحة.'
    case 'unreachable':
      return 'Brain unreachable. Local commands still work. / تعذر الاتصال بالخادم، الأوامر المحلية تعمل.'
    default:
      return 'Brain unavailable right now. Local commands still work. / تعذر تشغيل Brain حالياً.'
  }
}

export function createDevuseEngine(
  adapters: EngineAdapters = {},
  pipelineRunner: typeof runCommandPipeline = runCommandPipeline,
): DevuseEngine {
  if (adapters.logger) setAppLogger(adapters.logger);
  if (adapters.paths) setPathsAdapter(adapters.paths);
  if (adapters.visibility) setVisibilityUiBridge(adapters.visibility);

  let activeRun: ActiveRun | null = null;

  function applySettings(): {
    armingDelayMs: number;
    describeModelName?: string;
    vlmBaseUrl?: string;
  } {
    const settings = adapters.settings?.getSettings();
    return {
      armingDelayMs: clampArmingDelayMs(settings?.armingDelayMs ?? 3000),
      describeModelName: settings?.describeModelName,
      vlmBaseUrl: settings?.vlmBaseUrl,
    };
  }

  return {
    submitCommand(input: SubmitCommandInput): AsyncIterable<EngineEvent> {
      const queue = new AsyncEventQueue<EngineEvent>();

      if (activeRun !== null) {
        queue.push({
          type: 'result',
          id: input.id,
          ok: false,
          summary: 'A command is already running. Stop it or wait for it to finish.',
        });
        queue.close();
        return queue;
      }

      const controller = new AbortController();
      const run: ActiveRun = {
        id: input.id,
        sessionId: input.sessionId,
        controller,
      };
      activeRun = run;

      void (async () => {
        try {
          const { armingDelayMs, describeModelName, vlmBaseUrl } = applySettings();
          const settings = adapters.settings?.getSettings();
          const allowedProjectDirs = settings?.allowedProjectDirs ?? [];
          const directDisabled = adapters.disableDirectProvider === true;
          const vlmApiKey =
            !directDisabled && adapters.secrets
              ? await Promise.resolve(adapters.secrets.getSecret('vlmApiKey'))
              : undefined;

          const preParsed = parseCommand(input.text);
          const isDescribeRequest =
            preParsed.intent === 'describe_screen' ||
            /وصف المشكل[ةه]|ايه المشكل[ةه]|إيه المشكل[ةه]|ما المشكل[ةه]|اوصف الشاش[ةه]|اشرح الخط[أا]|شايف ا[يي]ه?|بص على الشاش[ةه]|قولي شايف|describe.*screen|describe.*problem|what.*see|what.*error/i.test(
              input.text,
            );

          const isVisualClickRequest =
            !isDescribeRequest &&
            /^(اضغط|دوس|كليك|انقر|click|press)\s+(على|علي|on|the)?\s*.+/i.test(
              input.text.trim(),
            );

          if (isVisualClickRequest && adapters.model?.locate && adapters.capture?.capturePrimaryScreenDataUrl && adapters.clickAt) {
            const hasConsent = settings?.visionConsentGranted === true;
            if (!hasConsent) {
              const granted = adapters.requestVisionConsent
                ? await adapters.requestVisionConsent()
                : false;
              if (!granted) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: 'تم إلغاء التحكم بالماوس لعدم منح الإذن. / Screen consent declined.',
                });
                return;
              }
            }
            queue.push({
              type: 'step_started',
              id: input.id,
              taskId: 'visual-click',
              label: settings?.language === 'en' ? 'Locating target on screen' : 'تحديد العنصر على الشاشة',
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: 0,
            });
            const t0 = Date.now();
            const imageDataUrl = await adapters.capture.capturePrimaryScreenDataUrl();
            if (!imageDataUrl) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: 'تعذر التقاط الشاشة. / Could not capture screen.',
              });
              return;
            }
            const locRes = await adapters.model.locate({
              taskType: 'locate',
              text: input.text,
              imageDataUrl,
              locale: settings?.language ?? 'ar',
              clientVersion: adapters.clientVersion ?? '0.1.8',
            });
            if (!locRes.ok) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: formatGatewayError(locRes.error),
              });
              return;
            }
            if (!locRes.target.found) {
              queue.push({
                type: 'step_failed',
                id: input.id,
                taskId: 'visual-click',
                label: input.text,
                stepIndex: 0,
                totalSteps: 1,
                elapsedMs: Date.now() - t0,
                outcome: { launched: false, foreground: false, ready: false, reason: locRes.target.reason },
              });
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: `لم أجد العنصر على الشاشة: ${locRes.target.reason}`,
              });
              return;
            }
            const clickRes = await adapters.clickAt(locRes.target.xNorm, locRes.target.yNorm);
            queue.push({
              type: clickRes.ok ? 'step_done' : 'step_failed',
              id: input.id,
              taskId: 'visual-click',
              label: locRes.target.label,
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: Date.now() - t0,
              strategy: 'visual_mouse_click',
              outcome: {
                launched: clickRes.ok,
                foreground: clickRes.ok,
                ready: clickRes.ok,
                reason: clickRes.reason,
              },
            });
            queue.push({
              type: 'result',
              id: input.id,
              ok: clickRes.ok,
              summary: clickRes.ok
                ? `تم الضغط على "${locRes.target.label}" بالماوس.`
                : clickRes.reason || 'تعذر الضغط بالماوس.',
            });
            return;
          }

          if (isDescribeRequest) {
            if (adapters.disableDescribeScreen) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: 'not available in this version',
              });
              return;
            }
            if (!adapters.model?.describe || !adapters.capture?.capturePrimaryScreenDataUrl) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: 'Screen description is not configured in this build.',
              });
              return;
            }
            const hasConsent = settings?.visionConsentGranted === true;
            if (!hasConsent) {
              const granted = adapters.requestVisionConsent
                ? await adapters.requestVisionConsent()
                : false;
              if (!granted) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: 'تم إلغاء وصف الشاشة لعدم منح الإذن. / Screen capture consent declined.',
                });
                return;
              }
            }
            queue.push({
              type: 'step_started',
              id: input.id,
              taskId: 'describe',
              label: settings?.language === 'en' ? 'Analyzing screen' : 'تحليل الشاشة ووصف المشكلة',
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: 0,
            });
            const t0 = Date.now();
            const imageDataUrl = await adapters.capture.capturePrimaryScreenDataUrl();
            if (!imageDataUrl) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: 'تعذر التقاط الشاشة. / Could not capture screen.',
              });
              return;
            }
            const descRes = await adapters.model.describe({
              taskType: 'describe',
              text: input.text,
              imageDataUrl,
              locale: settings?.language ?? 'ar',
              clientVersion: adapters.clientVersion ?? '0.1.4',
            });
            if (!descRes.ok) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: formatGatewayError(descRes.error),
              });
              return;
            }
            queue.push({
              type: 'step_done',
              id: input.id,
              taskId: 'describe',
              label: settings?.language === 'en' ? 'Screen analyzed' : 'تم تحليل الشاشة',
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: Date.now() - t0,
              outcome: { launched: true, foreground: true, ready: true },
            });
            queue.push({
              type: 'describe_result',
              id: input.id,
              text: descRes.summary,
              thumbnailDataUrl: imageDataUrl,
            });
            queue.push({
              type: 'result',
              id: input.id,
              ok: true,
              summary: descRes.summary,
            });
            return;
          }

          const isDirectChromeRequest =
            adapters.openChrome &&
            /^(افتح|شغل|open)?\s*(جوجل\s*)?(كروم|كروا|chrome|google\s*chrome)$/i.test(
              input.text.trim(),
            );
          if (isDirectChromeRequest && adapters.openChrome) {
            queue.push({
              type: 'step_started',
              id: input.id,
              taskId: 'chrome',
              label: 'Google Chrome',
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: 0,
            });
            const t0 = Date.now();
            const chromeRes = await adapters.openChrome();
            queue.push({
              type: chromeRes.ok ? 'step_done' : 'step_failed',
              id: input.id,
              taskId: 'chrome',
              label: chromeRes.profileName ? `Chrome (${chromeRes.profileName})` : 'Google Chrome',
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: Date.now() - t0,
              strategy: 'chrome_profile',
              outcome: {
                launched: chromeRes.ok,
                foreground: chromeRes.ok,
                ready: chromeRes.ok,
                reason: chromeRes.reason,
              },
            });
            queue.push({
              type: 'result',
              id: input.id,
              ok: chromeRes.ok,
              summary: chromeRes.ok
                ? chromeRes.profileName
                  ? `تم فتح كروم بحساب ${chromeRes.profileName}`
                  : 'تم فتح جوجل كروم.'
                : chromeRes.reason || 'تعذر فتح جوجل كروم.',
            });
            return;
          }

          beginUserSession(input.text.slice(0, 64), {
            totalSteps: 1,
            armingDelayMs,
          });

          if (armingDelayMs > 0) {
            let remaining = armingDelayMs;
            while (remaining > 0) {
              if (controller.signal.aborted) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: 'Cancelled before execution.',
                });
                return;
              }
              queue.push({ type: 'arming', id: input.id, remainingMs: remaining });
              const slice = Math.min(1000, remaining);
              await new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, slice);
                controller.signal.addEventListener(
                  'abort',
                  () => {
                    clearTimeout(timer);
                    resolve();
                  },
                  { once: true },
                );
              });
              remaining -= slice;
            }
          }

          if (controller.signal.aborted) {
            queue.push({
              type: 'result',
              id: input.id,
              ok: false,
              summary: 'Cancelled by user.',
            });
            return;
          }

          const userDir = adapters.paths?.getUserDataDir();
          const index = new AppIndexService(
            userDir ? `${userDir}/app-index.json` : undefined,
          );
          const locations = new LocationMemoryService(
            userDir ? `${userDir}/app-locations.json` : undefined,
          );

          const opts: PipelineRunOptions = {
            index,
            locations,
            deps: adapters.resolveChromeProfile
              ? { ...realDeps, resolveChromeProfile: adapters.resolveChromeProfile }
              : undefined,
            signal: controller.signal,
            vlmBaseUrl: directDisabled ? undefined : vlmBaseUrl,
            vlmApiKey,
            describeModelName: directDisabled ? undefined : describeModelName,
            onPlanPreview: (plan) => {
              queue.push({
                type: 'plan',
                id: input.id,
                tasks: plan.tasks.map((t) => ({
                  id: t.id,
                  label: t.label,
                  tool: t.tool,
                })),
              });
            },
            onEvent: (ev) => {
              queue.push(mapStepEvent(input.id, ev));
            },
          };

          const res = await pipelineRunner(input.text, opts);

          if (controller.signal.aborted) {
            queue.push({
              type: 'result',
              id: input.id,
              ok: false,
              summary: 'Stopped by user.',
            });
            return;
          }

          if (res.ambiguousQuestion) {
            const candidates = res.taskResults
              .flatMap((r) => (r.detail ? [r.detail] : []))
              .slice(0, 4);
            queue.push({
              type: 'question',
              id: input.id,
              text: res.ambiguousQuestion,
              options: candidates,
            });
            const answer = await new Promise<string>((resolve) => {
              run.pendingAnswer = resolve;
              controller.signal.addEventListener('abort', () => resolve(''), {
                once: true,
              });
            });
            run.pendingAnswer = undefined;
            if (!answer || controller.signal.aborted) {
              queue.push({
                type: 'result',
                id: input.id,
                ok: false,
                summary: res.ambiguousQuestion,
              });
              return;
            }
            const followUp = await pipelineRunner(answer, opts);
            queue.push({
              type: 'result',
              id: input.id,
              ok: followUp.ok,
              summary: followUp.summary || (followUp.ok ? 'Done.' : 'Failed.'),
            });
            return;
          }

          const shouldFallbackToBrain =
            res.handoffToVlm ||
            !res.handled ||
            (!res.ok &&
              Boolean(adapters.model) &&
              input.text.trim().split(/\s+/).length >= 3 &&
              res.taskResults.some((r) => r.reason === 'not_found'));

          if (shouldFallbackToBrain) {
            if (adapters.model) {
              const gatewayRes = await adapters.model.plan({
                taskType: 'plan',
                text: input.text,
                locale: settings?.language ?? 'ar',
                clientVersion: adapters.clientVersion ?? '0.1.1',
              });
              if (!gatewayRes.ok) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: formatGatewayError(gatewayRes.error),
                });
                return;
              }
              const validated = validateGatewayPlan(gatewayRes.plan, allowedProjectDirs);
              if (!validated.ok) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: `Invalid plan blocked: ${validated.reason}`,
                });
                return;
              }
              if (validated.notACommand) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: 'This message is not a computer command.',
                });
                return;
              }
              if (
                adapters.disableDescribeScreen &&
                validated.tasks.some((t) => t.tool === 'describe_screen')
              ) {
                queue.push({
                  type: 'result',
                  id: input.id,
                  ok: false,
                  summary: 'not available in this version',
                });
                return;
              }
              const gwTasks: Task[] = validated.tasks.map((t) => ({
                id: t.id,
                tool: t.tool as Task['tool'],
                label: String(t.args.target ?? t.args.project ?? t.args.query ?? t.args.url ?? t.tool),
                args: t.args,
                timeoutMs: t.timeoutMs ?? 15_000,
                dependsOn: t.dependsOn ?? [],
                successCheck: { kind: 'none' },
                maxAttempts: 1,
                onFail: t.onFail === 'continue' ? 'skip' : 'retry_alt',
              }));
              queue.push({
                type: 'plan',
                id: input.id,
                tasks: gwTasks.map((t) => ({
                  id: t.id,
                  label: t.label,
                  tool: t.tool,
                })),
              });
              const taskResults = await executeTaskPlan(
                gwTasks,
                async (task: Task) => {
                  const toolName = String(task.tool);
                  if (toolName === 'click_on_screen') {
                    const targetText = String(task.args.target ?? task.label);
                    if (!adapters.model?.locate || !adapters.capture?.capturePrimaryScreenDataUrl || !adapters.clickAt) {
                      return {
                        ok: false,
                        strategyUsed: 'click_on_screen',
                        route: 'vlm',
                        reason: 'vision_unavailable',
                        detail: 'التحكم البصري بالماوس غير مفعّل.',
                      };
                    }
                    const hasConsent = settings?.visionConsentGranted === true;
                    if (!hasConsent) {
                      const granted = adapters.requestVisionConsent
                        ? await adapters.requestVisionConsent()
                        : false;
                      if (!granted) {
                        return {
                          ok: false,
                          strategyUsed: 'click_on_screen',
                          route: 'vlm',
                          reason: 'consent_declined',
                          detail: 'لم يتم منح إذن رؤية الشاشة.',
                        };
                      }
                    }
                    // Loading-aware retry loop:
                    // - If the screen is still loading (Figma, Cursor, web app), wait 3s and retry up to 6 times.
                    // - If auth_required or app_or_network error is detected, stop immediately and report the source clearly.
                    // - Otherwise retry up to 3 times with 1.5s gaps.
                    let lastErr = `خطأ من Devuse: لم أجد "${targetText}" على الشاشة الحالية.`;
                    let lastReason = 'not_found';
                    let nonLoadingMisses = 0;
                    const stepStart = Date.now();
                    for (let attempt = 1; attempt <= 6; attempt += 1) {
                      if (controller.signal.aborted) {
                        return {
                          ok: false,
                          strategyUsed: 'click_on_screen',
                          route: 'vlm',
                          reason: 'aborted',
                          detail: 'تم الإيقاف.',
                        };
                      }
                      await new Promise((r) => setTimeout(r, attempt === 1 ? 1800 : 1500));
                      const img = await adapters.capture.capturePrimaryScreenDataUrl();
                      if (!img) {
                        lastReason = 'capture_failed';
                        lastErr = 'خطأ من Devuse: تعذر التقاط الشاشة.';
                        nonLoadingMisses += 1;
                        if (nonLoadingMisses >= 3) break;
                        continue;
                      }
                      const loc = await adapters.model.locate({
                        taskType: 'locate',
                        text: targetText,
                        imageDataUrl: img,
                        locale: settings?.language ?? 'ar',
                        clientVersion: adapters.clientVersion ?? '0.1.12',
                      });
                      if (!loc.ok) {
                        lastReason = 'not_found';
                        lastErr = formatGatewayError(loc.error);
                        nonLoadingMisses += 1;
                        if (nonLoadingMisses >= 3) break;
                        continue;
                      }
                      if (!loc.target.found) {
                        if (loc.target.state === 'loading') {
                          lastReason = 'loading';
                          lastErr = `الصفحة أو التطبيق لسه بيحمّل (المشكلة مش من Devuse): ${loc.target.reason}`;
                          queue.push({
                            type: 'step_progress',
                            id: input.id,
                            taskId: task.id,
                            label: `في انتظار انتهاء التحميل (${attempt}/6)…`,
                            stepIndex: 0,
                            totalSteps: gwTasks.length,
                            elapsedMs: Date.now() - stepStart,
                            strategy: 'waiting_for_load',
                          });
                          await new Promise((r) => setTimeout(r, 1500));
                          continue;
                        }
                        if (loc.target.state === 'auth_required' || loc.target.errorSource === 'auth_required') {
                          return {
                            ok: false,
                            strategyUsed: 'click_on_screen',
                            route: 'vlm',
                            reason: 'auth_required',
                            detail: `محتاج تسجل دخول الأول في الموقع/التطبيق (مش من Devuse): ${loc.target.reason}`,
                          };
                        }
                        if (loc.target.state === 'error' || loc.target.errorSource === 'app_or_network') {
                          return {
                            ok: false,
                            strategyUsed: 'click_on_screen',
                            route: 'vlm',
                            reason: 'external_error',
                            detail: `مشكلة في الموقع/الإنترنت أو التطبيق (مش من Devuse): ${loc.target.reason}`,
                          };
                        }
                        nonLoadingMisses += 1;
                        lastReason = 'not_found';
                        lastErr = `خطأ من Devuse: لم أجد "${targetText}" على الشاشة (${loc.target.reason}).`;
                        if (nonLoadingMisses >= 3) break;
                        continue;
                      }
                      const clickRes = await adapters.clickAt(loc.target.xNorm, loc.target.yNorm);
                      return {
                        ok: clickRes.ok,
                        strategyUsed: 'click_on_screen',
                        route: 'vlm',
                        detail: clickRes.ok
                          ? `تم الضغط على "${loc.target.label}" بالماوس (المحاولة ${attempt}).`
                          : clickRes.reason || 'تعذر الضغط بالماوس.',
                        outcome: {
                          launched: clickRes.ok,
                          foreground: clickRes.ok,
                          ready: clickRes.ok,
                          strategy: 'click_on_screen',
                        },
                      };
                    }
                    return {
                      ok: false,
                      strategyUsed: 'click_on_screen',
                      route: 'vlm',
                      reason: lastReason,
                      detail: lastErr,
                    };
                  }
                  if (toolName === 'wait') {
                    const rawMs = Number(task.args.ms ?? 2000);
                    const waitMs = Math.max(300, Math.min(10_000, Number.isFinite(rawMs) ? rawMs : 2000));
                    await new Promise<void>((resolve) => {
                      const timer = setTimeout(resolve, waitMs);
                      controller.signal.addEventListener(
                        'abort',
                        () => {
                          clearTimeout(timer);
                          resolve();
                        },
                        { once: true },
                      );
                    });
                    return {
                      ok: !controller.signal.aborted,
                      strategyUsed: 'wait',
                      route: 'index',
                      detail: `انتظرت ${(waitMs / 1000).toFixed(1)} ثانية لتحميل التطبيق/الصفحة.`,
                      outcome: {
                        launched: true,
                        foreground: true,
                        ready: true,
                        strategy: 'wait',
                      },
                    };
                  }
                  if (toolName === 'ask_in_app') {
                    const targetApp = String(task.args.targetApp ?? 'chatgpt');
                    const question = String(task.args.question ?? '');
                    const askRes = await askInApp(
                      { targetApp, question, preferWeb: true },
                      {
                        ...realAskInAppDeps,
                        openUrl: async (url) => {
                          const w = await openWebUrl(url, opts.deps);
                          return { ok: w.ok };
                        },
                        waitForStable: (ms) => new Promise((r) => setTimeout(r, Math.max(ms, 2200))),
                      },
                    );
                    return {
                      ok: askRes.ok,
                      strategyUsed: `ask_in_app:${askRes.pathUsed}`,
                      route: 'web',
                      detail: askRes.summary,
                      reason: askRes.reason,
                      outcome: {
                        launched: askRes.ok,
                        foreground: askRes.ok,
                        ready: askRes.ok,
                        strategy: 'ask_in_app',
                      },
                    };
                  }
                  if (toolName === 'arrange_windows') {
                    await new Promise((r) => setTimeout(r, 700));
                    const apps = Array.isArray(task.args.apps)
                      ? task.args.apps.filter((a): a is string => typeof a === 'string')
                      : [];
                    const arranged = await arrangeWindowsSideBySide(apps);
                    return {
                      ok: arranged.ok,
                      strategyUsed: 'arrange_windows',
                      route: 'index',
                      detail: arranged.summary,
                      outcome: {
                        launched: arranged.ok,
                        foreground: arranged.ok,
                        ready: arranged.ok,
                        strategy: 'arrange_windows',
                      },
                    };
                  }
                  if (toolName === 'open_url') {
                    const url = String(task.args.url ?? '');
                    const w = await openWebUrl(url, opts.deps);
                    return {
                      ok: w.ok,
                      strategyUsed: 'open_url',
                      route: 'web',
                      detail: w.ok ? `تم فتح ${url}` : w.detail || 'تعذر فتح الرابط.',
                      outcome: { launched: w.ok, foreground: w.ok, ready: w.ok, strategy: 'open_url' },
                    };
                  }
                  if (toolName === 'type_text') {
                    await new Promise((r) => setTimeout(r, 450));
                    const tr = await typeText(String(task.args.text ?? ''));
                    return {
                      ok: tr.ok,
                      strategyUsed: tr.mode ?? 'type_text',
                      route: 'index',
                      detail: tr.summary,
                      outcome: {
                        launched: tr.ok,
                        foreground: tr.reason !== 'no_foreground',
                        ready: tr.ok,
                        strategy: 'type_text',
                        reason: tr.reason,
                      },
                    };
                  }
                  if (toolName === 'press_keys') {
                    const keysRaw = Array.isArray(task.args.keys)
                      ? task.args.keys.join('+')
                      : String(task.args.keys ?? '');
                    const pr = await pressKeys(keysRaw);
                    return {
                      ok: pr.ok,
                      strategyUsed: 'press_keys',
                      route: 'index',
                      detail: pr.summary,
                    };
                  }
                  if (toolName === 'open_project' || toolName === 'open_cursor') {
                    const projQuery = String(task.args.project ?? task.args.query ?? '');
                    const dirs = allowedProjectDirs.length > 0 ? allowedProjectDirs : undefined;
                    const found = findProject(projQuery, dirs);
                    const match = found.matches[0];
                    if (match) {
                      const opened = await openCursor(match.path);
                      return {
                        ok: opened.ok,
                        strategyUsed: 'open_cursor',
                        route: 'project',
                        detail: opened.summary,
                        outcome: {
                          launched: opened.ok,
                          foreground: opened.ok,
                          ready: opened.ok,
                          strategy: 'open_cursor',
                        },
                      };
                    }
                    // Fallback: if project isn't in allowedProjectDirs, retry clicking its name on Cursor's screen up to 3 times!
                    if (adapters.model?.locate && adapters.capture?.capturePrimaryScreenDataUrl && adapters.clickAt && settings?.visionConsentGranted) {
                      for (let attempt = 1; attempt <= 3; attempt += 1) {
                        if (controller.signal.aborted) break;
                        await new Promise((r) => setTimeout(r, attempt === 1 ? 1800 : 1500));
                        const img = await adapters.capture.capturePrimaryScreenDataUrl();
                        if (!img) continue;
                        const loc = await adapters.model.locate({
                          taskType: 'locate',
                          text: projQuery,
                          imageDataUrl: img,
                          locale: settings?.language ?? 'ar',
                          clientVersion: adapters.clientVersion ?? '0.1.11',
                        });
                        if (loc.ok && loc.target.found) {
                          const cr = await adapters.clickAt(loc.target.xNorm, loc.target.yNorm);
                          return {
                            ok: cr.ok,
                            strategyUsed: 'visual_project_click',
                            route: 'vlm',
                            detail: cr.ok
                              ? `تم الضغط على مشروع "${loc.target.label}" على الشاشة (المحاولة ${attempt}).`
                              : cr.reason,
                            outcome: { launched: cr.ok, foreground: cr.ok, ready: cr.ok, strategy: 'visual_project_click' },
                          };
                        }
                      }
                    }
                    return {
                      ok: false,
                      strategyUsed: 'open_cursor',
                      route: 'project',
                      reason: 'not_found',
                      detail: `المشروع "${projQuery}" غير موجود في المجلدات المسموحة أو على الشاشة.`,
                    };
                  }
                  const rawSub =
                    toolName === 'open_app' || toolName === 'focus_app'
                      ? `افتح ${String(task.args.query ?? task.label)}`
                      : String(task.args.query ?? task.args.url ?? input.text);
                  const sub = await pipelineRunner(rawSub, opts);
                  const first = sub.taskResults[0];
                  return {
                    ok: sub.ok,
                    strategyUsed: first?.strategyUsed ?? 'gateway_plan',
                    route: first?.route ?? 'none',
                    detail: first?.detail ?? sub.summary,
                    reason: first?.reason,
                    outcome: first?.outcome ?? sub.outcome,
                  };
                },
                {
                  signal: controller.signal,
                  onEvent: (ev: StepEvent) => queue.push(mapStepEvent(input.id, ev)),
                },
              );
              const allOk = taskResults.length > 0 && taskResults.every((r) => r.ok);
              let finalSummary =
                taskResults.map((r) => r.detail || r.strategyUsed).join(' · ') ||
                (allOk ? 'Done.' : 'Failed.');

              // Smart error diagnosis: if a step failed and vision consent is granted, read the screen
              // so the user knows where Devuse stopped and whether the error is external or from Devuse.
              const alreadyDiagnosed = /مش من Devuse|خطأ من Devuse/i.test(finalSummary);
              if (
                !allOk &&
                !alreadyDiagnosed &&
                !controller.signal.aborted &&
                !adapters.disableDescribeScreen &&
                settings?.visionConsentGranted &&
                adapters.model?.describe &&
                adapters.capture?.capturePrimaryScreenDataUrl
              ) {
                try {
                  const diagImg = await adapters.capture.capturePrimaryScreenDataUrl();
                  if (diagImg) {
                    const diag = await adapters.model.describe({
                      taskType: 'describe',
                      text: `فشلت خطوة أثناء تنفيذ الأمر: "${input.text}". اشرح باختصار فين إحنا واقفين دلوقتي على الشاشة، وإيه سبب الخطأ، وهل المشكلة من التطبيق/الموقع/الإنترنت ولا من Devuse نفسه.`,
                      imageDataUrl: diagImg,
                      locale: settings?.language ?? 'ar',
                      clientVersion: adapters.clientVersion ?? '0.1.12',
                    });
                    if (diag.ok && diag.summary) {
                      queue.push({
                        type: 'describe_result',
                        id: input.id,
                        text: diag.summary,
                        thumbnailDataUrl: diagImg,
                      });
                      finalSummary = `${finalSummary}\n🔍 تشخيص الشاشة: ${diag.summary}`;
                    }
                  }
                } catch {
                  // best-effort diagnosis
                }
              }

              queue.push({
                type: 'result',
                id: input.id,
                ok: allOk,
                summary: finalSummary,
              });
              return;
            }
            queue.push({
              type: 'result',
              id: input.id,
              ok: false,
              summary: VLM_UNAVAILABLE_MESSAGE,
            });
            return;
          }

          const wantsTiling =
            /جمب\s*بعض|جنب\s*بعض|رتبهم|نظمهم|رتب\s+النوافذ|نظم\s+النوافذ|side\s*by\s*side|tile\s+windows/i.test(
              input.text,
            );
          if (res.ok && wantsTiling) {
            await new Promise((r) => setTimeout(r, 700));
            const arranged = await arrangeWindowsSideBySide([]);
            queue.push({
              type: 'result',
              id: input.id,
              ok: res.ok && arranged.ok,
              summary: `${res.summary || 'تم فتح التطبيقات.'} · ${arranged.summary}`,
            });
            return;
          }

          queue.push({
            type: 'result',
            id: input.id,
            ok: res.ok,
            summary: res.summary || (res.ok ? 'Done.' : 'Failed.'),
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          queue.push({
            type: 'result',
            id: input.id,
            ok: false,
            summary: message,
          });
        } finally {
          endUserSession();
          if (activeRun?.id === input.id) {
            activeRun = null;
          }
          queue.close();
        }
      })();

      return queue;
    },

    answer(id: string, value: string): void {
      if (activeRun?.id !== id) return;
      activeRun.pendingAnswer?.(value);
    },

    confirm(id: string, approved: boolean): void {
      if (activeRun?.id !== id) return;
      activeRun.pendingConfirm?.(approved);
    },

    stop(id?: string): void {
      lockGateOnStop();
      stopPsWorker();
      if (!activeRun) return;
      if (id && activeRun.id !== id) return;
      activeRun.controller.abort();
      activeRun.pendingAnswer?.('');
      activeRun.pendingConfirm?.(false);
    },
  };
}
