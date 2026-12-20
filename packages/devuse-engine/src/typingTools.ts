import { getForegroundWindowInfo, pressWinKey, withEnglishKeyboard } from './winInput';
import { assertVisibleAndActive } from './visibilityGate';
import { runInPsWorker } from './psWorker';

export interface TypingDeps {
  getForegroundWindow(): Promise<{ hwnd: number; pid: number; title: string } | null>;
  withEnglishKeyboard<T>(fn: () => Promise<T>): Promise<T>;
  typeAscii(chunk: string): Promise<void>;
  readClipboard(): Promise<string>;
  writeClipboard(text: string): Promise<void>;
  pressKeys(canonicalKey: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}

export interface TypingResult {
  ok: boolean;
  mode?: 'ascii' | 'clipboard';
  chunks?: number;
  reason?: 'no_foreground' | 'disallowed_key' | 'empty_text' | 'error';
  summary: string;
}

const ALLOWED_KEY_MAP: Record<string, string> = {
  enter: 'Enter',
  return: 'Enter',
  tab: 'Tab',
  esc: 'Esc',
  escape: 'Esc',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  'ctrl+a': 'Ctrl+A',
  'ctrl+c': 'Ctrl+C',
  'ctrl+v': 'Ctrl+V',
  'ctrl+l': 'Ctrl+L',
  'ctrl+t': 'Ctrl+T',
  'ctrl+w': 'Ctrl+W',
  'ctrl+f': 'Ctrl+F',
  'alt+tab': 'Alt+Tab',
  win: 'Win',
  lwin: 'Win',
};

export function normalizeAllowedKey(raw: string): string | null {
  const norm = (raw || '').trim().toLowerCase().replace(/\s+/g, '');
  return ALLOWED_KEY_MAP[norm] ?? null;
}

export function isAsciiText(text: string): boolean {
  return /^[\x20-\x7E\r\n\t]*$/.test(text);
}

/** Split long text into chunks without breaking UTF-16 surrogate pairs (emoji). */
export function chunkText(text: string, maxLen = 200): string[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [];
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += maxLen) {
    out.push(chars.slice(i, i + maxLen).join(''));
  }
  return out;
}

async function readWindowsClipboard(): Promise<string> {
  const out = await runInPsWorker(
    'Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue; $t=[System.Windows.Forms.Clipboard]::GetText(); if($null -eq $t){$t=""}; @{t=$t}|ConvertTo-Json -Compress',
    4000,
  );
  try {
    const parsed = JSON.parse(out) as { t?: string };
    return typeof parsed.t === 'string' ? parsed.t : '';
  } catch {
    return '';
  }
}

async function writeWindowsClipboard(text: string): Promise<void> {
  const b64 = Buffer.from(text, 'utf8').toString('base64');
  await runInPsWorker(
    `Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue; $s=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')); if($s.Length -eq 0){[System.Windows.Forms.Clipboard]::Clear()}else{[System.Windows.Forms.Clipboard]::SetText($s)}`,
    4000,
  );
}

async function sendNutKeys(canonicalKey: string): Promise<void> {
  if (canonicalKey === 'Win') {
    await pressWinKey();
    return;
  }
  const { Key, keyboard } = await import('@computer-use/nut-js');
  const tap = async (k: number) => {
    await keyboard.pressKey(k);
    await keyboard.releaseKey(k);
  };
  const combo = async (mod: number, k: number) => {
    await keyboard.pressKey(mod);
    await keyboard.pressKey(k);
    await keyboard.releaseKey(k);
    await keyboard.releaseKey(mod);
  };
  switch (canonicalKey) {
    case 'Enter':
      return tap(Key.Enter);
    case 'Tab':
      return tap(Key.Tab);
    case 'Esc':
      return tap(Key.Escape);
    case 'Up':
      return tap(Key.Up);
    case 'Down':
      return tap(Key.Down);
    case 'Left':
      return tap(Key.Left);
    case 'Right':
      return tap(Key.Right);
    case 'Ctrl+A':
      return combo(Key.LeftControl, Key.A);
    case 'Ctrl+C':
      return combo(Key.LeftControl, Key.C);
    case 'Ctrl+V':
      return combo(Key.LeftControl, Key.V);
    case 'Ctrl+L':
      return combo(Key.LeftControl, Key.L);
    case 'Ctrl+T':
      return combo(Key.LeftControl, Key.T);
    case 'Ctrl+W':
      return combo(Key.LeftControl, Key.W);
    case 'Ctrl+F':
      return combo(Key.LeftControl, Key.F);
    case 'Alt+Tab':
      return combo(Key.LeftAlt, Key.Tab);
  }
}

export const realTypingDeps: TypingDeps = {
  getForegroundWindow: getForegroundWindowInfo,
  withEnglishKeyboard,
  typeAscii: async (chunk) => {
    const { keyboard } = await import('@computer-use/nut-js');
    const prev = keyboard.config.autoDelayMs;
    try {
      keyboard.config.autoDelayMs = 8;
      await keyboard.type(chunk);
    } finally {
      keyboard.config.autoDelayMs = prev;
    }
  },
  readClipboard: readWindowsClipboard,
  writeClipboard: writeWindowsClipboard,
  pressKeys: sendNutKeys,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/**
 * Type text into the verified foreground window without logging the text itself.
 * ASCII uses keyboard.type under withEnglishKeyboard; non-ASCII uses clipboard + Ctrl+V
 * and always restores the previous clipboard content.
 */
export async function typeText(text: string, deps: TypingDeps = realTypingDeps): Promise<TypingResult> {
  await assertVisibleAndActive('كتابة نص');
  if (!text) {
    return { ok: false, reason: 'empty_text', summary: 'النص فارغ.' };
  }
  const fg = await deps.getForegroundWindow();
  if (!fg || fg.hwnd === 0 || fg.pid <= 0) {
    return {
      ok: false,
      reason: 'no_foreground',
      summary: 'لا توجد نافذة نشطة في المقدمة للكتابة فيها.',
    };
  }

  const chunks = chunkText(text, 200);
  if (isAsciiText(text)) {
    try {
      await deps.withEnglishKeyboard(async () => {
        for (const c of chunks) {
          await deps.typeAscii(c);
        }
      });
      return { ok: true, mode: 'ascii', chunks: chunks.length, summary: `تمت كتابة النص (${chunks.length} جزء).` };
    } catch (err) {
      return {
        ok: false,
        mode: 'ascii',
        reason: 'error',
        summary: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const previousClipboard = await deps.readClipboard();
  try {
    for (const c of chunks) {
      await deps.writeClipboard(c);
      await deps.pressKeys('Ctrl+V');
      await deps.sleep(60);
    }
    return { ok: true, mode: 'clipboard', chunks: chunks.length, summary: `تم لصق النص (${chunks.length} جزء).` };
  } catch (err) {
    return {
      ok: false,
      mode: 'clipboard',
      reason: 'error',
      summary: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await deps.writeClipboard(previousClipboard).catch(() => undefined);
  }
}

/** Press an allowlisted key or shortcut in the active foreground window. */
export async function pressKeys(rawKeys: string, deps: TypingDeps = realTypingDeps): Promise<TypingResult> {
  await assertVisibleAndActive('ضغط مفاتيح');
  const canonical = normalizeAllowedKey(rawKeys);
  if (!canonical) {
    return {
      ok: false,
      reason: 'disallowed_key',
      summary: `الاختصار "${rawKeys}" غير مسموح به.`,
    };
  }
  if (canonical !== 'Win') {
    const fg = await deps.getForegroundWindow();
    if (!fg || fg.hwnd === 0 || fg.pid <= 0) {
      return {
        ok: false,
        reason: 'no_foreground',
        summary: 'لا توجد نافذة نشطة في المقدمة.',
      };
    }
  }
  await deps.pressKeys(canonical);
  return { ok: true, summary: `تم ضغط ${canonical}.` };
}
