/**
 * Persistent PowerShell Worker: keeps one hidden powershell.exe process alive
 * with Win32 P/Invoke loaded once, eliminating ~900ms cold PS startup per call.
 * Commands are serialized through a promise queue using a unique sentinel line.
 */
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';

const P_INVOKE_INIT = [
  "$ErrorActionPreference='SilentlyContinue'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  '[Console]::InputEncoding=[Text.Encoding]::UTF8',
  'Add-Type -Namespace DevuseWin -Name Native -MemberDefinition \'',
  '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);',
  '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);',
  '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);',
  '[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);',
  '[DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);',
  '[DllImport("user32.dll")] public static extern IntPtr GetKeyboardLayout(uint idThread);',
  '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, int dwFlags, int dwExtraInfo);',
  '[DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);',
  '[DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);',
  '[DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);',
  '[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
  '[DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr hWnd);',
  '[DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);',
  '[DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();',
  '\'',
].join('; ');

type PsWorkerProc = ChildProcessByStdio<Writable, Readable, null>;

let proc: PsWorkerProc | null = null;
let initialized = false;
let queue: Promise<void> = Promise.resolve();
let reqCounter = 0;

function ensureWorker(): PsWorkerProc {
  if (proc && !proc.killed && proc.exitCode === null) {
    return proc;
  }
  initialized = false;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-NoExit', '-Command', '-'], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
    shell: false,
  });
  child.unref();
  (child.stdin as unknown as { unref?: () => void })?.unref?.();
  (child.stdout as unknown as { unref?: () => void })?.unref?.();
  child.once('exit', () => {
    proc = null;
    initialized = false;
  });
  proc = child;
  return child;
}

export function runInPsWorker(script: string, timeoutMs = 4000): Promise<string> {
  const job = queue.then(async () => {
    const child = ensureWorker();
    const id = ++reqCounter;
    const sentinel = `__DEVUSE_DONE_${id}__`;
    const prefix = initialized ? '' : `${P_INVOKE_INIT}; `;
    initialized = true;

    return new Promise<string>((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => {
        child.stdout.off('data', onData);
        reject(new Error('psWorker timeout'));
      }, timeoutMs);

      const onData = (chunk: Buffer | string) => {
        buf += chunk.toString();
        const idx = buf.indexOf(sentinel);
        if (idx >= 0) {
          clearTimeout(timer);
          child.stdout.off('data', onData);
          resolve(buf.slice(0, idx).trim());
        }
      };

      child.stdout.on('data', onData);
      const payload = `${prefix}${script}\n[Console]::Out.WriteLine('${sentinel}'); [Console]::Out.Flush()\n`;
      child.stdin.write(payload, 'utf8');
    });
  });

  queue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

export function stopPsWorker(): void {
  if (proc && !proc.killed) {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }
  proc = null;
  initialized = false;
}
