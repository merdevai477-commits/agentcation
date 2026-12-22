import { setPathsAdapter, type EngineAdapters, type GatewayErrorCode } from './adapters';
import { AppIndexService } from './appIndex';
import { openWebUrl, realDeps } from './appLauncher';
import { setAppLogger } from './appLogger';
import { askInApp, realAskInAppDeps } from './askInApp';
import { parseColloquialClick } from './clickLexicon';
import { parseCommand } from './commandParser';
import { runCommandPipeline, type PipelineRunOptions } from './commandPipeline';
import { restartAndroidEmulator, startAndroidEmulatorVerified } from './emulatorTools';
import {
  classifyTerminalCommandSafety,
  openIdeTerminal,
  runInIdeTerminal,
} from './ideTerminal';
import { findProject, openCursor } from './localTools';
import { LearnedGuidesService } from './learnedGuides';
import { LocationMemoryService } from './locationMemory';
import { validateGatewayPlan } from './planValidator';
import { ProceduralMemoryService } from './proceduralMemory';
import { openProjectInEditor } from './projectIndex';
import { stopPsWorker } from './psWorker';
import { startMenuSearch } from './startMenuSearch';
import { isActionIdempotent } from './stepVerifier';
import { executeTaskPlan, type StepEvent } from './taskExecutor';
import type { Task } from './taskPlanner';
import { pressKeys, typeText } from './typingTools';
import { locateElementViaUia } from './uiaLocator';
import {
  arrangeWindowsSideBySide,
  getForegroundWindowInfo,
  maximizeWindow,
  waitForWindowReady,
  type WindowPlacementSlot,
} from './winInput';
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
  isRemote?: boolean;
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
  const sessionHistory = new Map<string, string[]>();

  function recordSessionCommand(sessionId: string, text: string): void {
    const trimmed = text.trim().slice(0, 160);
    if (!trimmed) return;
    const prev = sessionHistory.get(sessionId) ?? [];
    const next = [...prev, trimmed].slice(-4);
    sessionHistory.set(sessionId, next);
  }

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
      const priorCommands = [...(sessionHistory.get(input.sessionId) ?? [])];
      recordSessionCommand(input.sessionId, input.text);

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

          const parsedClick = !isDescribeRequest ? parseColloquialClick(input.text) : null;
          const isVisualClickRequest = Boolean(parsedClick);

          if (isVisualClickRequest && parsedClick && adapters.model?.locate && adapters.capture?.capturePrimaryScreenDataUrl && adapters.clickAt) {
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
            const directClickType: 'single' | 'double' | 'triple' | 'right' | 'long' =
              /ثلاث\s+نقرات|تلات\s+نقرات|تريبل|triple/i.test(input.text)
                ? 'triple'
                : parsedClick.kind;
            const beforeTitle = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
            const clickRes = await adapters.clickAt(
              locRes.target.xNorm,
              locRes.target.yNorm,
              directClickType,
            );
            let verifiedChanged = false;
            let retried = false;
            let finalScreenshot: string | undefined;
            if (clickRes.ok && !controller.signal.aborted) {
              await new Promise((r) => setTimeout(r, 1200));
              const afterTitle = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
              const afterImg = await adapters.capture.capturePrimaryScreenDataUrl().catch(() => undefined);
              finalScreenshot = afterImg;
              verifiedChanged =
                Boolean(afterTitle && afterTitle !== beforeTitle) ||
                Boolean(
                  afterImg &&
                    (Math.abs(afterImg.length - imageDataUrl.length) > 1200 ||
                      afterImg.slice(64, 400) !== imageDataUrl.slice(64, 400)),
                );
              if (!verifiedChanged && !controller.signal.aborted) {
                retried = true;
                await adapters.clickAt(locRes.target.xNorm, locRes.target.yNorm, 'double');
                await new Promise((r) => setTimeout(r, 1300));
                const afterTitle2 = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
                const afterImg2 = await adapters.capture.capturePrimaryScreenDataUrl().catch(() => undefined);
                finalScreenshot = afterImg2 ?? finalScreenshot;
                verifiedChanged =
                  Boolean(afterTitle2 && afterTitle2 !== beforeTitle) ||
                  Boolean(
                    afterImg2 &&
                      (Math.abs(afterImg2.length - imageDataUrl.length) > 1200 ||
                        afterImg2.slice(64, 400) !== imageDataUrl.slice(64, 400)),
                  );
              }
            }
            queue.push({
              type: clickRes.ok ? 'step_done' : 'step_failed',
              id: input.id,
              taskId: 'visual-click',
              label: locRes.target.label,
              stepIndex: 0,
              totalSteps: 1,
              elapsedMs: Date.now() - t0,
              strategy: `visual_mouse_click:${directClickType}`,
              outcome: {
                launched: clickRes.ok,
                foreground: clickRes.ok,
                ready: clickRes.ok && verifiedChanged,
                reason: clickRes.reason,
              },
            });
            if (clickRes.ok && finalScreenshot && !adapters.disableDescribeScreen) {
              queue.push({
                type: 'describe_result',
                id: input.id,
                text: '📸 دي الشاشة بعد ما خلصت المهمة — لو عايزني أكمل أو أعمل خطوة تانية هنا قولي فوراً.',
                thumbnailDataUrl: finalScreenshot,
              });
            }
            queue.push({
              type: 'result',
              id: input.id,
              ok: clickRes.ok,
              summary: clickRes.ok
                ? verifiedChanged
                  ? retried
                    ? `ضغطت مرة تانية على "${locRes.target.label}" وتأكدت إنه فتح فعلاً ✅.`
                    : `تم الضغط على "${locRes.target.label}" وتأكدت إنه فتح فعلاً ✅.`
                  : `ضغطت مرتين على "${locRes.target.label}" — راجع الصورة لو محتاج خطوة تانية.`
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
          const learnedGuides = new LearnedGuidesService(
            userDir ? `${userDir}/learned-guides.json` : undefined,
          );
          const proceduralMemory = new ProceduralMemoryService(
            userDir ? `${userDir}/procedural-recipes.json` : undefined,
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

          const prefersBrainDirectly =
            Boolean(adapters.model) &&
            /(في\s+التطبيق\s+ده|في\s+البرنامج\s+ده|في\s+النافذ[ةه]\s+دي|في\s+نفس\s+التطبيق|هنا|ثلاث\s+نقرات|تلات\s+نقرات|تريبل\s+كليك|triple\s*click|بعدها|بعد\s+كدا|بعد\s+كده|ثم\s+|(?:اضغط|دوس|انقر|كليك)\s+(?:على|علي)|قائم[ةه]\s+ابد[أا]|start\s*menu|عيد\s+تشغيل|اعمل\s+ريستارت|restart.*emulator|اسحب|drag|يمين\s+و.*شمال|شمال\s+و.*يمين)/i.test(
              input.text,
            );

          const res = prefersBrainDirectly
            ? {
                handled: false,
                ok: false,
                handoffToVlm: true,
                summary: '',
                parsed: preParsed,
                plan: null,
                taskResults: [],
                telemetry: {
                  rawText: input.text,
                  intent: 'unknown',
                  t_parse: 0,
                  t_arming: armingDelayMs,
                  t_plan: 0,
                  t_resolve: 0,
                  t_launch: 0,
                  t_verify: 0,
                  t_foreground: 0,
                  t_total: 0,
                  route: 'none' as const,
                  attempt: 0,
                  confidence: 0,
                  llmCalled: false,
                  vlmCalled: false,
                  ok: false,
                },
              }
            : await pipelineRunner(input.text, opts);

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
              const fgBeforePlan = await getForegroundWindowInfo().catch(() => null);
              const activeWindowTitle = fgBeforePlan?.title?.trim()
                ? fgBeforePlan.title.trim().slice(0, 120)
                : undefined;

              // Procedural Memory fast replay (0 Brain planning calls for proven winning recipes)
              let usedProceduralRecipe = false;
              let planPayload: unknown = null;
              const cachedRecipe = proceduralMemory.findRecipe(input.text);
              if (cachedRecipe) {
                const checkCached = validateGatewayPlan(
                  { tasks: cachedRecipe.tasks },
                  allowedProjectDirs,
                );
                if (checkCached.ok && checkCached.tasks.length > 0) {
                  usedProceduralRecipe = true;
                  planPayload = { tasks: checkCached.tasks };
                }
              }

              if (!planPayload) {
                const learnedMatch = learnedGuides.findMatch(input.text);
                const contextCommands = [
                  ...priorCommands,
                  ...(learnedMatch
                    ? [`تعلمت سابقاً من المستخدم: ${learnedMatch.guidance}`.slice(0, 160)]
                    : []),
                ].slice(-4);
                const gatewayRes = await adapters.model.plan({
                  taskType: 'plan',
                  text: input.text,
                  locale: settings?.language ?? 'ar',
                  recentCommands: contextCommands.length > 0 ? contextCommands : undefined,
                  activeWindowTitle,
                  clientVersion: adapters.clientVersion ?? '0.2.0',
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
                planPayload = gatewayRes.plan;
              }
              const validated = validateGatewayPlan(planPayload, allowedProjectDirs);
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
                  summary: 'دي رسالة محادثة عادية ومش أمر للكمبيوتر. قولي عايز أعملك إيه على الجهاز.',
                });
                return;
              }
              if (validated.clarification && validated.tasks.length === 0) {
                const clar = validated.clarification;
                queue.push({
                  type: 'question',
                  id: input.id,
                  text: clar.question,
                  options: clar.options,
                });
                const answer = await new Promise<string>((resolve) => {
                  run.pendingAnswer = resolve;
                  controller.signal.addEventListener('abort', () => resolve(''), {
                    once: true,
                  });
                });
                run.pendingAnswer = undefined;
                const trimmedAnswer = answer.trim();
                if (
                  !trimmedAnswer ||
                  controller.signal.aborted ||
                  /^(إلغاء|الغاء|لا|لأ|بلاش|cancel|no)$/i.test(trimmedAnswer)
                ) {
                  queue.push({
                    type: 'result',
                    id: input.id,
                    ok: false,
                    summary: 'تمام، تم الإلغاء. قولي عايز تعمل إيه بالظبط.',
                  });
                  return;
                }
                const isPureAffirmative =
                  /^(آه|اه|أيوه|ايوه|أيوا|ايوا|نعم|تمام|ماشي|موافق|أكيد|اكيد|yes|yep|yeah|ok|sure)[\s،,!.]*$/i.test(
                    trimmedAnswer,
                  );
                const strippedOption = trimmedAnswer
                  .replace(/^(آه|اه|أيوه|ايوه|نعم|yes)[\s،,]+/i, '')
                  .trim();
                const commandToRun =
                  isPureAffirmative && clar.proposedCommand
                    ? clar.proposedCommand
                    : strippedOption || clar.proposedCommand || trimmedAnswer;

                const followUp = await pipelineRunner(commandToRun, opts);
                if (followUp.handled) {
                  queue.push({
                    type: 'result',
                    id: input.id,
                    ok: followUp.ok,
                    summary: followUp.summary || (followUp.ok ? 'تم التنفيذ.' : 'تعذر التنفيذ.'),
                  });
                  return;
                }
                // Re-plan the clarified command once via Brain
                const rePlan = await adapters.model.plan({
                  taskType: 'plan',
                  text: commandToRun,
                  locale: settings?.language ?? 'ar',
                  recentCommands: [...priorCommands, input.text].slice(-4),
                  activeWindowTitle,
                  clientVersion: adapters.clientVersion ?? '0.1.12',
                });
                if (!rePlan.ok) {
                  queue.push({
                    type: 'result',
                    id: input.id,
                    ok: false,
                    summary: formatGatewayError(rePlan.error),
                  });
                  return;
                }
                const reValidated = validateGatewayPlan(rePlan.plan, allowedProjectDirs);
                if (!reValidated.ok || reValidated.tasks.length === 0) {
                  queue.push({
                    type: 'result',
                    id: input.id,
                    ok: false,
                    summary: 'مفهمتش الأمر بعد التوضيح — جرب تكتبه بشكل أوضح.',
                  });
                  return;
                }
                validated.tasks = reValidated.tasks;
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
              // CRITICAL: Chain tasks strictly in order (t1 -> t2 -> t3...) unless explicit dependsOn is provided.
              // Without this, executeTaskPlan would launch independent tasks in parallel via Promise.all!
              const gwTasks: Task[] = validated.tasks.map((t, idx) => ({
                id: t.id,
                tool: t.tool as Task['tool'],
                label: String(t.args.target ?? t.args.project ?? t.args.query ?? t.args.url ?? t.tool),
                args: t.args,
                timeoutMs: t.timeoutMs ?? 25_000,
                dependsOn:
                  t.dependsOn && t.dependsOn.length > 0
                    ? t.dependsOn
                    : idx > 0
                      ? [validated.tasks[idx - 1].id]
                      : [],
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
              const hasInteractiveFollowUp = gwTasks.some((t) => {
                const tool = String(t.tool);
                return (
                  tool === 'click_on_screen' ||
                  tool === 'in_app_search' ||
                  tool === 'press_keys' ||
                  tool === 'type_text'
                );
              });
              const hasTiling = gwTasks.some((t) => String(t.tool) === 'arrange_windows');
              const shouldAutoMaximize = hasInteractiveFollowUp && !hasTiling;

              const runGatewayTask = async (task: Task) => {
                  const toolName = String(task.tool);
                  if (toolName === 'maximize_window') {
                    const hint = typeof task.args.app === 'string' ? task.args.app : undefined;
                    const mr = await maximizeWindow(hint);
                    return {
                      ok: mr.ok,
                      strategyUsed: 'maximize_window',
                      route: 'index',
                      detail: mr.ok
                        ? `تم تكبير النافذة "${mr.title || hint || 'النشطة'}" لملء الشاشة.`
                        : 'تعذر تكبير النافذة.',
                      outcome: { launched: mr.ok, foreground: mr.ok, ready: mr.ok, strategy: 'maximize_window' },
                    };
                  }
                  if (toolName === 'click_on_screen') {
                    const targetText = String(task.args.target ?? task.label);
                    // v0.2: default to SINGLE click; double only when requested or opening file/folder/icon
                    const clickType =
                      task.args.clickType === 'double' ||
                      task.args.clickType === 'right' ||
                      task.args.clickType === 'triple' ||
                      task.args.clickType === 'long'
                        ? task.args.clickType
                        : 'single';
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
                    // Ensure the active window is maximized before scanning so all buttons/projects
                    // (e.g., Figma cards like 90plus, Cursor/VS Code items) are large and uncropped.
                    if (!hasTiling) {
                      await maximizeWindow().catch(() => undefined);
                    }

                    // Hybrid Perception #1: try native Windows UI Automation tree FIRST (0 vision tokens, exact pixels)
                    const uiaHit = await locateElementViaUia(targetText).catch(() => ({ found: false as const }));
                    if (
                      uiaHit.found &&
                      typeof uiaHit.xNorm === 'number' &&
                      typeof uiaHit.yNorm === 'number'
                    ) {
                      const beforeTitleUia = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
                      const uiaClick = await adapters.clickAt(uiaHit.xNorm, uiaHit.yNorm, clickType);
                      if (uiaClick.ok) {
                        await new Promise((r) => setTimeout(r, 900));
                        const afterTitleUia = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
                        return {
                          ok: true,
                          strategyUsed: `uia_click:${clickType}`,
                          route: 'index',
                          detail: `تم الضغط بدقة UIA على "${uiaHit.label ?? targetText}" ✅.`,
                          outcome: {
                            launched: true,
                            foreground: true,
                            ready: Boolean(afterTitleUia !== beforeTitleUia || uiaHit.found),
                            strategy: 'uia_click',
                          },
                        };
                      }
                    }
                    // Loading-aware retry loop with auto-scroll discovery:
                    // - Heavy web apps like Figma can take 12-25s to finish rendering; allow up to 10 checks.
                    // - If auth_required or app_or_network error is detected, stop immediately and report the source clearly.
                    // - On miss #2, auto-scroll down once to reveal off-screen items.
                    let lastErr = `خطأ من Devuse: لم أجد "${targetText}" على الشاشة الحالية.`;
                    let lastReason = 'not_found';
                    let nonLoadingMisses = 0;
                    let didAutoScroll = false;
                    const stepStart = Date.now();
                    for (let attempt = 1; attempt <= 10; attempt += 1) {
                      if (controller.signal.aborted) {
                        return {
                          ok: false,
                          strategyUsed: 'click_on_screen',
                          route: 'vlm',
                          reason: 'aborted',
                          detail: 'تم الإيقاف.',
                        };
                      }
                      await new Promise((r) => setTimeout(r, attempt === 1 ? 2600 : 2200));
                      const img = await adapters.capture.capturePrimaryScreenDataUrl();
                      if (!img) {
                        lastReason = 'capture_failed';
                        lastErr = 'خطأ من Devuse: تعذر التقاط الشاشة.';
                        nonLoadingMisses += 1;
                        if (nonLoadingMisses >= 4) break;
                        continue;
                      }
                      const loc = await adapters.model.locate({
                        taskType: 'locate',
                        text: targetText,
                        imageDataUrl: img,
                        locale: settings?.language ?? 'ar',
                        clientVersion: adapters.clientVersion ?? '0.1.14',
                      });
                      if (!loc.ok) {
                        lastReason = 'not_found';
                        lastErr = formatGatewayError(loc.error);
                        nonLoadingMisses += 1;
                        if (nonLoadingMisses >= 4) break;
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
                            label: `في انتظار انتهاء التحميل (${attempt}/10)…`,
                            stepIndex: 0,
                            totalSteps: gwTasks.length,
                            elapsedMs: Date.now() - stepStart,
                            strategy: 'waiting_for_load',
                          });
                          await new Promise((r) => setTimeout(r, 2000));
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
                        if (nonLoadingMisses === 2 && !didAutoScroll && adapters.scrollAt) {
                          didAutoScroll = true;
                          await adapters.scrollAt('down', 5);
                        }
                        if (nonLoadingMisses >= 4) break;
                        continue;
                      }
                      // Zoomed Crop Verification: refine coordinates with a 2x zoomed crop around the candidate
                      let targetX = loc.target.xNorm;
                      let targetY = loc.target.yNorm;
                      if (adapters.capture.captureCroppedRegionDataUrl && !controller.signal.aborted) {
                        try {
                          const crop = await adapters.capture.captureCroppedRegionDataUrl(
                            targetX,
                            targetY,
                            0.28,
                          );
                          if (crop) {
                            const refined = await adapters.model.locate({
                              taskType: 'locate',
                              text: targetText,
                              imageDataUrl: crop.dataUrl,
                              locale: settings?.language ?? 'ar',
                              clientVersion: adapters.clientVersion ?? '0.2.0',
                            });
                            if (refined.ok && refined.target.found) {
                              targetX = Math.max(
                                0,
                                Math.min(1, crop.leftNorm + refined.target.xNorm * crop.widthNorm),
                              );
                              targetY = Math.max(
                                0,
                                Math.min(1, crop.topNorm + refined.target.yNorm * crop.heightNorm),
                              );
                            }
                          }
                        } catch {
                          // fallback to primary locate coordinates
                        }
                      }

                      const beforeTitle = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
                      const clickRes = await adapters.clickAt(
                        targetX,
                        targetY,
                        clickType,
                      );
                      if (!clickRes.ok) {
                        return {
                          ok: false,
                          strategyUsed: `click_on_screen:${clickType}`,
                          route: 'vlm',
                          detail: clickRes.reason || 'تعذر الضغط بالماوس.',
                          outcome: {
                            launched: false,
                            foreground: false,
                            ready: false,
                            strategy: 'click_on_screen',
                          },
                        };
                      }

                      // Post-click verification: wait briefly and check whether the window title or screen
                      // actually changed. If not, retry clicking once more (double-click) so stubborn items open.
                      let verifiedChanged = false;
                      let retriedClick = false;
                      if (!controller.signal.aborted) {
                        await new Promise((r) => setTimeout(r, 1300));
                        const afterTitle = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
                        const afterImg = await adapters.capture.capturePrimaryScreenDataUrl().catch(() => undefined);
                        const titleChanged = Boolean(afterTitle && afterTitle !== beforeTitle);
                        const screenChanged = Boolean(
                          afterImg &&
                            (Math.abs(afterImg.length - img.length) > 1200 ||
                              afterImg.slice(64, 400) !== img.slice(64, 400)),
                        );
                        verifiedChanged = titleChanged || screenChanged;

                        if (!verifiedChanged && !controller.signal.aborted) {
                          retriedClick = true;
                          queue.push({
                            type: 'step_progress',
                            id: input.id,
                            taskId: task.id,
                            label: `لم يفتح من أول مرة — إعادة الضغط على "${loc.target.label}"…`,
                            stepIndex: 0,
                            totalSteps: gwTasks.length,
                            elapsedMs: Date.now() - stepStart,
                            strategy: 'click_retry_verify',
                          });
                          await adapters.clickAt(loc.target.xNorm, loc.target.yNorm, 'double');
                          await new Promise((r) => setTimeout(r, 1400));
                          const afterTitle2 = (await getForegroundWindowInfo().catch(() => null))?.title ?? '';
                          const afterImg2 = await adapters.capture.capturePrimaryScreenDataUrl().catch(() => undefined);
                          verifiedChanged =
                            Boolean(afterTitle2 && afterTitle2 !== beforeTitle) ||
                            Boolean(
                              afterImg2 &&
                                (Math.abs(afterImg2.length - img.length) > 1200 ||
                                  afterImg2.slice(64, 400) !== img.slice(64, 400)),
                            );
                        }
                      }

                      return {
                        ok: true,
                        strategyUsed: `click_on_screen:${clickType}`,
                        route: 'vlm',
                        detail: verifiedChanged
                          ? retriedClick
                            ? `ضغطت مرة تانية على "${loc.target.label}" وتأكدت إنه فتح فعلاً ✅.`
                            : `تم الضغط على "${loc.target.label}" وتأكدت إنه فتح فعلاً ✅.`
                          : `ضغطت مرتين على "${loc.target.label}" — راجع الصورة لو محتاج خطوة تانية.`,
                        outcome: {
                          launched: true,
                          foreground: true,
                          ready: verifiedChanged,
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
                  if (toolName === 'scroll') {
                    const direction = task.args.direction === 'up' ? 'up' : 'down';
                    const amount = typeof task.args.amount === 'number' ? task.args.amount : 5;
                    if (!adapters.scrollAt) {
                      return {
                        ok: false,
                        strategyUsed: 'scroll',
                        route: 'index',
                        reason: 'scroll_unavailable',
                        detail: 'التمرير بالماوس غير متاح في هذه النسخة.',
                      };
                    }
                    const sr = await adapters.scrollAt(direction, amount);
                    return {
                      ok: sr.ok,
                      strategyUsed: 'scroll',
                      route: 'index',
                      detail: sr.ok
                        ? direction === 'up'
                          ? 'تم التمرير لأعلى.'
                          : 'تم التمرير لأسفل.'
                        : sr.reason || 'تعذر التمرير.',
                      outcome: { launched: sr.ok, foreground: sr.ok, ready: sr.ok, strategy: 'scroll' },
                    };
                  }
                  if (toolName === 'wait_for_window') {
                    const appHint = String(task.args.app ?? task.label);
                    const timeoutMs =
                      typeof task.args.timeoutMs === 'number' ? task.args.timeoutMs : 8000;
                    const wr = await waitForWindowReady(appHint, timeoutMs, 350, controller.signal);
                    return {
                      ok: wr.ok,
                      strategyUsed: 'wait_for_window',
                      route: 'index',
                      detail: wr.ok
                        ? `النافذة "${wr.title || appHint}" أصبحت جاهزة في المقدمة (${wr.elapsedMs}ms).`
                        : `انتهى وقت انتظار نافذة "${appHint}" ولم تظهر في المقدمة.`,
                      reason: wr.ok ? undefined : 'window_timeout',
                      outcome: {
                        launched: wr.ok,
                        foreground: wr.ok,
                        ready: wr.ok,
                        strategy: 'wait_for_window',
                      },
                    };
                  }
                  if (toolName === 'in_app_search') {
                    const query = String(task.args.query ?? '').trim();
                    const shortcut =
                      task.args.shortcut === 'ctrl+k' || task.args.shortcut === 'ctrl+f'
                        ? task.args.shortcut
                        : 'ctrl+p';
                    const p1 = await pressKeys(shortcut);
                    if (!p1.ok) {
                      return {
                        ok: false,
                        strategyUsed: 'in_app_search',
                        route: 'index',
                        reason: p1.reason,
                        detail: p1.summary,
                      };
                    }
                    await new Promise((r) => setTimeout(r, 450));
                    const tr = await typeText(query);
                    if (!tr.ok) {
                      return {
                        ok: false,
                        strategyUsed: 'in_app_search',
                        route: 'index',
                        reason: tr.reason,
                        detail: tr.summary,
                      };
                    }
                    await new Promise((r) => setTimeout(r, 450));
                    const ent = await pressKeys('Enter');
                    return {
                      ok: ent.ok,
                      strategyUsed: `in_app_search:${shortcut}`,
                      route: 'index',
                      detail: ent.ok
                        ? `تم البحث السريع داخل التطبيق عن "${query}" وفتحه.`
                        : ent.summary,
                      outcome: {
                        launched: ent.ok,
                        foreground: ent.ok,
                        ready: ent.ok,
                        strategy: 'in_app_search',
                      },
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
                  if (toolName === 'open_ide_terminal') {
                    const termRes = await openIdeTerminal({
                      ide: typeof task.args.ide === 'string' ? task.args.ide : undefined,
                      projectHint:
                        typeof task.args.projectHint === 'string'
                          ? task.args.projectHint
                          : undefined,
                    });
                    if (termRes.ambiguous && termRes.candidates && termRes.candidates.length > 0) {
                      queue.push({
                        type: 'question',
                        id: input.id,
                        text: termRes.summary,
                        options: termRes.candidates,
                      });
                      const picked = await new Promise<string>((resolve) => {
                        run.pendingAnswer = resolve;
                        controller.signal.addEventListener('abort', () => resolve(''), { once: true });
                      });
                      run.pendingAnswer = undefined;
                      if (picked.trim() && !controller.signal.aborted) {
                        const retryTerm = await openIdeTerminal({
                          ide: typeof task.args.ide === 'string' ? task.args.ide : undefined,
                          projectHint: picked.trim(),
                        });
                        return {
                          ok: retryTerm.ok,
                          strategyUsed: `open_ide_terminal:${retryTerm.shortcutUsed ?? 'ide'}`,
                          route: 'index',
                          detail: retryTerm.summary,
                          reason: retryTerm.reason,
                          outcome: {
                            launched: retryTerm.ok,
                            foreground: retryTerm.ok,
                            ready: retryTerm.terminalFocused,
                            strategy: 'open_ide_terminal',
                          },
                        };
                      }
                    }
                    return {
                      ok: termRes.ok,
                      strategyUsed: `open_ide_terminal:${termRes.shortcutUsed ?? 'ide'}`,
                      route: 'index',
                      detail: termRes.summary,
                      reason: termRes.reason,
                      outcome: {
                        launched: termRes.ok,
                        foreground: termRes.ok,
                        ready: termRes.terminalFocused,
                        strategy: 'open_ide_terminal',
                      },
                    };
                  }
                  if (toolName === 'terminal_run') {
                    const cmd = String(task.args.command ?? '').trim();
                    const source =
                      task.args.source === 'user_literal' && input.text.includes(cmd)
                        ? 'user_literal'
                        : 'brain_generated';
                    const safety = classifyTerminalCommandSafety(cmd, {
                      source,
                      isRemote: input.isRemote === true,
                    });
                    if (!safety.allowed) {
                      return {
                        ok: false,
                        strategyUsed: 'terminal_run',
                        route: 'terminal',
                        reason: 'blocked',
                        detail: safety.reason,
                      };
                    }
                    if (safety.requiresConfirmation) {
                      const approved = adapters.confirm
                        ? await adapters.confirm.confirmHighRisk(safety.reason, safety.risk)
                        : false;
                      if (!approved) {
                        return {
                          ok: false,
                          strategyUsed: 'terminal_run',
                          route: 'terminal',
                          reason: 'confirmation_declined',
                          detail: 'تم إلغاء تنفيذ أمر التيرمينال بناءً على قرارك.',
                        };
                      }
                    }
                    const runRes = await runInIdeTerminal(cmd);
                    return {
                      ok: runRes.ok,
                      strategyUsed: 'terminal_run',
                      route: 'terminal',
                      detail: runRes.summary,
                      reason: runRes.reason,
                      outcome: {
                        launched: runRes.ok,
                        foreground: runRes.ok,
                        ready: runRes.verdict === 'VERIFIED',
                        strategy: 'terminal_run',
                      },
                    };
                  }
                  if (toolName === 'launch_emulator') {
                    const emu = await startAndroidEmulatorVerified({
                      avdQuery: typeof task.args.avd === 'string' ? task.args.avd : undefined,
                      coldBoot: task.args.coldBoot === true,
                      signal: controller.signal,
                      onProgress: (elapsedMs) => {
                        queue.push({
                          type: 'step_progress',
                          id: input.id,
                          taskId: task.id,
                          label: `جاري تشغيل الإيميوليتور (${Math.round(elapsedMs / 1000)}ث)…`,
                          stepIndex: 0,
                          totalSteps: gwTasks.length,
                          elapsedMs,
                          strategy: 'adb_boot_wait',
                        });
                      },
                    });
                    if (emu.ambiguous && emu.candidates && emu.candidates.length > 0) {
                      queue.push({
                        type: 'question',
                        id: input.id,
                        text: emu.summary,
                        options: emu.candidates,
                      });
                      const picked = await new Promise<string>((resolve) => {
                        run.pendingAnswer = resolve;
                        controller.signal.addEventListener('abort', () => resolve(''), { once: true });
                      });
                      run.pendingAnswer = undefined;
                      if (picked.trim() && !controller.signal.aborted) {
                        const retryEmu = await startAndroidEmulatorVerified({
                          avdQuery: picked.trim(),
                          coldBoot: task.args.coldBoot === true,
                          signal: controller.signal,
                        });
                        return {
                          ok: retryEmu.ok,
                          strategyUsed: 'launch_emulator',
                          route: 'index',
                          detail: retryEmu.summary,
                          reason: retryEmu.reason,
                          outcome: {
                            launched: retryEmu.ok,
                            foreground: retryEmu.ok,
                            ready: retryEmu.booted,
                            strategy: 'launch_emulator',
                          },
                        };
                      }
                    }
                    return {
                      ok: emu.ok,
                      strategyUsed: 'launch_emulator',
                      route: 'index',
                      detail: emu.summary,
                      reason: emu.reason,
                      outcome: {
                        launched: emu.ok,
                        foreground: emu.ok,
                        ready: emu.booted,
                        strategy: 'launch_emulator',
                      },
                    };
                  }
                  if (toolName === 'restart_emulator') {
                    const re = await restartAndroidEmulator({
                      avdQuery: typeof task.args.avd === 'string' ? task.args.avd : undefined,
                      coldBoot: task.args.coldBoot === true,
                      signal: controller.signal,
                    });
                    return {
                      ok: re.ok,
                      strategyUsed: 'restart_emulator',
                      route: 'index',
                      detail: re.summary,
                      reason: re.reason,
                      outcome: {
                        launched: re.ok,
                        foreground: re.ok,
                        ready: re.booted,
                        strategy: 'restart_emulator',
                      },
                    };
                  }
                  if (toolName === 'start_menu_search') {
                    const sm = await startMenuSearch({
                      query: String(task.args.query ?? ''),
                      altQuery:
                        typeof task.args.altQuery === 'string' ? task.args.altQuery : undefined,
                      open: task.args.open !== false,
                    });
                    return {
                      ok: sm.ok,
                      strategyUsed: 'start_menu_search',
                      route: 'winsearch',
                      detail: sm.summary,
                      reason: sm.reason,
                      outcome: {
                        launched: sm.ok,
                        foreground: sm.ok,
                        ready: sm.opened,
                        strategy: 'start_menu_search',
                      },
                    };
                  }
                  if (toolName === 'open_project') {
                    const op = await openProjectInEditor({
                      query: String(task.args.query ?? task.args.project ?? ''),
                      editor: typeof task.args.editor === 'string' ? task.args.editor : undefined,
                      allowedProjectDirs,
                    });
                    if (op.ambiguous && op.candidates && op.candidates.length > 0) {
                      queue.push({
                        type: 'question',
                        id: input.id,
                        text: op.summary,
                        options: op.candidates,
                      });
                      const picked = await new Promise<string>((resolve) => {
                        run.pendingAnswer = resolve;
                        controller.signal.addEventListener('abort', () => resolve(''), { once: true });
                      });
                      run.pendingAnswer = undefined;
                      if (picked.trim() && !controller.signal.aborted) {
                        const retryOp = await openProjectInEditor({
                          query: picked.trim(),
                          editor: typeof task.args.editor === 'string' ? task.args.editor : undefined,
                          allowedProjectDirs,
                        });
                        return {
                          ok: retryOp.ok,
                          strategyUsed: 'open_project',
                          route: 'project',
                          detail: retryOp.summary,
                          reason: retryOp.reason,
                          outcome: {
                            launched: retryOp.ok,
                            foreground: retryOp.ok,
                            ready: retryOp.ok,
                            strategy: 'open_project',
                          },
                        };
                      }
                    }
                    return {
                      ok: op.ok,
                      strategyUsed: 'open_project',
                      route: 'project',
                      detail: op.summary,
                      reason: op.reason,
                      outcome: {
                        launched: op.ok,
                        foreground: op.ok,
                        ready: op.ok,
                        strategy: 'open_project',
                      },
                    };
                  }
                  if (toolName === 'drag_on_screen') {
                    const fromLabel = String(task.args.from ?? '');
                    const toLabel = String(task.args.to ?? '');
                    if (!adapters.model?.locate || !adapters.capture?.capturePrimaryScreenDataUrl || !adapters.dragAt) {
                      return {
                        ok: false,
                        strategyUsed: 'drag_on_screen',
                        route: 'vlm',
                        reason: 'drag_unavailable',
                        detail: 'السحب البصري بالماوس غير مفعّل.',
                      };
                    }
                    if (/سلة\s+المهملات|recycle\s*bin|trash/i.test(toLabel)) {
                      const approved = adapters.confirm
                        ? await adapters.confirm.confirmHighRisk(
                            `تأكيد سحب "${fromLabel}" إلى "${toLabel}"`,
                            'high',
                          )
                        : false;
                      if (!approved) {
                        return {
                          ok: false,
                          strategyUsed: 'drag_on_screen',
                          route: 'vlm',
                          reason: 'confirmation_declined',
                          detail: 'تم إلغاء السحب إلى سلة المهملات.',
                        };
                      }
                    }
                    const img = await adapters.capture.capturePrimaryScreenDataUrl();
                    if (!img) {
                      return { ok: false, strategyUsed: 'drag_on_screen', route: 'vlm', reason: 'capture_failed', detail: 'تعذر التقاط الشاشة.' };
                    }
                    const locFrom = await adapters.model.locate({
                      taskType: 'locate',
                      text: fromLabel,
                      imageDataUrl: img,
                      locale: settings?.language ?? 'ar',
                      clientVersion: adapters.clientVersion ?? '0.2.0',
                    });
                    const locTo = await adapters.model.locate({
                      taskType: 'locate',
                      text: toLabel,
                      imageDataUrl: img,
                      locale: settings?.language ?? 'ar',
                      clientVersion: adapters.clientVersion ?? '0.2.0',
                    });
                    if (!locFrom.ok || !locFrom.target.found || !locTo.ok || !locTo.target.found) {
                      return {
                        ok: false,
                        strategyUsed: 'drag_on_screen',
                        route: 'vlm',
                        reason: 'not_found',
                        detail: `تعذر تحديد "${fromLabel}" أو "${toLabel}" على الشاشة.`,
                      };
                    }
                    const dr = await adapters.dragAt(
                      locFrom.target.xNorm,
                      locFrom.target.yNorm,
                      locTo.target.xNorm,
                      locTo.target.yNorm,
                    );
                    return {
                      ok: dr.ok,
                      strategyUsed: 'drag_on_screen',
                      route: 'vlm',
                      detail: dr.ok ? `تم سحب "${fromLabel}" إلى "${toLabel}" ✅.` : dr.reason || 'تعذر السحب.',
                      outcome: { launched: dr.ok, foreground: dr.ok, ready: dr.ok, strategy: 'drag_on_screen' },
                    };
                  }
                  if (toolName === 'arrange_windows') {
                    await new Promise((r) => setTimeout(r, 700));
                    const apps = Array.isArray(task.args.apps)
                      ? task.args.apps.filter((a): a is string => typeof a === 'string')
                      : [];
                    const placements = Array.isArray(task.args.placements)
                      ? (task.args.placements.filter(
                          (p): p is WindowPlacementSlot =>
                            Boolean(p) &&
                            typeof p === 'object' &&
                            typeof (p as WindowPlacementSlot).app === 'string' &&
                            ['left', 'right', 'top', 'bottom'].includes(
                              String((p as WindowPlacementSlot).position),
                            ),
                        ) as WindowPlacementSlot[])
                      : undefined;
                    const arranged = await arrangeWindowsSideBySide(apps, placements);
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
                    if (w.ok && hasInteractiveFollowUp) {
                      if (shouldAutoMaximize) {
                        await new Promise((r) => setTimeout(r, 700));
                        await maximizeWindow('chrome').catch(() => undefined);
                      }
                      // Mandatory web loading settle delay so slow sites (Figma, GitHub, ChatGPT)
                      // have time to start rendering before the next visual/interactive step runs.
                      await new Promise<void>((resolve) => {
                        const timer = setTimeout(resolve, 3200);
                        controller.signal.addEventListener(
                          'abort',
                          () => {
                            clearTimeout(timer);
                            resolve();
                          },
                          { once: true },
                        );
                      });
                    }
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
                  if (sub.ok && shouldAutoMaximize && (toolName === 'open_app' || toolName === 'focus_app')) {
                    await maximizeWindow(String(task.args.query ?? '')).catch(() => undefined);
                  }
                  const first = sub.taskResults[0];
                  return {
                    ok: sub.ok,
                    strategyUsed: first?.strategyUsed ?? 'gateway_plan',
                    route: first?.route ?? 'none',
                    detail: first?.detail ?? sub.summary,
                    reason: first?.reason,
                    outcome: first?.outcome ?? sub.outcome,
                  };
                };

              const taskResults = await executeTaskPlan(gwTasks, runGatewayTask, {
                signal: controller.signal,
                onEvent: (ev: StepEvent) => queue.push(mapStepEvent(input.id, ev)),
              });

              let allOk = taskResults.length > 0 && taskResults.every((r) => r.ok);
              let finalSummary =
                taskResults.map((r) => r.detail || r.strategyUsed).join(' · ') ||
                (allOk ? 'Done.' : 'Failed.');

              // Self-Healing Recovery Loop (max 1 recovery pass per command):
              // If a step failed and vision consent is granted, inspect the live screenshot and ask
              // Brain whether a 1..3-step recovery plan (dismiss popup, scroll, in_app_search, click tab)
              // can unblock the goal, or abort with a clear errorSource diagnosis.
              if (
                !allOk &&
                !controller.signal.aborted &&
                !adapters.disableDescribeScreen &&
                settings?.visionConsentGranted &&
                adapters.model?.recover &&
                adapters.capture?.capturePrimaryScreenDataUrl
              ) {
                const failedIdx = taskResults.findIndex((r) => !r.ok);
                const failedTask = failedIdx >= 0 ? gwTasks[failedIdx] : gwTasks[gwTasks.length - 1];
                const failedRes = failedIdx >= 0 ? taskResults[failedIdx] : taskResults[taskResults.length - 1];
                const skipRecovery =
                  failedRes?.reason === 'auth_required' ||
                  failedRes?.reason === 'external_error' ||
                  failedRes?.reason === 'confirmation_declined' ||
                  (failedTask ? !isActionIdempotent(String(failedTask.tool)) : false);
                if (!skipRecovery) {
                  try {
                    const recImg = await adapters.capture.capturePrimaryScreenDataUrl();
                    if (recImg) {
                      const rec = await adapters.model.recover({
                        taskType: 'recover',
                        goal: input.text,
                        failedStep: failedTask ? `${failedTask.tool}: ${failedTask.label}` : 'unknown',
                        failureReason: failedRes?.detail || failedRes?.reason || 'step failed',
                        imageDataUrl: recImg,
                        locale: settings?.language ?? 'ar',
                        clientVersion: adapters.clientVersion ?? '0.1.12',
                      });
                      if (rec.ok && rec.recovery.action === 'retry_plan') {
                        const recValidated = validateGatewayPlan(
                          { tasks: rec.recovery.tasks },
                          allowedProjectDirs,
                        );
                        if (recValidated.ok && recValidated.tasks.length > 0) {
                          queue.push({
                            type: 'step_progress',
                            id: input.id,
                            taskId: 'self-heal',
                            label: `تصحيح تلقائي: ${rec.recovery.explanation}`,
                            stepIndex: 0,
                            totalSteps: recValidated.tasks.length,
                            elapsedMs: 0,
                            strategy: 'self_healing',
                          });
                          const recTasks: Task[] = recValidated.tasks.map((t, idx) => ({
                            id: `heal-${t.id}`,
                            tool: t.tool as Task['tool'],
                            label: String(
                              t.args.target ?? t.args.query ?? t.args.app ?? t.args.url ?? t.tool,
                            ),
                            args: t.args,
                            timeoutMs: t.timeoutMs ?? 20_000,
                            dependsOn: idx > 0 ? [`heal-${recValidated.tasks[idx - 1].id}`] : [],
                            successCheck: { kind: 'none' },
                            maxAttempts: 1,
                            onFail: 'retry_alt',
                          }));
                          const recResults = await executeTaskPlan(recTasks, runGatewayTask, {
                            signal: controller.signal,
                            onEvent: (ev: StepEvent) => queue.push(mapStepEvent(input.id, ev)),
                          });
                          if (recResults.length > 0 && recResults.every((r) => r.ok)) {
                            allOk = true;
                            finalSummary = `تم التصحيح التلقائي (${rec.recovery.explanation}) · ${recResults
                              .map((r) => r.detail || r.strategyUsed)
                              .join(' · ')}`;
                          } else {
                            finalSummary = `${finalSummary} · محاولة التصحيح: ${recResults
                              .map((r) => r.detail || r.strategyUsed)
                              .join(' · ')}`;
                          }
                        }
                      } else if (rec.ok && rec.recovery.action === 'abort') {
                        const sourceLabel =
                          rec.recovery.errorSource === 'auth_required'
                            ? 'محتاج تسجيل دخول (مش من Devuse)'
                            : rec.recovery.errorSource === 'app_or_network'
                              ? 'مشكلة في التطبيق/الموقع/الإنترنت (مش من Devuse)'
                              : 'خطأ من Devuse';
                        queue.push({
                          type: 'describe_result',
                          id: input.id,
                          text: `${sourceLabel}: ${rec.recovery.explanation}`,
                          thumbnailDataUrl: recImg,
                        });
                        finalSummary = `${sourceLabel}: ${rec.recovery.explanation}`;
                      }
                    }
                  } catch {
                    // fall through to best-effort describe diagnosis below
                  }
                }
              }

              // Fallback screen diagnosis if recover wasn't available or didn't produce a diagnosis.
              const alreadyDiagnosed = /مش من Devuse|خطأ من Devuse|تم التصحيح التلقائي/i.test(finalSummary);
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

              // Interactive Screenshot-Ask-and-Learn:
              // If the task still failed and we have screen capture + vision consent, send the screenshot
              // to the user and ask how to proceed, then execute their guidance AND save it locally for next time!
              if (
                !allOk &&
                !controller.signal.aborted &&
                !adapters.disableDescribeScreen &&
                settings?.visionConsentGranted &&
                adapters.capture?.capturePrimaryScreenDataUrl
              ) {
                try {
                  const helpImg = await adapters.capture.capturePrimaryScreenDataUrl();
                  if (helpImg) {
                    queue.push({
                      type: 'describe_result',
                      id: input.id,
                      text: finalSummary,
                      thumbnailDataUrl: helpImg,
                    });
                    queue.push({
                      type: 'question',
                      id: input.id,
                      text: 'وقفت هنا ومش متأكد أتصرف إزاي — شوف الصورة وقولي أعمل إيه بالظبط (وهحفظ الطريقة دي عشان أعملها لوحدي المرة الجاية).',
                      options: ['إلغاء'],
                    });
                    const userGuidance = await new Promise<string>((resolve) => {
                      run.pendingAnswer = resolve;
                      controller.signal.addEventListener('abort', () => resolve(''), {
                        once: true,
                      });
                    });
                    run.pendingAnswer = undefined;
                    const trimmedGuidance = userGuidance.trim();
                    if (
                      trimmedGuidance &&
                      !controller.signal.aborted &&
                      !/^(إلغاء|الغاء|لا|لأ|بلاش|cancel|no)$/i.test(trimmedGuidance)
                    ) {
                      learnedGuides.remember(input.text, trimmedGuidance);
                      const taughtPlan = await adapters.model.plan({
                        taskType: 'plan',
                        text: `${input.text} — تعليمات المستخدم: ${trimmedGuidance}`,
                        locale: settings?.language ?? 'ar',
                        recentCommands: [...priorCommands, trimmedGuidance].slice(-4),
                        activeWindowTitle,
                        clientVersion: adapters.clientVersion ?? '0.1.14',
                      });
                      if (taughtPlan.ok) {
                        const taughtValidated = validateGatewayPlan(
                          taughtPlan.plan,
                          allowedProjectDirs,
                        );
                        if (taughtValidated.ok && taughtValidated.tasks.length > 0) {
                          const taughtTasks: Task[] = taughtValidated.tasks.map((t, idx) => ({
                            id: `taught-${t.id}`,
                            tool: t.tool as Task['tool'],
                            label: String(
                              t.args.target ?? t.args.query ?? t.args.app ?? t.args.url ?? t.tool,
                            ),
                            args: t.args,
                            timeoutMs: t.timeoutMs ?? 25_000,
                            dependsOn:
                              idx > 0 ? [`taught-${taughtValidated.tasks[idx - 1].id}`] : [],
                            successCheck: { kind: 'none' },
                            maxAttempts: 1,
                            onFail: 'retry_alt',
                          }));
                          const taughtResults = await executeTaskPlan(taughtTasks, runGatewayTask, {
                            signal: controller.signal,
                            onEvent: (ev: StepEvent) => queue.push(mapStepEvent(input.id, ev)),
                          });
                          if (taughtResults.length > 0 && taughtResults.every((r) => r.ok)) {
                            allOk = true;
                            finalSummary = `تم التنفيذ وحفظت الطريقة دي عشان أعملها لوحدي المرة الجاية ✅ · ${taughtResults
                              .map((r) => r.detail || r.strategyUsed)
                              .join(' · ')}`;
                          }
                        }
                      }
                    }
                  }
                } catch {
                  // best-effort interactive ask-and-learn
                }
              }

              // Record winning recipe in Procedural Memory on full success, or invalidate broken cached recipe
              if (allOk) {
                proceduralMemory.recordSuccess(input.text, validated.tasks);
              } else if (usedProceduralRecipe) {
                proceduralMemory.invalidate(input.text);
              }

              // Observe -> Think -> Act Reactive Loop (up to 4 live vision turns when initial plan + recover failed)
              if (
                !allOk &&
                !controller.signal.aborted &&
                !adapters.disableDescribeScreen &&
                settings?.visionConsentGranted &&
                adapters.model?.nextStep &&
                adapters.capture?.capturePrimaryScreenDataUrl
              ) {
                const reactHistory: string[] = taskResults.map(
                  (r) => `${r.strategyUsed}: ${r.ok ? 'OK' : 'FAILED'} (${r.detail || r.reason || ''})`,
                );
                for (let turn = 1; turn <= 4; turn += 1) {
                  if (controller.signal.aborted) break;
                  const liveImg = await adapters.capture.capturePrimaryScreenDataUrl().catch(() => undefined);
                  if (!liveImg) break;
                  const liveFg = await getForegroundWindowInfo().catch(() => null);
                  const stepDecision = await adapters.model.nextStep({
                    taskType: 'next_step',
                    goal: input.text,
                    history: reactHistory.slice(-8),
                    imageDataUrl: liveImg,
                    activeWindowTitle: liveFg?.title?.slice(0, 120),
                    locale: settings?.language ?? 'ar',
                    clientVersion: adapters.clientVersion ?? '0.2.0',
                  });
                  if (!stepDecision.ok) break;
                  if (stepDecision.decision.status === 'done') {
                    allOk = true;
                    finalSummary = stepDecision.decision.summary;
                    break;
                  }
                  if (stepDecision.decision.status === 'need_user') {
                    finalSummary = stepDecision.decision.question;
                    break;
                  }
                  const singleValidated = validateGatewayPlan(
                    { tasks: [stepDecision.decision.task] },
                    allowedProjectDirs,
                  );
                  if (!singleValidated.ok || singleValidated.tasks.length === 0) break;
                  const singleTask = singleValidated.tasks[0];
                  queue.push({
                    type: 'step_progress',
                    id: input.id,
                    taskId: `react-${turn}`,
                    label: `تفكير لحظي (${turn}/4): ${stepDecision.decision.thought}`,
                    stepIndex: turn - 1,
                    totalSteps: 4,
                    elapsedMs: 0,
                    strategy: 'observe_think_act',
                  });
                  const reactTask: Task = {
                    id: `react-${turn}-${singleTask.id}`,
                    tool: singleTask.tool as Task['tool'],
                    label: String(
                      singleTask.args.target ??
                        singleTask.args.query ??
                        singleTask.args.app ??
                        singleTask.args.url ??
                        singleTask.tool,
                    ),
                    args: singleTask.args,
                    timeoutMs: singleTask.timeoutMs ?? 20_000,
                    dependsOn: [],
                    successCheck: { kind: 'none' },
                    maxAttempts: 1,
                    onFail: 'retry_alt',
                  };
                  const reactOutcome = await runGatewayTask(reactTask);
                  reactHistory.push(
                    `${singleTask.tool}: ${reactOutcome.ok ? 'OK' : 'FAILED'} (${reactOutcome.detail || reactOutcome.reason || ''})`,
                  );
                }
              }

              // Send a final post-task screenshot in chat so the user can inspect the result
              // and immediately follow up with another instruction.
              if (
                allOk &&
                !controller.signal.aborted &&
                !adapters.disableDescribeScreen &&
                settings?.visionConsentGranted &&
                adapters.capture?.capturePrimaryScreenDataUrl
              ) {
                try {
                  await new Promise((r) => setTimeout(r, 650));
                  const postImg = await adapters.capture.capturePrimaryScreenDataUrl();
                  if (postImg) {
                    queue.push({
                      type: 'describe_result',
                      id: input.id,
                      text: '📸 دي الشاشة بعد ما خلصت المهمة — لو عايزني أكمل أو أعمل خطوة تانية هنا قولي فوراً.',
                      thumbnailDataUrl: postImg,
                    });
                  }
                } catch {
                  // best-effort post-task screenshot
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
