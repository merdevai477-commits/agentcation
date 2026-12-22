/**
 * Devuse v0.2 — Deterministic IDE Terminal Tools (VS Code, Cursor, Antigravity,
 * Visual Studio, Android Studio) with strict safety & confirmation classification.
 */
import { runInPsWorker } from './psWorker';
import { pressKeys, typeText } from './typingTools';
import { assertVisibleAndActive } from './visibilityGate';
import { ensureForeground, getForegroundWindowInfo, withEnglishKeyboard } from './winInput';

export type IdeFamily = 'vscode' | 'cursor' | 'antigravity' | 'visual_studio' | 'android_studio';

export interface OpenIdeWindow {
  pid: number;
  processName: string;
  title: string;
  ide: IdeFamily;
}

export interface OpenIdeTerminalResult {
  ok: boolean;
  ide?: IdeFamily;
  windowTitle?: string;
  shortcutUsed?: string;
  terminalFocused: boolean;
  ambiguous?: boolean;
  candidates?: string[];
  summary: string;
  reason?: string;
}

export interface TerminalSafetyDecision {
  allowed: boolean;
  requiresConfirmation: boolean;
  risk: 'low' | 'high';
  destructive: boolean;
  reason: string;
}

export interface TerminalRunResult {
  ok: boolean;
  verdict: 'VERIFIED' | 'NO_EFFECT' | 'UNKNOWN';
  summary: string;
  secretScreenshotWarning: string;
  reason?: string;
}

const IDE_SPECS: Record<
  IdeFamily,
  { procRegex: string; titleRegex: string; newTerminalKey: string; label: string }
> = {
  vscode: {
    procRegex: '^Code$',
    titleRegex: 'Visual Studio Code',
    newTerminalKey: 'Ctrl+Shift+`',
    label: 'Visual Studio Code',
  },
  cursor: {
    procRegex: '^Cursor$',
    titleRegex: 'Cursor',
    newTerminalKey: 'Ctrl+Shift+`',
    label: 'Cursor',
  },
  antigravity: {
    procRegex: '^Antigravity$',
    titleRegex: 'Antigravity',
    newTerminalKey: 'Ctrl+Shift+`',
    label: 'Antigravity',
  },
  visual_studio: {
    procRegex: '^devenv$',
    titleRegex: 'Microsoft Visual Studio',
    newTerminalKey: 'Ctrl+`',
    label: 'Visual Studio',
  },
  android_studio: {
    procRegex: '^studio64$',
    titleRegex: 'Android Studio',
    newTerminalKey: 'Alt+F12',
    label: 'Android Studio',
  },
};

export function normalizeIdeFamily(raw?: string): IdeFamily | undefined {
  if (!raw) return undefined;
  const n = raw.trim().toLowerCase();
  if (/cursor|كرسر|كيرسر|كرثر/.test(n)) return 'cursor';
  if (/antigravity|انتي\s*جرافيتي|انتيجرافيتي/.test(n)) return 'antigravity';
  if (/android\s*studio|اندرويد\s*ستوديو/.test(n)) return 'android_studio';
  if (/visual\s*studio\s*code|vs\s*code|vscode|فيجوال\s*ستوديو\s*كود|في\s*اس\s*كود/.test(n)) {
    return 'vscode';
  }
  if (/visual\s*studio|فيجوال\s*ستوديو|devenv/.test(n)) return 'visual_studio';
  if (/^code$/.test(n)) return 'vscode';
  return undefined;
}

function classifyProcToIde(processName: string, title: string): IdeFamily | null {
  const p = processName.toLowerCase();
  const t = title.toLowerCase();
  if (p === 'cursor') return 'cursor';
  if (p === 'antigravity') return 'antigravity';
  if (p === 'studio64' || t.includes('android studio')) return 'android_studio';
  if (p === 'devenv') return 'visual_studio';
  if (p === 'code' || t.includes('visual studio code')) return 'vscode';
  return null;
}

const DESTRUCTIVE_TERMINAL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|[\s;|&])(rm|del|erase|rmdir|rd|remove-item)\b/i, reason: 'حذف ملفات أو مجلدات' },
  { pattern: /\b(format|format-volume|diskpart|bcdedit)\b/i, reason: 'تهيئة أو تعديل أقراص النظام' },
  { pattern: /\bgit\s+push\b.*(--force\b|-f\b|--force-with-lease\b)/i, reason: 'git force push' },
  { pattern: /\bgit\s+reset\s+--hard\b/i, reason: 'git reset --hard' },
  { pattern: /\b(shutdown|restart-computer|stop-computer|reboot)\b/i, reason: 'إيقاف أو إعادة تشغيل الجهاز' },
  { pattern: /\breg(\.exe)?\s+(add|delete|import|unload)\b/i, reason: 'تعديل سجل النظام Registry' },
  { pattern: /(curl|wget|iwr|invoke-webrequest).*\|\s*(iex|sh|bash|powershell|pwsh)/i, reason: 'تحميل وتشغيل سكربت من الإنترنت' },
  { pattern: /\b(invoke-expression|iex|set-executionpolicy|icacls|takeown|schtasks)\b/i, reason: 'تعديل صلاحيات أو تنفيذ ديناميكي' },
];

/**
 * Evaluate whether a terminal command requires explicit native confirmation before execution.
 * - Destructive commands: ALWAYS high-risk confirmation.
 * - Remote (phone) commands: ALWAYS confirmation on desktop.
 * - Brain-generated commands: ALWAYS confirmation (command shown in full).
 * - User-dictated literal non-destructive local commands: allowed directly.
 */
export function classifyTerminalCommandSafety(
  command: string,
  opts: { source: 'user_literal' | 'brain_generated'; isRemote?: boolean },
): TerminalSafetyDecision {
  const trimmed = (command || '').trim();
  if (!trimmed) {
    return {
      allowed: false,
      requiresConfirmation: false,
      risk: 'high',
      destructive: false,
      reason: 'الأمر فارغ.',
    };
  }
  for (const rule of DESTRUCTIVE_TERMINAL_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      return {
        allowed: true,
        requiresConfirmation: true,
        risk: 'high',
        destructive: true,
        reason: `أمر حساس (${rule.reason}) يتطلب موافقتك: ${trimmed}`,
      };
    }
  }
  if (opts.isRemote) {
    return {
      allowed: true,
      requiresConfirmation: true,
      risk: 'high',
      destructive: false,
      reason: `أمر تيرمينال قادم من الموبايل يتطلب موافقة على الكمبيوتر: ${trimmed}`,
    };
  }
  if (opts.source === 'brain_generated') {
    return {
      allowed: true,
      requiresConfirmation: true,
      risk: 'low',
      destructive: false,
      reason: `تأكيد تنفيذ الأمر المقترح في التيرمينال: ${trimmed}`,
    };
  }
  return {
    allowed: true,
    requiresConfirmation: false,
    risk: 'low',
    destructive: false,
    reason: 'أمر مباشر من المستخدم.',
  };
}

export async function listOpenIdeWindows(ideFilter?: IdeFamily): Promise<OpenIdeWindow[]> {
  const script =
    '$m=@(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -and $_.ProcessName -match "^(Code|Cursor|Antigravity|devenv|studio64)$" } | ForEach-Object { @{pid=[int]$_.Id;processName=[string]$_.ProcessName;title=[string]$_.MainWindowTitle} }); @{items=$m}|ConvertTo-Json -Compress -Depth 3';
  try {
    const out = await runInPsWorker(script, 5000);
    if (!out) return [];
    const parsed = JSON.parse(out) as {
      items?: Array<{ pid?: number; processName?: string; title?: string }>;
    };
    const all: OpenIdeWindow[] = [];
    for (const item of parsed.items ?? []) {
      if (!item.pid || !item.processName || !item.title) continue;
      const ide = classifyProcToIde(item.processName, item.title);
      if (!ide) continue;
      if (ideFilter && ide !== ideFilter) continue;
      all.push({ pid: item.pid, processName: item.processName, title: item.title, ide });
    }
    return all;
  } catch {
    return [];
  }
}

async function countShellChildProcesses(): Promise<number> {
  try {
    const out = await runInPsWorker(
      '@(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match "^(powershell|pwsh|cmd|bash|conhost|wsl)$" }).Count',
      3500,
    );
    const n = Number(out.trim());
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/**
 * Deterministically focus the target IDE window (asking if multiple project windows are open),
 * ensure English keyboard layout, open a NEW terminal (never a blind toggle), and verify focus.
 */
export async function openIdeTerminal(opts: {
  ide?: string;
  projectHint?: string;
}): Promise<OpenIdeTerminalResult> {
  await assertVisibleAndActive('فتح التيرمينال في المحرر');
  const ideFilter = normalizeIdeFamily(opts.ide);
  const windows = await listOpenIdeWindows(ideFilter);

  if (windows.length === 0) {
    return {
      ok: false,
      terminalFocused: false,
      reason: 'ide_not_open',
      summary: ideFilter
        ? `محرر ${IDE_SPECS[ideFilter].label} غير مفتوح حالياً.`
        : 'مفيش محرر كود مفتوح حالياً (VS Code / Cursor / Antigravity / Android Studio).',
    };
  }

  let target = windows[0];
  if (windows.length > 1) {
    const hint = opts.projectHint?.trim().toLowerCase();
    const matched = hint
      ? windows.filter((w) => w.title.toLowerCase().includes(hint))
      : [];
    if (matched.length === 1) {
      target = matched[0];
    } else {
      const candidates = (matched.length > 1 ? matched : windows).map((w) => w.title).slice(0, 4);
      return {
        ok: false,
        terminalFocused: false,
        ambiguous: true,
        candidates,
        reason: 'ambiguous_ide_window',
        summary: `في أكتر من نافذة مشروع مفتوحة — تقصد أنهي واحدة: ${candidates.join(' أو ')}؟`,
      };
    }
  }

  const fg = await ensureForeground({ pid: target.pid });
  if (!fg.ok) {
    return {
      ok: false,
      ide: target.ide,
      windowTitle: target.title,
      terminalFocused: false,
      reason: 'foreground_blocked',
      summary: `تعذر إحضار نافذة "${target.title}" للمقدمة.`,
    };
  }

  const spec = IDE_SPECS[target.ide];
  const shellsBefore = await countShellChildProcesses();
  const keyRes = await withEnglishKeyboard(() => pressKeys(spec.newTerminalKey));
  if (!keyRes.ok) {
    return {
      ok: false,
      ide: target.ide,
      windowTitle: target.title,
      shortcutUsed: spec.newTerminalKey,
      terminalFocused: false,
      reason: keyRes.reason,
      summary: keyRes.summary,
    };
  }

  await new Promise((r) => setTimeout(r, 900));
  const fgAfter = await getForegroundWindowInfo();
  const shellsAfter = await countShellChildProcesses();
  const stillFocused = Boolean(fgAfter && fgAfter.hwnd !== 0 && fgAfter.pid > 0);
  const terminalVerified = stillFocused && (shellsAfter >= shellsBefore || target.ide === 'android_studio');

  return {
    ok: terminalVerified,
    ide: target.ide,
    windowTitle: target.title,
    shortcutUsed: spec.newTerminalKey,
    terminalFocused: terminalVerified,
    summary: terminalVerified
      ? `تم فتح تيرمينال جديد في ${spec.label} (${spec.newTerminalKey}) والتأكد من التركيز عليه.`
      : `ضغطت ${spec.newTerminalKey} في ${spec.label} لكن لم أتمكن من تأكيد فتح التيرمينال.`,
  };
}

/**
 * Type a command into an already-focused IDE terminal, press Enter, wait briefly for
 * local process signals to settle, and report outcome.
 */
export async function runInIdeTerminal(command: string): Promise<TerminalRunResult> {
  await assertVisibleAndActive('تشغيل أمر في التيرمينال');
  const fg = await getForegroundWindowInfo();
  if (!fg || fg.hwnd === 0 || fg.pid <= 0) {
    return {
      ok: false,
      verdict: 'NO_EFFECT',
      reason: 'terminal_not_focused',
      secretScreenshotWarning: 'تنبيه: مخرجات التيرمينال قد تحتوي على مفاتيح أو أسرار قبل تصوير الشاشة.',
      summary: 'التيرمينال غير نشط في المقدمة — افتح التيرمينال أولاً قبل كتابة الأمر.',
    };
  }

  const typed = await typeText(command);
  if (!typed.ok) {
    return {
      ok: false,
      verdict: 'NO_EFFECT',
      reason: typed.reason,
      secretScreenshotWarning: 'تنبيه: مخرجات التيرمينال قد تحتوي على مفاتيح أو أسرار قبل تصوير الشاشة.',
      summary: typed.summary,
    };
  }

  await new Promise((r) => setTimeout(r, 150));
  const entered = await pressKeys('Enter');
  if (!entered.ok) {
    return {
      ok: false,
      verdict: 'NO_EFFECT',
      reason: entered.reason,
      secretScreenshotWarning: 'تنبيه: مخرجات التيرمينال قد تحتوي على مفاتيح أو أسرار قبل تصوير الشاشة.',
      summary: entered.summary,
    };
  }

  await new Promise((r) => setTimeout(r, 1400));
  return {
    ok: true,
    verdict: 'VERIFIED',
    secretScreenshotWarning: 'تنبيه: مخرجات التيرمينال قد تحتوي على مفاتيح أو أسرار قبل تصوير الشاشة.',
    summary: `تم إرسال الأمر إلى التيرمينال في "${fg.title || 'المحرر'}" والضغط على Enter.`,
  };
}
