/**
 * Devuse v0.2 — Unified Step Verification (Before vs After) & Idempotency Rules.
 *
 * Every step declares an optional `expect` and is evaluated using cheap local signals
 * first (foreground HWND/PID/title, process list delta, screen diff) before ever calling
 * a vision model. Only `VERIFIED` earns a green checkmark (✅).
 */

export type VerificationVerdict = 'VERIFIED' | 'NO_EFFECT' | 'UNEXPECTED' | 'UNKNOWN';

export interface StepExpectation {
  kind?:
    | 'window_opened'
    | 'window_focused'
    | 'screen_changed'
    | 'terminal_focused'
    | 'emulator_booted'
    | 'process_running'
    | 'any_change';
  targetHint?: string;
  description?: string;
}

export interface StepSnapshot {
  timestamp: number;
  foregroundTitle: string;
  foregroundPid: number;
  foregroundHwnd: number;
  processNames?: string[];
  screenshotDataUrl?: string;
}

export interface StepVerificationResult {
  verdict: VerificationVerdict;
  reason: string;
  needsVisionCheck: boolean;
  signals: string[];
}

const NON_IDEMPOTENT_TOOLS = new Set<string>([
  'type_text',
  'terminal_run',
  'run_project_script',
  'ask_in_app',
  'press_keys',
  'drag_on_screen',
]);

/**
 * Returns false for actions that must NOT be blindly repeated on retry without first
 * checking whether they already took effect (typing, running terminal commands,
 * sending messages, toggles, drags).
 */
export function isActionIdempotent(tool: string): boolean {
  return !NON_IDEMPOTENT_TOOLS.has(tool);
}

/**
 * Fast, deterministic screen-diff heuristic between two JPEG/PNG data URLs.
 * Avoids decoding full pixel buffers while reliably catching visual state transitions.
 */
export function hasVisualScreenDiff(beforeUrl?: string, afterUrl?: string): boolean {
  if (!beforeUrl || !afterUrl) return false;
  if (beforeUrl === afterUrl) return false;
  if (Math.abs(afterUrl.length - beforeUrl.length) > 1000) return true;
  const len = Math.min(beforeUrl.length, afterUrl.length);
  if (len < 120) return beforeUrl !== afterUrl;
  // Sample 5 slices across the base64 payload (skipping the header)
  const offsets = [0.15, 0.35, 0.55, 0.75, 0.9];
  let diffs = 0;
  for (const frac of offsets) {
    const start = Math.floor(len * frac);
    if (beforeUrl.slice(start, start + 64) !== afterUrl.slice(start, start + 64)) {
      diffs += 1;
    }
  }
  return diffs >= 2;
}

/**
 * Evaluate before vs after snapshots against an optional `StepExpectation`.
 * Local signals are checked first; `needsVisionCheck` is set true only when local
 * signals are inconclusive.
 */
export function evaluateStepVerification(
  before: StepSnapshot,
  after: StepSnapshot,
  expect?: StepExpectation,
): StepVerificationResult {
  const signals: string[] = [];

  const titleChanged =
    Boolean(after.foregroundTitle) && after.foregroundTitle !== before.foregroundTitle;
  const hwndChanged = after.foregroundHwnd !== 0 && after.foregroundHwnd !== before.foregroundHwnd;
  const pidChanged = after.foregroundPid > 0 && after.foregroundPid !== before.foregroundPid;
  const screenChanged = hasVisualScreenDiff(before.screenshotDataUrl, after.screenshotDataUrl);

  if (titleChanged) signals.push(`title:${after.foregroundTitle.slice(0, 60)}`);
  if (hwndChanged) signals.push('hwnd_changed');
  if (pidChanged) signals.push(`pid:${after.foregroundPid}`);
  if (screenChanged) signals.push('screen_diff');

  const beforeProcs = new Set((before.processNames ?? []).map((p) => p.toLowerCase()));
  const newProcs = (after.processNames ?? []).filter((p) => !beforeProcs.has(p.toLowerCase()));
  if (newProcs.length > 0) {
    signals.push(`new_procs:${newProcs.slice(0, 4).join(',')}`);
  }

  const hint = expect?.targetHint?.trim().toLowerCase();
  const titleMatchesHint = Boolean(
    hint && after.foregroundTitle.toLowerCase().includes(hint),
  );
  const procMatchesHint = Boolean(
    hint && (after.processNames ?? []).some((p) => p.toLowerCase().includes(hint)),
  );

  // Explicit expectation checks
  if (expect?.kind === 'window_opened' || expect?.kind === 'window_focused') {
    if (titleMatchesHint || procMatchesHint) {
      return {
        verdict: 'VERIFIED',
        reason: `النافذة "${after.foregroundTitle || expect.targetHint}" ظهرت وفي المقدمة.`,
        needsVisionCheck: false,
        signals,
      };
    }
    if (titleChanged || hwndChanged) {
      return {
        verdict: hint ? 'UNEXPECTED' : 'VERIFIED',
        reason: hint
          ? `ظهرت نافذة مختلفة ("${after.foregroundTitle}") بدل "${expect.targetHint}".`
          : `تغيرت النافذة النشطة إلى "${after.foregroundTitle}".`,
        needsVisionCheck: Boolean(hint),
        signals,
      };
    }
    return {
      verdict: 'NO_EFFECT',
      reason: hint
        ? `لم تظهر أو تتنشط نافذة "${expect.targetHint}".`
        : 'لم يتغير أي شيء في النافذة النشطة.',
      needsVisionCheck: false,
      signals,
    };
  }

  if (expect?.kind === 'process_running') {
    if (procMatchesHint || newProcs.length > 0) {
      return {
        verdict: 'VERIFIED',
        reason: 'تم التأكد من تشغيل العملية بنجاح.',
        needsVisionCheck: false,
        signals,
      };
    }
    return {
      verdict: 'NO_EFFECT',
      reason: 'لم يتم رصد العملية المطلوبة.',
      needsVisionCheck: false,
      signals,
    };
  }

  // General screen/window change verification (clicks, scrolls, drags, terminal)
  if (titleChanged || hwndChanged || screenChanged || newProcs.length > 0) {
    return {
      verdict: 'VERIFIED',
      reason: 'تم التحقق من حدوث التغيير المتوقع على الشاشة.',
      needsVisionCheck: false,
      signals,
    };
  }

  // If we had screenshots and they didn't change, it's clearly NO_EFFECT
  if (before.screenshotDataUrl && after.screenshotDataUrl) {
    return {
      verdict: 'NO_EFFECT',
      reason: 'لم يظهر أي تغيير على الشاشة أو النافذة النشطة بعد التنفيذ.',
      needsVisionCheck: false,
      signals,
    };
  }

  return {
    verdict: 'UNKNOWN',
    reason: 'تعذر التأكد محلياً من نتيجة الخطوة.',
    needsVisionCheck: true,
    signals,
  };
}
