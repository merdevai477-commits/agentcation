/**
 * Phase 3: Search Cascade helpers for unindexed apps.
 * - Level 4: PowerShell query (Get-StartApps + Start Menu/Programs .lnk/.exe)
 * - Level 5: Bounded file search in common install roots (depth <= 3, timeout 4s, skips System32)
 * - Level 6: Microsoft Store prompt (never auto-installs)
 */
import fs from 'node:fs';
import path from 'node:path';

import { runPowerShell, type AppEntry } from './appIndex';
import { buildNameVariants, normalizeQuery, normalizeText, phoneticKey } from './appText';

const PS_SEARCH_SCRIPT = [
  '$q=$env:DEVUSE_SEARCH_Q;',
  '$apps=Get-StartApps | Where-Object { $_.Name -like "*$q*" } | Select-Object -First 5 | ForEach-Object { [pscustomobject]@{ Name=$_.Name; Target=$_.AppID; Kind="uwp" } };',
  '$roots=@("$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs","$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs","$env:LOCALAPPDATA\\Programs");',
  '$sh=New-Object -ComObject WScript.Shell;',
  '$lnks=foreach($r in $roots){ if(Test-Path -LiteralPath $r){ Get-ChildItem -LiteralPath $r -Filter "*.lnk" -Recurse -File | Where-Object { $_.BaseName -like "*$q*" } | Select-Object -First 5 | ForEach-Object { $l=$sh.CreateShortcut($_.FullName); [pscustomobject]@{ Name=$_.BaseName; Target=$l.TargetPath; Kind="exe" } } } };',
  '@($apps)+@($lnks) | Where-Object { $_.Target } | ConvertTo-Json -Compress',
].join('');

/** Level 4: Query Windows StartApps & Start Menu via PowerShell (no keyboard). */
export async function queryWindowsAppsPowerShell(query: string): Promise<AppEntry | null> {
  const clean = normalizeQuery(query).replace(/[^a-z0-9\s]/gi, '').trim();
  if (!clean || clean.length < 2) return null;
  try {
    const out = await runPowerShell(PS_SEARCH_SCRIPT, {
      timeoutMs: 4000,
      env: { DEVUSE_SEARCH_Q: clean },
    });
    const trimmed = (out || '').trim().replace(/^\uFEFF/, '');
    if (!trimmed) return null;
    const parsed: unknown = JSON.parse(trimmed);
    const list = (Array.isArray(parsed) ? parsed : [parsed]) as Array<{
      Name?: string;
      Target?: string;
      Kind?: string;
    }>;
    const first = list.find((r) => r && typeof r.Name === 'string' && typeof r.Target === 'string');
    if (!first?.Name || !first?.Target) return null;
    const kind = first.Kind === 'exe' && /\.exe$/i.test(first.Target) ? 'exe' : 'uwp';
    return {
      id: `ps_${clean.replace(/\s+/g, '_')}`,
      displayName: first.Name,
      normalizedNames: buildNameVariants(first.Name),
      kind,
      launchTarget: first.Target,
      processName: kind === 'exe' ? path.win32.basename(first.Target, '.exe') : undefined,
      source: ['winsearch_ps'],
      launchCount: 0,
    };
  } catch {
    return null;
  }
}

export function getCommonInstallRoots(): string[] {
  const roots: string[] = [];
  if (process.env.ProgramFiles) roots.push(process.env.ProgramFiles);
  if (process.env['ProgramFiles(x86)']) roots.push(process.env['ProgramFiles(x86)']);
  if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'Programs'));
  return roots.filter((r) => fs.existsSync(r));
}

const SKIP_SCAN = /windows|system32|syswow64|winsxs|node_modules|uninstall|setup|crash/i;

/** Level 5: Bounded directory scan (common install dirs only, depth <= 3, timeout <= 4s). */
export function boundedFileSearch(
  query: string,
  roots: string[] = getCommonInstallRoots(),
  timeoutMs = 4000,
): AppEntry | null {
  const q = normalizeQuery(query);
  if (!q || q.length < 3) return null;
  const qPh = phoneticKey(q);
  const deadline = Date.now() + timeoutMs;

  const scan = (dir: string, depth: number): AppEntry | null => {
    if (depth > 3 || Date.now() > deadline) return null;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const ent of entries) {
      if (Date.now() > deadline) return null;
      if (SKIP_SCAN.test(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isFile() && /\.exe$/i.test(ent.name)) {
        const base = normalizeText(ent.name.replace(/\.exe$/i, ''));
        if (base === q || base.includes(q) || (qPh.length >= 4 && phoneticKey(base) === qPh)) {
          return {
            id: `fs_${base.replace(/\s+/g, '_')}`,
            displayName: ent.name.replace(/\.exe$/i, ''),
            normalizedNames: buildNameVariants(ent.name.replace(/\.exe$/i, '')),
            kind: 'exe',
            launchTarget: full,
            processName: ent.name.replace(/\.exe$/i, ''),
            source: ['files'],
            launchCount: 0,
          };
        }
      } else if (ent.isDirectory()) {
        const hit = scan(full, depth + 1);
        if (hit) return hit;
      }
    }
    return null;
  };

  for (const root of roots) {
    if (SKIP_SCAN.test(root)) continue;
    const hit = scan(root, 0);
    if (hit) return hit;
  }
  return null;
}

/** Level 6: Friendly Store offer (never auto-installs). */
export function buildStoreOffer(appName: string): string {
  return `التطبيق "${appName}" مش منصّب على الجهاز، تحب أفتح صفحة التحميل في Microsoft Store؟`;
}
