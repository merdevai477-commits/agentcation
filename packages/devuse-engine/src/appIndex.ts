/**
 * App Index: a unified registry of every launchable app on this PC.
 *
 * Sources (all optional, a failing source never breaks the others):
 *   1. Get-StartApps (UWP + classic)         2. Start Menu .lnk files (resolved)
 *   3. Registry App Paths (HKLM/HKCU)        4. Uninstall keys
 *   5. CLI tools found on PATH               6. Running processes with a window
 *
 * SECURITY: every PowerShell script here is a static string. No user text is
 * ever interpolated into a command line.
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { getAppLogger } from './appLogger';
import { APP_BUILD_HASH } from './buildInfo';
import { buildNameVariants, canonicalName, normalizeText } from './appText';

export type AppKind = 'uwp' | 'exe' | 'lnk' | 'protocol' | 'cli';

export interface LaunchOption {
  kind: AppKind;
  launchTarget: string;
  args?: string[];
  workingDir?: string;
}

export interface AppEntry {
  id: string;
  displayName: string;
  normalizedNames: string[];
  kind: AppKind;
  launchTarget: string;
  args?: string[];
  workingDir?: string;
  processName?: string;
  source: string[];
  lastLaunchedAt?: number;
  launchCount: number;
  /** Secondary launch options tried after the primary one fails. */
  alt?: LaunchOption[];
}

export type FailureReason =
  | 'not_found'
  | 'timeout'
  | 'elevation'
  | 'ambiguous'
  | 'launch_error';

export interface FailureRecord {
  at: number;
  query: string;
  reason: FailureReason;
  detail?: string;
}

export interface AppIndexFile {
  version: 1;
  schemaVersion: number;
  buildHash: string;
  builtAt: number;
  entries: AppEntry[];
  userAliases: Record<string, string>;
  failures: FailureRecord[];
}

export const INDEX_SCHEMA_VERSION = 4;
export const INDEX_BUILD_HASH = APP_BUILD_HASH;

export interface RawApp {
  displayName: string;
  kind: AppKind;
  launchTarget: string;
  args?: string[];
  workingDir?: string;
  processName?: string;
  source: string;
  extraNames?: string[];
}

export const INDEX_TTL_MS = 24 * 60 * 60 * 1000;
export const PS_TIMEOUT_MS = 10_000;
const MAX_FAILURES = 200;

// ---------------------------------------------------------------------------
// PowerShell runner (static scripts only)
// ---------------------------------------------------------------------------

export function runPowerShell(
  script: string,
  options: { timeoutMs?: number; env?: Record<string, string> } = {},
): Promise<string> {
  const prelude =
    "$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;";
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', prelude + script],
      {
        timeout: options.timeoutMs ?? PS_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, ...(options.env ?? {}) },
        encoding: 'utf8',
      },
      (error, stdout) => {
        if (error && !stdout) {
          reject(error);
          return;
        }
        resolve(stdout);
      },
    );
  });
}

function parseJsonArray(stdout: string): Record<string, unknown>[] {
  const trimmed = (stdout || '').trim().replace(/^\uFEFF/, '');
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.filter(
      (item): item is Record<string, unknown> =>
        !!item && typeof item === 'object' && !Array.isArray(item),
    );
  } catch {
    return [];
  }
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function expandEnv(value: string): string {
  return value.replace(/%([^%]+)%/g, (_m, name: string) => process.env[name] ?? `%${name}%`);
}

/** Split a Windows argument string into an argv array (quotes respected). */
export function splitArgs(raw: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null = re.exec(raw);
  while (m) {
    out.push(m[1] ?? m[2] ?? '');
    m = re.exec(raw);
  }
  return out;
}

const LAUNCHER_STUBS = /^(update|squirrel|launcher|launch|setup|start|app|electron|msiexec|rundll32|explorer|javaw|java)$/i;

export function processNameFromExe(exePath: string, args: string[] = []): string | undefined {
  const base = path.win32.basename(exePath).replace(/\.exe$/i, '');
  if (!base) return undefined;
  if (LAUNCHER_STUBS.test(base)) {
    const joined = args.join(' ');
    const hint = /--processStart\s+"?([^\s"]+?)(?:\.exe)?"?(?:\s|$)/i.exec(joined);
    return hint ? hint[1] : undefined;
  }
  return base;
}

// ---------------------------------------------------------------------------
// Source scripts
// ---------------------------------------------------------------------------

const PS_START_APPS = [
  '$exeMap=@{};',
  'Get-AppxPackage | ForEach-Object {',
  '  $p=$_; $m=Join-Path $p.InstallLocation "AppxManifest.xml";',
  '  if(Test-Path -LiteralPath $m){ try { $x=[xml](Get-Content -LiteralPath $m -Raw); foreach($a in @($x.Package.Applications.Application)){ if($a.Id -and $a.Executable){ $exeMap["$($p.PackageFamilyName)!$($a.Id)"]=$a.Executable } } } catch {} }',
  '};',
  'Get-StartApps | ForEach-Object { [pscustomobject]@{ Name=$_.Name; AppID=$_.AppID; Exe=$exeMap[$_.AppID] } } | ConvertTo-Json -Compress',
].join('');

const PS_LNK = [
  '$sh=New-Object -ComObject WScript.Shell;',
  '$roots=@("$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs","$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs");',
  '$out=foreach($r in $roots){if(Test-Path -LiteralPath $r){Get-ChildItem -LiteralPath $r -Filter *.lnk -Recurse -File | ForEach-Object {',
  '$l=$sh.CreateShortcut($_.FullName);',
  '[pscustomobject]@{Name=$_.BaseName;Lnk=$_.FullName;Target=$l.TargetPath;Args=$l.Arguments;WorkDir=$l.WorkingDirectory}}}};',
  '@($out) | ConvertTo-Json -Compress',
].join('');

const PS_APP_PATHS = [
  "$keys='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths';",
  '$out=foreach($k in $keys){if(Test-Path $k){Get-ChildItem $k | ForEach-Object {$p=Get-ItemProperty -LiteralPath $_.PSPath;',
  "[pscustomobject]@{Key=$_.PSChildName;Path=$p.'(default)'}}}};",
  '@($out) | ConvertTo-Json -Compress',
].join('');

const PS_UNINSTALL = [
  "$keys='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*';",
  '$out=foreach($k in $keys){Get-ItemProperty -Path $k | Where-Object {$_.DisplayName -and $_.SystemComponent -ne 1} | ForEach-Object {',
  '[pscustomobject]@{DisplayName=$_.DisplayName;InstallLocation=$_.InstallLocation;DisplayIcon=$_.DisplayIcon}}};',
  '@($out) | ConvertTo-Json -Compress',
].join('');

const PS_RUNNING = [
  "$out=Get-Process | Where-Object {$_.MainWindowTitle -and $_.Path} | ForEach-Object {",
  '[pscustomobject]@{ProcessName=$_.ProcessName;Title=$_.MainWindowTitle;Path=$_.Path;Description=$_.Description}};',
  '@($out) | ConvertTo-Json -Compress',
].join('');

// ---------------------------------------------------------------------------
// Parsers (pure, exported for tests)
// ---------------------------------------------------------------------------

const CLASSIC_APPID_RE = /^(?:[a-z]:\\|%|\{[0-9a-f-]{36}\})/i;
const START_NOISE = /^uninstall\b|\buninstall\b|\bhelp\b|\breadme\b|\bdocumentation\b|\bwebsite\b/i;

export function parseStartApps(rows: Record<string, unknown>[]): RawApp[] {
  const out: RawApp[] = [];
  for (const row of rows) {
    const name = str(row.Name);
    const appId = str(row.AppID);
    if (!name || !appId) continue;
    if (/^https?:/i.test(appId) || START_NOISE.test(name)) continue;
    let processName: string | undefined;
    const extraNames: string[] = [];
    const exeHint = str(row.Exe);
    if (exeHint) {
      processName = processNameFromExe(exeHint);
      extraNames.push(path.win32.basename(exeHint));
    } else if (/^[a-z]:\\.*\.exe$/i.test(expandEnv(appId))) {
      processName = processNameFromExe(expandEnv(appId));
      extraNames.push(path.win32.basename(appId));
    }
    out.push({
      displayName: name,
      kind: 'uwp',
      launchTarget: appId,
      processName,
      source: CLASSIC_APPID_RE.test(appId) ? 'startapps:classic' : 'startapps:uwp',
      extraNames,
    });
  }
  return out;
}

const LNK_NOISE = /uninstall|readme|read me|help|documentation|release notes|website|license|eula|what'?s new/i;

export function parseLnk(rows: Record<string, unknown>[]): RawApp[] {
  const out: RawApp[] = [];
  for (const row of rows) {
    const name = str(row.Name);
    const lnk = str(row.Lnk);
    if (!name || !lnk || LNK_NOISE.test(name)) continue;
    const target = expandEnv(str(row.Target));
    const args = splitArgs(str(row.Args));
    const workingDir = expandEnv(str(row.WorkDir)) || undefined;
    if (target && /\.exe$/i.test(target)) {
      out.push({
        displayName: name,
        kind: 'exe',
        launchTarget: target,
        args: args.length ? args : undefined,
        workingDir,
        processName: processNameFromExe(target, args),
        source: 'lnk',
        extraNames: [path.win32.basename(target)],
      });
    } else {
      out.push({
        displayName: name,
        kind: 'lnk',
        launchTarget: lnk,
        source: 'lnk',
      });
    }
  }
  return out;
}

export function parseAppPaths(
  rows: Record<string, unknown>[],
  exists: (p: string) => boolean = () => true,
): RawApp[] {
  const out: RawApp[] = [];
  for (const row of rows) {
    const key = str(row.Key);
    const rawPath = str(row.Path).replace(/^"|"$/g, '');
    if (!key || !rawPath) continue;
    const exe = expandEnv(rawPath);
    if (!/\.exe$/i.test(exe)) continue;
    if (path.win32.isAbsolute(exe) && !exists(exe)) continue;
    out.push({
      displayName: key.replace(/\.exe$/i, ''),
      kind: 'exe',
      launchTarget: exe,
      processName: processNameFromExe(exe),
      source: 'apppaths',
      extraNames: [path.win32.basename(exe)],
    });
  }
  return out;
}

const UNINSTALL_NOISE = /redistributable|runtime|\bsdk\b|driver|update for|hotfix|\bkb\d+|visual c\+\+|\.net |webview2|vcredist/i;

export function exeFromDisplayIcon(icon: string): string | null {
  if (!icon) return null;
  const cleaned = expandEnv(icon.replace(/,\s*-?\d+\s*$/, '').replace(/^"|"$/g, '').trim());
  return /\.exe$/i.test(cleaned) ? cleaned : null;
}

export function parseUninstall(rows: Record<string, unknown>[]): RawApp[] {
  const out: RawApp[] = [];
  for (const row of rows) {
    const name = str(row.DisplayName);
    if (!name || UNINSTALL_NOISE.test(name)) continue;
    let exe = exeFromDisplayIcon(str(row.DisplayIcon));
    if (exe && /unins|uninstall|setup|installer/i.test(path.win32.basename(exe))) {
      exe = null;
    }
    if (!exe) {
      const dir = expandEnv(str(row.InstallLocation));
      if (dir) exe = pickExeInDir(dir, name);
    }
    if (!exe) continue;
    out.push({
      displayName: name,
      kind: 'exe',
      launchTarget: exe,
      processName: processNameFromExe(exe),
      source: 'uninstall',
      extraNames: [path.win32.basename(exe)],
    });
  }
  return out;
}

function pickExeInDir(dir: string, displayName: string): string | null {
  try {
    const wanted = normalizeText(displayName).replace(/\s+/g, '');
    const files = fs
      .readdirSync(dir)
      .filter((f) => /\.exe$/i.test(f) && !/unins|uninstall|setup|install|update|crash/i.test(f));
    for (const f of files) {
      const base = normalizeText(f.replace(/\.exe$/i, '')).replace(/\s+/g, '');
      if (base && (wanted.includes(base) || base.includes(wanted))) {
        return path.join(dir, f);
      }
    }
  } catch {
    // unreadable dir
  }
  return null;
}

export function parseRunning(rows: Record<string, unknown>[]): RawApp[] {
  const out: RawApp[] = [];
  for (const row of rows) {
    const proc = str(row.ProcessName);
    const exe = str(row.Path);
    if (!proc || !exe) continue;
    if (/\\Windows\\(System32|SystemApps)\\/i.test(exe) && !/notepad|mspaint|taskmgr/i.test(exe)) continue;
    out.push({
      displayName: str(row.Description) || proc,
      kind: 'exe',
      launchTarget: exe,
      processName: proc,
      source: 'running',
      extraNames: [path.win32.basename(exe)],
    });
  }
  return out;
}

export const KNOWN_CLI_TOOLS = [
  'code',
  'cursor',
  'git',
  'node',
  'npm',
  'pnpm',
  'yarn',
  'python',
  'py',
  'pwsh',
  'wt',
  'docker',
  'adb',
  'flutter',
  'java',
  'go',
  'cargo',
  'gh',
  'ssh',
  'dotnet',
  'ffmpeg',
];

export function scanPathForCli(
  envPath: string = process.env.PATH ?? process.env.Path ?? '',
  exists: (p: string) => boolean = (p) => fs.existsSync(p),
): RawApp[] {
  const dirs = envPath.split(';').map((d) => d.trim()).filter(Boolean);
  const out: RawApp[] = [];
  for (const tool of KNOWN_CLI_TOOLS) {
    let found: string | null = null;
    for (const dir of dirs) {
      for (const ext of ['.exe', '.cmd', '.bat', '.com']) {
        const candidate = path.win32.join(dir, tool + ext);
        if (exists(candidate)) {
          found = candidate;
          break;
        }
      }
      if (found) break;
    }
    if (found) {
      out.push({
        displayName: tool,
        kind: 'cli',
        launchTarget: found,
        processName: tool,
        source: 'path',
      });
    }
  }
  return out;
}

/** Always-available Windows built-ins so common requests work even if all sources fail. */
export const BUILTIN_APPS: RawApp[] = [
  { displayName: 'Notepad', kind: 'exe', launchTarget: 'notepad.exe', processName: 'notepad', source: 'builtin' },
  { displayName: 'Paint', kind: 'exe', launchTarget: 'mspaint.exe', processName: 'mspaint', source: 'builtin' },
  { displayName: 'File Explorer', kind: 'exe', launchTarget: 'explorer.exe', processName: 'explorer', source: 'builtin' },
  { displayName: 'Task Manager', kind: 'exe', launchTarget: 'taskmgr.exe', processName: 'Taskmgr', source: 'builtin' },
  { displayName: 'Windows Terminal', kind: 'exe', launchTarget: 'wt.exe', processName: 'WindowsTerminal', source: 'builtin' },
  { displayName: 'Command Prompt', kind: 'exe', launchTarget: 'cmd.exe', processName: 'cmd', source: 'builtin' },
  { displayName: 'Windows PowerShell', kind: 'exe', launchTarget: 'powershell.exe', processName: 'powershell', source: 'builtin' },
  { displayName: 'Snipping Tool', kind: 'exe', launchTarget: 'snippingtool.exe', processName: 'SnippingTool', source: 'builtin' },
  { displayName: 'Settings', kind: 'protocol', launchTarget: 'ms-settings:', processName: 'SystemSettings', source: 'builtin' },
  { displayName: 'Calculator', kind: 'protocol', launchTarget: 'calculator:', processName: 'CalculatorApp', source: 'builtin' },
  { displayName: 'Clock', kind: 'protocol', launchTarget: 'ms-clock:', processName: 'Time', source: 'builtin' },
  { displayName: 'Microsoft Store', kind: 'protocol', launchTarget: 'ms-windows-store:', processName: 'WinStore.App', source: 'builtin' },
  { displayName: 'Photos', kind: 'protocol', launchTarget: 'ms-photos:', processName: 'Photos', source: 'builtin' },
];

// ---------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------

const SOURCE_PRIORITY: Record<string, number> = {
  'startapps:uwp': 100,
  'startapps:classic': 90,
  lnk: 70,
  apppaths: 60,
  uninstall: 50,
  builtin: 40,
  running: 30,
  path: 20,
};

const NAME_PRIORITY: string[] = [
  'startapps:uwp',
  'startapps:classic',
  'lnk',
  'uninstall',
  'apppaths',
  'builtin',
  'running',
  'path',
];

/** Process-name hints for apps whose launcher/AppID does not reveal the real process. */
export const PROCESS_HINTS: Record<string, string> = {
  'visual studio code': 'Code',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  discord: 'Discord',
  spotify: 'Spotify',
  'android studio': 'studio64',
  terminal: 'WindowsTerminal',
  word: 'WINWORD',
  excel: 'EXCEL',
  powerpoint: 'POWERPNT',
  'snipping tool': 'SnippingTool',
  paint: 'mspaint',
  calculator: 'CalculatorApp',
  settings: 'SystemSettings',
  'task manager': 'Taskmgr',
  'file explorer': 'explorer',
  teams: 'ms-teams',
  zoom: 'Zoom',
  steam: 'steam',
  obs: 'obs64',
  'obs studio': 'obs64',
  postman: 'Postman',
  figma: 'Figma',
  docker: 'Docker Desktop',
  'docker desktop': 'Docker Desktop',
};

export function makeEntryId(kind: AppKind, launchTarget: string, args: string[] = []): string {
  return crypto
    .createHash('sha1')
    .update(`${kind}|${launchTarget.toLowerCase()}|${args.join(' ').toLowerCase()}`)
    .digest('hex')
    .slice(0, 12);
}

/** Extract version-independent PackageFamilyName from WindowsApps path or UWP AppID. */
export function extractAppxFamily(target: string): string | null {
  const mPath = /\\WindowsApps\\([^_\\]+)_[^_\\]+_[^_\\]+__([a-z0-9]+)(?:\\|$)/i.exec(target);
  if (mPath) return `${mPath[1]}_${mPath[2]}`.toLowerCase();
  const mId = /^([^_!]+_[a-z0-9]+)!/i.exec(target);
  if (mId) return mId[1].toLowerCase();
  return null;
}

export function isEntryTargetValid(
  entry: Pick<AppEntry, 'kind' | 'launchTarget'>,
  exists: (p: string) => boolean = (p) => fs.existsSync(p),
): boolean {
  if (entry.kind === 'exe' || entry.kind === 'lnk' || entry.kind === 'cli') {
    if (path.win32.isAbsolute(entry.launchTarget)) {
      return exists(entry.launchTarget);
    }
  }
  return true;
}

function exeKey(raw: RawApp): string | null {
  if (raw.kind === 'uwp') {
    const expanded = expandEnv(raw.launchTarget);
    return /^[a-z]:\\.*\.exe$/i.test(expanded) ? `p:${expanded.toLowerCase()}` : null;
  }
  if (raw.kind === 'exe' || raw.kind === 'cli') {
    if (raw.args?.length || /proxy\.exe$/i.test(raw.launchTarget)) return null;
    return /[\\/]/.test(raw.launchTarget) ? `p:${raw.launchTarget.toLowerCase()}` : `b:${raw.launchTarget.toLowerCase()}`;
  }
  return null;
}

/** Merge raw records from all sources into one entry per real application. */
export function mergeRawApps(raws: RawApp[]): AppEntry[] {
  const parent = new Map<number, number>();
  const find = (i: number): number => {
    let r = i;
    while (parent.get(r) !== r) r = parent.get(r) as number;
    let cur = i;
    while (parent.get(cur) !== r) {
      const next = parent.get(cur) as number;
      parent.set(cur, r);
      cur = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const keyOwner = new Map<string, number>();
  raws.forEach((raw, i) => {
    parent.set(i, i);
    const keys = [`n:${canonicalName(raw.displayName)}`];
    if (raw.source === 'path') {
      keys.push(`cli:${raw.displayName.toLowerCase()}`);
    } else {
      const ek = exeKey(raw);
      if (ek) keys.push(ek);
      if (raw.processName && !raw.args?.length && raw.kind !== 'protocol') {
        keys.push(`proc:${raw.processName.toLowerCase()}`);
      }
      const appx = extractAppxFamily(raw.launchTarget);
      if (appx) keys.push(`appx:${appx}`);
    }
    for (const key of keys) {
      if (key === 'n:') continue;
      const owner = keyOwner.get(key);
      if (owner === undefined) keyOwner.set(key, i);
      else union(i, owner);
    }
  });

  const groups = new Map<number, RawApp[]>();
  raws.forEach((raw, i) => {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(raw);
    groups.set(root, list);
  });

  const entries: AppEntry[] = [];
  for (const members of groups.values()) {
    const sorted = [...members].sort(
      (a, b) => (SOURCE_PRIORITY[b.source] ?? 0) - (SOURCE_PRIORITY[a.source] ?? 0),
    );
    const primary = sorted[0];
    const nameSource =
      NAME_PRIORITY.map((s) => members.find((m) => m.source === s)).find(Boolean) ?? primary;
    const processName =
      members.map((m) => m.processName).find((p) => !!p) ??
      PROCESS_HINTS[canonicalName(nameSource.displayName)];
    const extras = new Set<string>();
    for (const m of members) {
      for (const v of buildNameVariants(m.displayName, m.extraNames ?? [])) extras.add(v);
      if (m.processName) extras.add(normalizeText(m.processName));
    }
    const alt: LaunchOption[] = [];
    const seen = new Set<string>([`${primary.kind}|${primary.launchTarget.toLowerCase()}`]);
    for (const m of sorted.slice(1)) {
      const k = `${m.kind}|${m.launchTarget.toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      alt.push({ kind: m.kind, launchTarget: m.launchTarget, args: m.args, workingDir: m.workingDir });
    }
    const entry: AppEntry = {
      id: makeEntryId(primary.kind, primary.launchTarget, primary.args),
      displayName: nameSource.displayName,
      normalizedNames: [...extras],
      kind: primary.kind,
      launchTarget: primary.launchTarget,
      args: primary.args,
      workingDir: primary.workingDir,
      processName,
      source: [...new Set(members.map((m) => m.source))],
      launchCount: 0,
    };
    if (alt.length) entry.alt = alt.slice(0, 4);
    entries.push(entry);
  }
  entries.sort((a, b) => a.displayName.localeCompare(b.displayName));
  return entries;
}

// ---------------------------------------------------------------------------
// Persistence + service
// ---------------------------------------------------------------------------

export function resolveAppIndexPath(): string {
  if (process.env.DEVUSE_APP_INDEX_PATH) return process.env.DEVUSE_APP_INDEX_PATH;
  try {
    if (process.env.NODE_ENV === 'development') {
      const repoRoot = path.resolve(process.cwd(), '../..');
      if (fs.existsSync(path.join(repoRoot, 'pnpm-workspace.yaml'))) {
        return path.resolve(repoRoot, 'data/app-index.json');
      }
    }
  } catch {
    // fall through
  }
  try {
    const electron = require('electron') as { app?: { getPath(name: string): string } };
    if (electron.app) return path.join(electron.app.getPath('userData'), 'app-index.json');
  } catch {
    // not running inside electron
  }
  return path.resolve(process.cwd(), 'data/app-index.json');
}

function emptyIndex(): AppIndexFile {
  return {
    version: 1,
    schemaVersion: INDEX_SCHEMA_VERSION,
    buildHash: INDEX_BUILD_HASH,
    builtAt: 0,
    entries: [],
    userAliases: {},
    failures: [],
  };
}

export type SourceRunner = (name: string) => Promise<RawApp[]>;

export class AppIndexService {
  private data: AppIndexFile;
  private building: Promise<void> | null = null;

  constructor(
    private readonly filePath: string = resolveAppIndexPath(),
    private readonly runSource: SourceRunner = defaultSourceRunner,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.data = this.load();
  }

  public getFilePath(): string {
    return this.filePath;
  }

  private load(): AppIndexFile {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<AppIndexFile>;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.entries)) {
          const schemaMatch =
            parsed.schemaVersion === INDEX_SCHEMA_VERSION &&
            parsed.buildHash === INDEX_BUILD_HASH;
          const ageMs = parsed.builtAt ? this.now() - parsed.builtAt : -1;
          getAppLogger().info(
            `[AppIndex] loaded entries=${parsed.entries.length} ageMs=${ageMs} schemaMatch=${schemaMatch}`,
          );
          if (!schemaMatch) {
            return {
              version: 1,
              schemaVersion: INDEX_SCHEMA_VERSION,
              buildHash: INDEX_BUILD_HASH,
              builtAt: 0,
              entries: [],
              userAliases:
                parsed.userAliases && typeof parsed.userAliases === 'object' ? parsed.userAliases : {},
              failures: Array.isArray(parsed.failures) ? parsed.failures : [],
            };
          }
          const validEntries = parsed.entries.filter((e) => {
            if (!isEntryTargetValid(e)) {
              getAppLogger().info(`[AppIndex] pruned stale entry on load: ${e.displayName} (${e.launchTarget})`);
              return false;
            }
            return true;
          });
          return {
            version: 1,
            schemaVersion: INDEX_SCHEMA_VERSION,
            buildHash: INDEX_BUILD_HASH,
            builtAt: typeof parsed.builtAt === 'number' ? parsed.builtAt : 0,
            entries: validEntries,
            userAliases:
              parsed.userAliases && typeof parsed.userAliases === 'object' ? parsed.userAliases : {},
            failures: Array.isArray(parsed.failures) ? parsed.failures : [],
          };
        }
      }
    } catch (error) {
      getAppLogger().warn('[AppIndex] failed to load, starting empty:', error);
    }
    return emptyIndex();
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (error) {
      getAppLogger().error('[AppIndex] failed to save:', error);
    }
  }

  public isStale(): boolean {
    return (
      this.data.entries.length === 0 ||
      this.data.schemaVersion !== INDEX_SCHEMA_VERSION ||
      this.data.buildHash !== INDEX_BUILD_HASH ||
      this.now() - this.data.builtAt > INDEX_TTL_MS
    );
  }

  public getEntries(): AppEntry[] {
    return this.data.entries;
  }

  public getUserAliases(): Record<string, string> {
    return this.data.userAliases;
  }

  public getFailures(): FailureRecord[] {
    return this.data.failures;
  }

  /** Rebuild from all sources. Concurrent callers share one build. */
  public refresh(): Promise<void> {
    if (!this.building) {
      this.building = this.build().finally(() => {
        this.building = null;
      });
    }
    return this.building;
  }

  /** Kick a background build when empty/stale; await it only if nothing usable exists. */
  public async ensureReady(): Promise<void> {
    if (this.data.entries.length === 0) {
      await this.refresh();
    } else if (this.isStale()) {
      void this.refresh().catch(() => undefined);
    }
  }

  public startBackgroundBuild(): void {
    if (this.isStale()) void this.refresh().catch(() => undefined);
  }

  private async build(): Promise<void> {
    const started = this.now();
    const names = ['startapps', 'lnk', 'apppaths', 'uninstall', 'path', 'running'];
    const results = await Promise.all(
      names.map(async (name) => {
        try {
          return { name, apps: await this.runSource(name) };
        } catch (error) {
          getAppLogger().warn(`[AppIndex] source "${name}" failed:`, error);
          return { name, apps: [] as RawApp[] };
        }
      }),
    );
    const raws: RawApp[] = [...BUILTIN_APPS];
    const counts: Record<string, number> = {};
    for (const r of results) {
      counts[r.name] = r.apps.length;
      raws.push(...r.apps);
    }
    const merged = mergeRawApps(raws);
    const previous = new Map(this.data.entries.map((e) => [e.id, e]));
    for (const entry of merged) {
      const old = previous.get(entry.id);
      if (old) {
        entry.launchCount = old.launchCount;
        entry.lastLaunchedAt = old.lastLaunchedAt;
      }
    }
    if (merged.length > BUILTIN_APPS.length) {
      this.data.entries = merged;
      this.data.schemaVersion = INDEX_SCHEMA_VERSION;
      this.data.buildHash = INDEX_BUILD_HASH;
      this.data.builtAt = this.now();
      this.save();
    }
    getAppLogger().info(
      `[AppIndex] built ${merged.length} apps in ${this.now() - started}ms`,
      JSON.stringify(counts),
    );
  }

  public recordLaunch(id: string): void {
    const entry = this.data.entries.find((e) => e.id === id);
    if (!entry) return;
    entry.launchCount += 1;
    entry.lastLaunchedAt = this.now();
    this.save();
  }

  public removeStaleEntry(id: string, reason: string): boolean {
    const before = this.data.entries.length;
    const target = this.data.entries.find((e) => e.id === id);
    if (!target) return false;
    this.data.entries = this.data.entries.filter((e) => e.id !== id);
    this.recordFailure(target.displayName, 'not_found', `stale_removed: ${reason}`);
    getAppLogger().warn(`[AppIndex] removed stale entry ${target.displayName}: ${reason}`);
    if (this.data.entries.length !== before) this.save();
    return true;
  }

  public recordFailure(query: string, reason: FailureReason, detail?: string): void {
    this.data.failures.push({ at: this.now(), query, reason, detail });
    if (this.data.failures.length > MAX_FAILURES) {
      this.data.failures = this.data.failures.slice(-MAX_FAILURES);
    }
    this.save();
  }

  public setUserAlias(alias: string, targetDisplayName: string): void {
    const key = normalizeText(alias);
    if (!key || !targetDisplayName.trim()) return;
    this.data.userAliases[key] = targetDisplayName.trim();
    this.save();
  }
}

async function defaultSourceRunner(name: string): Promise<RawApp[]> {
  switch (name) {
    case 'startapps':
      return parseStartApps(parseJsonArray(await runPowerShell(PS_START_APPS)));
    case 'lnk':
      return parseLnk(parseJsonArray(await runPowerShell(PS_LNK)));
    case 'apppaths':
      return parseAppPaths(parseJsonArray(await runPowerShell(PS_APP_PATHS)), (p) => fs.existsSync(p));
    case 'uninstall':
      return parseUninstall(parseJsonArray(await runPowerShell(PS_UNINSTALL)));
    case 'path':
      return scanPathForCli();
    case 'running':
      return parseRunning(parseJsonArray(await runPowerShell(PS_RUNNING)));
    default:
      return [];
  }
}

let shared: AppIndexService | null = null;

export function getAppIndex(): AppIndexService {
  if (!shared) shared = new AppIndexService();
  return shared;
}

/** Test helper. */
export function resetAppIndexForTests(next: AppIndexService | null): void {
  shared = next;
}
