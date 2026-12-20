/**
 * App Launcher: launch (or focus) a resolved AppEntry WITHOUT a VLM and VERIFY
 * that it really opened.
 *
 * Strategy order:
 *   0. focus_existing   (already running with a window -> bring to front)
 *   1. uwp_appsfolder   explorer.exe shell:AppsFolder\<AppID>
 *   2. exe_spawn / lnk_explorer / protocol / cli_*   (primary kind first, then alternatives)
 *   5. shell_search     Win key + type + Enter (ASCII names only)
 *   6. hand-off         ok=false + handoffToVlm=true (caller runs the VLM loop)
 *
 * SECURITY: nothing here ever builds a command string. Executables are started
 * with spawn(file, argsArray, { shell: false }); the user's text is never part
 * of an argv, a PowerShell script, or a regex (only escaped, via env vars).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import type { AppEntry, FailureReason, LaunchOption } from './appIndex';
import { getAppLogger } from './appLogger';
import { escapeRegex } from './appText';
import { assertVisibleAndActive } from './visibilityGate';
import { runInPsWorker } from './psWorker';
import {
  ensureForeground,
  getForegroundWindowInfo,
  pressWinKey,
  verifyForegroundWithRetry,
  withEnglishKeyboard,
} from './winInput';

export interface LaunchOutcome {
  launched: boolean;
  foreground: boolean;
  ready: boolean;
  fallback?: 'web' | 'shell_search' | 'vlm';
  strategy: string;
  reason?: string;
}

export interface LaunchResult {
  ok: boolean;
  strategyUsed: string;
  pid?: number;
  windowTitle?: string;
  tResolveMs: number;
  tLaunchMs: number;
  tVerifyMs: number;
  tForegroundMs?: number;
  reason?: FailureReason | 'verify_unavailable' | 'foreground_blocked';
  detail?: string;
  /** True when every direct strategy failed and the VLM loop should take over. */
  handoffToVlm?: boolean;
  strategiesTried: string[];
  outcome?: LaunchOutcome;
}

export interface OpenOptions {
  inTerminal?: boolean;
  tResolveMs?: number;
  allowShellSearch?: boolean;
  /** Only bring an already-running app to front; never start a new instance. */
  focusOnly?: boolean;
  /** Budget for the primary strategy; later ones get fallbackTimeoutMs. */
  primaryTimeoutMs?: number;
  fallbackTimeoutMs?: number;
  /** Try this strategy first (e.g. winningStrategy from LocationMemory). */
  preferredStrategy?: string;
  /** Strategies already tried (for retry with a different strategy). */
  excludeStrategies?: string[];
}

export interface WatchSpec {
  procRegex: string;
  titleNewRegex: string;
  titleExistingRegex: string;
  acceptProcOnly: boolean;
  alwaysNew: boolean;
  special: '' | 'explorer';
  timeoutMs: number;
}

export type WatchTag =
  | 'READY'
  | 'FOCUSED'
  | 'EXISTING_UNFOCUSED'
  | 'MATCH'
  | 'ELEVATION'
  | 'TIMEOUT'
  | 'ERROR';

export interface WatchEvent {
  tag: WatchTag;
  pid?: number;
  title?: string;
  splash?: boolean;
  consent?: boolean;
  message?: string;
}

export interface Watcher {
  waitFor(tags: WatchTag[], timeoutMs: number): Promise<WatchEvent | null>;
  kill(): void;
}

export interface LauncherDeps {
  spawnDetached(file: string, args: string[], cwd?: string): Promise<{ pid?: number }>;
  startWatcher(spec: WatchSpec): Watcher;
  shellSearch(text: string): Promise<void>;
  exists(p: string): boolean;
  now(): number;
  verifyForeground?(spec: { pid?: number; procRegex?: string; titleRegex?: string }): Promise<{ ok: boolean }>;
  resolveChromeProfile?(): Promise<string | undefined>;
}

export interface PlannedStrategy {
  name: string;
  file: string;
  args: string[];
  cwd?: string;
}

const SAFE_TARGET_RE = /^[^\u0000-\u001f"<>|]+$/;
export const ALLOWED_PROTOCOLS = new Set([
  'ms-settings',
  'calculator',
  'ms-clock',
  'ms-windows-store',
  'ms-photos',
  'ms-screenclip',
  'ms-actioncenter',
  'microsoft.windows.camera',
  'outlookcal',
  'outlookmail',
]);

const SPLASH_FREE_OVERALL_TIMEOUT_MS = 18_000;

// ---------------------------------------------------------------------------
// Planning (pure)
// ---------------------------------------------------------------------------

export function isAsciiPrintable(text: string): boolean {
  return /^[\x20-\x7E]+$/.test(text);
}

export function isProtocolAllowed(uri: string): boolean {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(uri);
  return !!m && ALLOWED_PROTOCOLS.has(m[1].toLowerCase()) && SAFE_TARGET_RE.test(uri);
}

function optionToStrategy(
  opt: LaunchOption,
  inTerminal: boolean,
  exists: (p: string) => boolean,
): PlannedStrategy | null {
  const target = opt.launchTarget;
  if (!target || !SAFE_TARGET_RE.test(target)) return null;
  const args = (opt.args ?? []).filter((a) => typeof a === 'string');
  const cwd = opt.workingDir && exists(opt.workingDir) ? opt.workingDir : undefined;
  const isAbs = path.win32.isAbsolute(target);

  switch (opt.kind) {
    case 'uwp':
      return { name: 'uwp_appsfolder', file: 'explorer.exe', args: [`shell:AppsFolder\\${target}`] };
    case 'lnk':
      return isAbs && exists(target)
        ? { name: 'lnk_explorer', file: 'explorer.exe', args: [target] }
        : null;
    case 'protocol':
      return isProtocolAllowed(target)
        ? { name: 'protocol', file: 'explorer.exe', args: [target] }
        : null;
    case 'exe':
      if (isAbs && !exists(target)) return null;
      return { name: 'exe_spawn', file: target, args, cwd };
    case 'cli': {
      if (isAbs && !exists(target)) return null;
      if (inTerminal) return { name: 'cli_terminal', file: 'wt.exe', args: [target, ...args] };
      if (/\.(cmd|bat)$/i.test(target)) {
        return { name: 'cli_detached', file: 'cmd.exe', args: ['/d', '/c', target, ...args], cwd };
      }
      return { name: 'cli_detached', file: target, args, cwd };
    }
    default:
      return null;
  }
}

export function planStrategies(
  entry: AppEntry,
  opts: { inTerminal?: boolean } = {},
  exists: (p: string) => boolean = (p) => fs.existsSync(p),
): PlannedStrategy[] {
  const options: LaunchOption[] = [
    { kind: entry.kind, launchTarget: entry.launchTarget, args: entry.args, workingDir: entry.workingDir },
    ...(entry.alt ?? []),
  ];
  const out: PlannedStrategy[] = [];
  const seen = new Set<string>();
  for (const opt of options) {
    const s = optionToStrategy(opt, !!opts.inTerminal, exists);
    if (!s) continue;
    const key = `${s.file.toLowerCase()}|${s.args.join('\u0001')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  const prio: Record<string, number> = {
    exe_spawn: 0,
    lnk_explorer: 1,
    protocol: 2,
    uwp_appsfolder: 3,
    cli_terminal: 4,
    cli_detached: 5,
  };
  out.sort((a, b) => (prio[a.name] ?? 9) - (prio[b.name] ?? 9));
  return out;
}

export function buildWatchSpec(entry: AppEntry, timeoutMs = SPLASH_FREE_OVERALL_TIMEOUT_MS): WatchSpec {
  const names: string[] = [];
  if (entry.processName) names.push(entry.processName);
  const nospace = entry.displayName.replace(/\s+/g, '');
  if (entry.kind !== 'cli' && nospace.length >= 4) names.push(nospace);
  const uniq = [...new Set(names.map((n) => n.toLowerCase()))];
  const procRegex = uniq.length
    ? `(?i)^(?:${uniq.map(escapeRegex).join('|')})(?:$|[._ -])`
    : '';
  const display = entry.displayName.replace(/\s+v?\d+(?:\.\d+)*$/, '');
  const name = escapeRegex(display.trim());
  const isExplorer = entry.processName?.toLowerCase() === 'explorer' && /file explorer/i.test(entry.displayName);
  const isChrome = entry.processName?.toLowerCase() === 'chrome' && /chrome/i.test(entry.displayName);
  return {
    procRegex,
    titleNewRegex: name ? `(?i)(?:^|[^\\p{L}\\p{N}])${name}(?:$|[^\\p{L}\\p{N}])` : '',
    titleExistingRegex: isChrome
      ? '(?i)(?:Google Chrome|New Tab)\\s*$'
      : name
        ? `(?i)^(?:.*\\s[-\u2013\u2014|]\\s)?${name}\\s*$`
        : '',
    acceptProcOnly: entry.kind === 'uwp' || entry.kind === 'protocol',
    alwaysNew: isExplorer,
    special: isExplorer ? 'explorer' : '',
    timeoutMs,
  };
}

export function isElevationError(err: unknown): boolean {
  const e = err as NodeJS.ErrnoException | undefined;
  if (!e) return false;
  return e.code === 'UNKNOWN' || /\b740\b|elevat/i.test(String(e.message ?? ''));
}

// ---------------------------------------------------------------------------
// Real dependencies
// ---------------------------------------------------------------------------

/** Static PowerShell watcher. Parameters arrive ONLY through environment variables. */
export const WATCHER_SCRIPT = [
  "$ErrorActionPreference='SilentlyContinue'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  '$procRe=$env:DEVUSE_PROC_RE',
  '$titleEx=$env:DEVUSE_TITLE_EXISTING',
  '$titleNew=$env:DEVUSE_TITLE_NEW',
  "$alwaysNew=($env:DEVUSE_ALWAYS_NEW -eq '1')",
  "$procOnly=($env:DEVUSE_PROC_ONLY -eq '1')",
  '$special=$env:DEVUSE_SPECIAL',
  '$deadline=(Get-Date).AddMilliseconds([int]$env:DEVUSE_TIMEOUT_MS)',
  "$splash='(?i)splash|loading|updating|starting|installing|please wait'",
  'function Emit($tag,$obj){[Console]::Out.WriteLine($tag+" "+($obj|ConvertTo-Json -Compress));[Console]::Out.Flush()}',
  'function Wins($t){Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and (($procRe -and $_.ProcessName -match $procRe) -or ($t -and $_.MainWindowTitle -match $t))}}',
  'function Procs(){if($procRe){Get-Process|Where-Object{$_.ProcessName -match $procRe}}}',
  'if(-not $alwaysNew){',
  '  $ex=@(Wins $titleEx)|Sort-Object @{Expression={if($titleEx -and $_.MainWindowTitle -match $titleEx){0}else{1}}}|Select-Object -First 1',
  '  if($ex){',
  "    Add-Type -Namespace Devuse -Name Win -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h,int c); [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr h); [DllImport(\"user32.dll\")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach); [DllImport(\"user32.dll\")] public static extern void keybd_event(byte b,byte s,int f,int e); [DllImport(\"kernel32.dll\")] public static extern uint GetCurrentThreadId();'",
  '    $h=$ex.MainWindowHandle',
  '    function TryFocus($win){',
  '      $curFg=[Devuse.Win]::GetForegroundWindow()',
  '      [void][Devuse.Win]::ShowWindow($win,9)',
  '      $fgPid=0;$fgTid=[Devuse.Win]::GetWindowThreadProcessId($curFg,[ref]$fgPid)',
  '      $curTid=[Devuse.Win]::GetCurrentThreadId()',
  '      if($fgTid -ne 0 -and $fgTid -ne $curTid){[void][Devuse.Win]::AttachThreadInput($curTid,$fgTid,$true)}',
  '      [Devuse.Win]::keybd_event(0x12,0,0,0);[Devuse.Win]::keybd_event(0x12,0,2,0)',
  '      [void][Devuse.Win]::SetForegroundWindow($win)',
  '      if($fgTid -ne 0 -and $fgTid -ne $curTid){[void][Devuse.Win]::AttachThreadInput($curTid,$fgTid,$false)}',
  '    }',
  '    $fg=[Devuse.Win]::GetForegroundWindow()',
  '    $fgPid2=0;if($fg -ne [IntPtr]::Zero){[void][Devuse.Win]::GetWindowThreadProcessId($fg,[ref]$fgPid2)}',
  '    if($fg -eq [IntPtr]::Zero -or $fgPid2 -eq 0 -or ($fg -ne $h -and $fgPid2 -ne $ex.Id)){TryFocus $h;Start-Sleep -Milliseconds 120;$fg=[Devuse.Win]::GetForegroundWindow();$fgPid2=0;if($fg -ne [IntPtr]::Zero){[void][Devuse.Win]::GetWindowThreadProcessId($fg,[ref]$fgPid2)}}',
  '    if($fg -eq [IntPtr]::Zero -or $fgPid2 -eq 0 -or ($fg -ne $h -and $fgPid2 -ne $ex.Id)){TryFocus $h;Start-Sleep -Milliseconds 150;$fg=[Devuse.Win]::GetForegroundWindow();$fgPid2=0;if($fg -ne [IntPtr]::Zero){[void][Devuse.Win]::GetWindowThreadProcessId($fg,[ref]$fgPid2)}}',
  '    if($fg -ne [IntPtr]::Zero -and $fgPid2 -gt 0 -and ($fg -eq $h -or $fgPid2 -eq $ex.Id)){Emit \'FOCUSED\' @{pid=$ex.Id;title=$ex.MainWindowTitle};exit 0}',
  '    Emit \'EXISTING_UNFOCUSED\' @{pid=$ex.Id;title=$ex.MainWindowTitle};exit 0',
  '  }',
  '}',
  '$base=@(Wins $titleNew|ForEach-Object{$_.Id})',
  '$baseP=@(Procs|ForEach-Object{$_.Id})',
  '$baseCount=0',
  "if($special -eq 'explorer'){$baseCount=@((New-Object -ComObject Shell.Application).Windows()).Count}",
  "Emit 'READY' @{}",
  '$sawSplash=$false;$consent=$false',
  'while((Get-Date) -lt $deadline){',
  '  Start-Sleep -Milliseconds 250',
  "  if($special -eq 'explorer'){$c=@((New-Object -ComObject Shell.Application).Windows()).Count;if($c -gt $baseCount){Emit 'MATCH' @{pid=0;title='File Explorer'};exit 0};continue}",
  '  $hit=@(Wins $titleNew)|Where-Object{$base -notcontains $_.Id}|Select-Object -First 1',
  '  if($hit){',
  '    if($hit.MainWindowTitle -match $splash){$sawSplash=$true}else{Emit \'MATCH\' @{pid=$hit.Id;title=$hit.MainWindowTitle};exit 0}',
  '  }elseif($procOnly){',
  "    $p=@(Procs)|Where-Object{$baseP -notcontains $_.Id}|Select-Object -First 1",
  "    if($p){Emit 'MATCH' @{pid=$p.Id;title=''};exit 0}",
  '  }',
  "  if(-not $consent -and (Get-Process -Name consent)){$consent=$true;Emit 'ELEVATION' @{}}",
  '}',
  "Emit 'TIMEOUT' @{splash=$sawSplash;consent=$consent}",
].join('\n');

function psQuote(s: string): string {
  return `'${(s || '').replace(/'/g, "''")}'`;
}

/**
 * Persistent-worker Watcher: uses the shared `psWorker` instead of spawning
 * a new powershell.exe per command (~750ms savings) and polls every 100ms
 * with an immediate first check and 250ms adaptive back-off after 2s.
 */
export function createPowerShellWatcher(spec: WatchSpec): Watcher {
  let killed = false;
  let basePids: number[] = [];
  let baseProcPids: number[] = [];
  let baseExplorerCount = 0;

  const envHeader = [
    `$procRe=${psQuote(spec.procRegex)}`,
    `$titleEx=${psQuote(spec.titleExistingRegex)}`,
    `$titleNew=${psQuote(spec.titleNewRegex)}`,
    `$alwaysNew=${spec.alwaysNew ? '$true' : '$false'}`,
    `$procOnly=${spec.acceptProcOnly ? '$true' : '$false'}`,
    `$special=${psQuote(spec.special)}`,
    `$splash='(?i)splash|loading|updating|starting|installing|please wait'`,
    'function Wins($t){Get-Process -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0 -and (($procRe -and $_.ProcessName -match $procRe) -or ($t -and $_.MainWindowTitle -match $t))}}',
    'function Procs(){if($procRe){Get-Process -ErrorAction SilentlyContinue|Where-Object{$_.ProcessName -match $procRe}}}',
  ].join('; ');

  const initPromise: Promise<WatchEvent> = (async () => {
    const initScript = [
      envHeader,
      'if(-not $alwaysNew){ $ex=@(Wins $titleEx)|Sort-Object @{Expression={if($titleEx -and $_.MainWindowTitle -match $titleEx){0}else{1}}}|Select-Object -First 1; if($ex){ $h=$ex.MainWindowHandle; $fg=[DevuseWin.Native]::GetForegroundWindow(); [uint32]$fgPid2=0; if($fg -ne [IntPtr]::Zero){[void][DevuseWin.Native]::GetWindowThreadProcessId($fg,[ref]$fgPid2)}; if($fg -eq [IntPtr]::Zero -or $fgPid2 -eq 0 -or ($fg -ne $h -and $fgPid2 -ne $ex.Id)){ [void][DevuseWin.Native]::AllowSetForegroundWindow(-1); [void][DevuseWin.Native]::ShowWindow($h,9); $fgTid=0; if($fg -ne [IntPtr]::Zero){[uint32]$tmp=0;$fgTid=[DevuseWin.Native]::GetWindowThreadProcessId($fg,[ref]$tmp)}; $curTid=[DevuseWin.Native]::GetCurrentThreadId(); if($fgTid -ne 0 -and $fgTid -ne $curTid){[void][DevuseWin.Native]::AttachThreadInput($curTid,$fgTid,$true)}; [void][DevuseWin.Native]::SetForegroundWindow($h); if($fgTid -ne 0 -and $fgTid -ne $curTid){[void][DevuseWin.Native]::AttachThreadInput($curTid,$fgTid,$false)}; Start-Sleep -Milliseconds 90; $fg=[DevuseWin.Native]::GetForegroundWindow(); [uint32]$fgPid2=0; if($fg -ne [IntPtr]::Zero){[void][DevuseWin.Native]::GetWindowThreadProcessId($fg,[ref]$fgPid2)} }; if($fg -ne [IntPtr]::Zero -and $fgPid2 -gt 0 -and ($fg -eq $h -or $fgPid2 -eq $ex.Id)){ @{tag="FOCUSED";pid=[int]$ex.Id;title=[string]$ex.MainWindowTitle}|ConvertTo-Json -Compress } else { @{tag="EXISTING_UNFOCUSED";pid=[int]$ex.Id;title=[string]$ex.MainWindowTitle}|ConvertTo-Json -Compress } } else { $b=@(Wins $titleNew|ForEach-Object{[int]$_.Id}); $bp=@(Procs|ForEach-Object{[int]$_.Id}); $bc=0; if($special -eq "explorer"){$bc=@((New-Object -ComObject Shell.Application).Windows()).Count}; @{tag="READY";base=$b;baseP=$bp;baseCount=$bc}|ConvertTo-Json -Compress } } else { $b=@(Wins $titleNew|ForEach-Object{[int]$_.Id}); $bp=@(Procs|ForEach-Object{[int]$_.Id}); $bc=0; if($special -eq "explorer"){$bc=@((New-Object -ComObject Shell.Application).Windows()).Count}; @{tag="READY";base=$b;baseP=$bp;baseCount=$bc}|ConvertTo-Json -Compress }',
    ].join('; ');

    try {
      const raw = await runInPsWorker(initScript, 6000);
      const parsed = JSON.parse(raw) as {
        tag?: WatchTag;
        pid?: number;
        title?: string;
        base?: number[];
        baseP?: number[];
        baseCount?: number;
      };
      if (Array.isArray(parsed.base)) basePids = parsed.base;
      if (Array.isArray(parsed.baseP)) baseProcPids = parsed.baseP;
      if (typeof parsed.baseCount === 'number') baseExplorerCount = parsed.baseCount;
      return {
        tag: parsed.tag ?? 'READY',
        pid: parsed.pid,
        title: parsed.title,
      };
    } catch (err) {
      return { tag: 'ERROR', message: err instanceof Error ? err.message : String(err) };
    }
  })();

  const pollOnce = async (): Promise<WatchEvent | null> => {
    const pollScript = [
      envHeader,
      `$base=@(${basePids.join(',')})`,
      `$baseP=@(${baseProcPids.join(',')})`,
      `$baseCount=${baseExplorerCount}`,
      '$res=$null;',
      'if($special -eq "explorer"){ $c=@((New-Object -ComObject Shell.Application).Windows()).Count; if($c -gt $baseCount){ $res=@{tag="MATCH";pid=0;title="File Explorer"} } } else { $hit=@(Wins $titleNew)|Where-Object{$base -notcontains $_.Id}|Select-Object -First 1; if($hit){ if($hit.MainWindowTitle -match $splash){ $res=@{tag="SPLASH"} } else { $res=@{tag="MATCH";pid=[int]$hit.Id;title=[string]$hit.MainWindowTitle} } } elseif($procOnly){ $p=@(Procs)|Where-Object{$baseP -notcontains $_.Id}|Select-Object -First 1; if($p){ $res=@{tag="MATCH";pid=[int]$p.Id;title=""} } } }',
      'if(-not $res -and (Get-Process -Name consent -ErrorAction SilentlyContinue)){ $res=@{tag="ELEVATION"} }',
      'if(-not $res){ $res=@{tag="NONE"} }',
      '$res|ConvertTo-Json -Compress',
    ].join('; ');
    try {
      const raw = await runInPsWorker(pollScript, 3000);
      const parsed = JSON.parse(raw) as { tag?: string; pid?: number; title?: string };
      if (parsed.tag === 'MATCH') {
        return { tag: 'MATCH', pid: parsed.pid, title: parsed.title };
      }
      if (parsed.tag === 'ELEVATION') {
        return { tag: 'ELEVATION' };
      }
      return null;
    } catch {
      return null;
    }
  };

  return {
    async waitFor(tags, timeoutMs) {
      if (tags.includes('READY') || tags.includes('FOCUSED') || tags.includes('EXISTING_UNFOCUSED')) {
        const initEv = await initPromise;
        if (tags.includes(initEv.tag) || initEv.tag === 'ERROR') return initEv;
        return null;
      }
      await initPromise;
      const tStart = Date.now();
      const deadline = tStart + timeoutMs;
      while (!killed) {
        const hit = await pollOnce();
        if (hit && (tags.includes(hit.tag) || hit.tag === 'ERROR')) return hit;
        const now = Date.now();
        if (now >= deadline) return null;
        // Phase 2.2: 100ms polling for first 2s, then adaptive 250ms back-off
        const interval = now - tStart < 2000 ? 100 : 250;
        const waitMs = Math.min(interval, deadline - now);
        if (waitMs <= 0) return null;
        await new Promise((r) => setTimeout(r, waitMs));
      }
      return null;
    },
    kill() {
      killed = true;
    },
  };
}

export const realDeps: LauncherDeps = {
  spawnDetached(file, args, cwd) {
    return new Promise((resolve, reject) => {
      const child = spawn(file, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
        shell: false,
        cwd,
      });
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve({ pid: child.pid });
      });
    });
  },
  startWatcher: createPowerShellWatcher,
  async shellSearch(text) {
    if (!isAsciiPrintable(text)) throw new Error('shell search supports ASCII only');
    const { Key, keyboard } = await import('@computer-use/nut-js');
    const prev = keyboard.config.autoDelayMs;
    try {
      await pressWinKey();
      await new Promise((r) => setTimeout(r, 450));
      await withEnglishKeyboard(async () => {
        keyboard.config.autoDelayMs = 12;
        await keyboard.type(text);
        await new Promise((r) => setTimeout(r, 700));
        keyboard.config.autoDelayMs = 0;
        await keyboard.pressKey(Key.Enter);
        await keyboard.releaseKey(Key.Enter);
      });
    } finally {
      keyboard.config.autoDelayMs = prev;
    }
  },
  exists: (p) => fs.existsSync(p),
  now: () => Date.now(),
  verifyForeground: async (spec) => {
    const res = await verifyForegroundWithRetry(getForegroundWindowInfo, () =>
      ensureForeground({ pid: spec.pid, procRegex: spec.procRegex, titleRegex: spec.titleRegex }),
    );
    return { ok: res.ok };
  },
};

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

function fail(
  base: Pick<LaunchResult, 'tResolveMs' | 'strategiesTried'> & { tLaunchMs: number; tVerifyMs: number },
  reason: LaunchResult['reason'],
  detail: string,
  handoff: boolean,
): LaunchResult {
  return {
    ok: false,
    strategyUsed: 'none',
    reason,
    detail,
    handoffToVlm: handoff,
    outcome: {
      launched: false,
      foreground: false,
      ready: false,
      strategy: 'none',
      reason: reason ?? detail,
    },
    ...base,
  };
}

export async function openApp(
  entry: AppEntry,
  options: OpenOptions = {},
  deps: LauncherDeps = realDeps,
): Promise<LaunchResult> {
  await assertVisibleAndActive(entry.displayName);
  const log = getAppLogger();
  const tResolveMs = options.tResolveMs ?? 0;
  const tried: string[] = [];
  const t0 = deps.now();
  const primaryMs = options.primaryTimeoutMs ?? 5000;
  const fallbackMs = options.fallbackTimeoutMs ?? 4000;

  const watchSpec = buildWatchSpec(entry);
  const watcher = deps.startWatcher(watchSpec);
  try {
    const first = await watcher.waitFor(['READY', 'FOCUSED', 'EXISTING_UNFOCUSED'], 7000);
    if (!first || first.tag === 'ERROR') {
      return fail(
        { tResolveMs, tLaunchMs: deps.now() - t0, tVerifyMs: 0, strategiesTried: tried },
        'verify_unavailable',
        first?.message ?? 'watcher did not start in time',
        true,
      );
    }
    if (first.tag === 'FOCUSED') {
      const t = deps.now() - t0;
      tried.push('focus_existing');
      return {
        ok: true,
        strategyUsed: 'focus_existing',
        pid: first.pid,
        windowTitle: first.title,
        tResolveMs,
        tLaunchMs: t,
        tVerifyMs: 0,
        strategiesTried: tried,
        outcome: {
          launched: true,
          foreground: true,
          ready: true,
          strategy: 'focus_existing',
        },
      };
    }
    // 1.1 No duplicate instances: if an existing window was found, NEVER run any launch strategy.
    // Only retry focusing techniques via verifyForeground.
    if (first.tag === 'EXISTING_UNFOCUSED') {
      tried.push('focus_existing');
      const fg0 = deps.now();
      const fg = deps.verifyForeground
        ? await deps.verifyForeground({
            pid: first.pid,
            procRegex: watchSpec.procRegex,
            titleRegex: watchSpec.titleExistingRegex,
          })
        : { ok: false };
      const tFg = deps.now() - fg0;
      const t = deps.now() - t0;
      return {
        ok: true,
        strategyUsed: 'focus_existing',
        pid: first.pid,
        windowTitle: first.title,
        tResolveMs,
        tLaunchMs: t - tFg,
        tVerifyMs: 0,
        tForegroundMs: tFg,
        reason: fg.ok ? undefined : 'foreground_blocked',
        detail: fg.ok ? undefined : `${entry.displayName} مفتوح بالفعل لكن تعذر نقله للمقدمة.`,
        strategiesTried: tried,
        outcome: {
          launched: true,
          foreground: fg.ok,
          ready: true,
          strategy: 'focus_existing',
          reason: fg.ok ? undefined : 'foreground_blocked',
        },
      };
    }

    if (options.focusOnly) {
      return fail(
        { tResolveMs, tLaunchMs: deps.now() - t0, tVerifyMs: 0, strategiesTried: tried },
        'not_found',
        `${entry.displayName} is not running (no window to focus).`,
        false,
      );
    }

    const excluded = new Set(options.excludeStrategies ?? []);
    let plan = planStrategies(entry, { inTerminal: options.inTerminal }, deps.exists).filter(
      (s) => !excluded.has(s.name),
    );
    if (options.preferredStrategy) {
      const pref = options.preferredStrategy;
      plan = [...plan].sort((a, b) => (a.name === pref ? -1 : b.name === pref ? 1 : 0));
    }
    let tLaunchEnd = deps.now();
    let verifyStart = tLaunchEnd;
    let lastDetail = '';
    let sawElevation = false;

    const verifyHit = async (ev: WatchEvent, strategy: string): Promise<LaunchResult> => {
      const fg0 = deps.now();
      const fg = deps.verifyForeground
        ? await deps.verifyForeground({
            pid: ev.pid,
            procRegex: watchSpec.procRegex,
            titleRegex: watchSpec.titleNewRegex,
          })
        : { ok: true };
      const tFg = deps.now() - fg0;
      return {
        ok: true,
        strategyUsed: strategy,
        pid: ev.pid || undefined,
        windowTitle: ev.title || undefined,
        tResolveMs,
        tLaunchMs: verifyStart - t0,
        tVerifyMs: fg0 - verifyStart,
        tForegroundMs: tFg,
        reason: fg.ok ? undefined : 'foreground_blocked',
        detail: fg.ok ? undefined : `${entry.displayName} اتفتح لكن تعذر نقله للمقدمة.`,
        strategiesTried: tried,
        outcome: {
          launched: true,
          foreground: fg.ok,
          ready: true,
          fallback: strategy === 'shell_search' ? 'shell_search' : undefined,
          strategy,
          reason: fg.ok ? undefined : 'foreground_blocked',
        },
      };
    };

    for (let i = 0; i < plan.length; i += 1) {
      const s = plan[i];
      tried.push(s.name);
      try {
        await deps.spawnDetached(s.file, s.args, s.cwd);
      } catch (err) {
        if (isElevationError(err)) {
          return fail(
            { tResolveMs, tLaunchMs: deps.now() - t0, tVerifyMs: 0, strategiesTried: tried },
            'elevation',
            `${entry.displayName} requires administrator elevation; not attempting to bypass.`,
            false,
          );
        }
        lastDetail = err instanceof Error ? err.message : String(err);
        log.warn(`[AppLauncher] ${s.name} failed to start: ${lastDetail}`);
        continue;
      }
      tLaunchEnd = deps.now();
      verifyStart = tLaunchEnd;
      const ev = await watcher.waitFor(['MATCH', 'ELEVATION', 'TIMEOUT'], i === 0 ? primaryMs : fallbackMs);
      if (ev?.tag === 'MATCH') return await verifyHit(ev, s.name);
      if (ev?.tag === 'ELEVATION') {
        sawElevation = true;
        break;
      }
      lastDetail = `no matching window within ${i === 0 ? primaryMs : fallbackMs}ms`;
      if (ev?.tag === 'TIMEOUT') break;
      // 1.4 Final poll before escalating so a late window is not followed by a second launch
      const late = await watcher.waitFor(['MATCH'], 500);
      if (late?.tag === 'MATCH') return await verifyHit(late, s.name);
    }

    if (sawElevation) {
      return fail(
        { tResolveMs, tLaunchMs: verifyStart - t0, tVerifyMs: deps.now() - verifyStart, strategiesTried: tried },
        'elevation',
        'A UAC/elevation prompt appeared. Please approve it manually; the agent will not bypass it.',
        false,
      );
    }

    if (options.allowShellSearch !== false && isAsciiPrintable(entry.displayName)) {
      tried.push('shell_search');
      try {
        await deps.shellSearch(entry.displayName);
        verifyStart = deps.now();
        const ev = await watcher.waitFor(['MATCH', 'ELEVATION', 'TIMEOUT'], fallbackMs);
        if (ev?.tag === 'MATCH') return await verifyHit(ev, 'shell_search');
        if (ev?.tag === 'ELEVATION') {
          return fail(
            { tResolveMs, tLaunchMs: verifyStart - t0, tVerifyMs: deps.now() - verifyStart, strategiesTried: tried },
            'elevation',
            'A UAC/elevation prompt appeared.',
            false,
          );
        }
      } catch (err) {
        lastDetail = err instanceof Error ? err.message : String(err);
      }
    }

    return fail(
      { tResolveMs, tLaunchMs: verifyStart - t0, tVerifyMs: deps.now() - verifyStart, strategiesTried: tried },
      plan.length === 0 ? 'not_found' : 'timeout',
      lastDetail || 'all strategies exhausted',
      true,
    );
  } finally {
    watcher.kill();
  }
}

/** Open an allowlisted https:// URL directly in the browser without shell interpolation. */
export async function openWebUrl(
  url: string,
  deps: Pick<LauncherDeps, 'spawnDetached' | 'exists' | 'now' | 'resolveChromeProfile'> = realDeps,
): Promise<LaunchResult> {
  await assertVisibleAndActive(url);
  const t0 = deps.now();
  if (!/^https:\/\/[^\s"<>|]+$/i.test(url)) {
    return {
      ok: false,
      strategyUsed: 'none',
      tResolveMs: 0,
      tLaunchMs: 0,
      tVerifyMs: 0,
      reason: 'not_found',
      detail: 'URL must be a valid https:// address',
      strategiesTried: [],
    };
  }
  const browsers = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  const exe = browsers.find((b) => deps.exists(b)) ?? 'explorer.exe';
  let chromeProfile: string | undefined;
  if (exe.toLowerCase().endsWith('chrome.exe') && deps.resolveChromeProfile) {
    try {
      chromeProfile = await deps.resolveChromeProfile();
    } catch {
      chromeProfile = undefined;
    }
  }
  const args =
    chromeProfile && exe.toLowerCase().endsWith('chrome.exe')
      ? [`--profile-directory=${chromeProfile}`, url]
      : [url];
  try {
    const { pid } = await deps.spawnDetached(exe, args);
    return {
      ok: true,
      strategyUsed: 'open_url',
      pid,
      tResolveMs: 0,
      tLaunchMs: deps.now() - t0,
      tVerifyMs: 0,
      strategiesTried: ['open_url'],
    };
  } catch (err) {
    return {
      ok: false,
      strategyUsed: 'open_url',
      tResolveMs: 0,
      tLaunchMs: deps.now() - t0,
      tVerifyMs: 0,
      reason: 'launch_error',
      detail: err instanceof Error ? err.message : String(err),
      handoffToVlm: true,
      strategiesTried: ['open_url'],
    };
  }
}

/** Fast, cheap list of running process names (lowercase, no .exe). */
export async function listRunningProcessNames(): Promise<Set<string>> {
  return new Promise((resolve) => {
    const child = spawn('tasklist.exe', ['/FO', 'CSV', '/NH'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      shell: false,
    });
    let out = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (c: string) => {
      out += c;
    });
    const done = () => {
      const names = new Set<string>();
      for (const line of out.split(/\r?\n/)) {
        const m = /^"([^"]+)"/.exec(line);
        if (m) names.add(m[1].replace(/\.exe$/i, '').toLowerCase());
      }
      resolve(names);
    };
    child.once('error', () => resolve(new Set()));
    child.once('close', done);
    setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    }, 4000).unref();
  });
}
