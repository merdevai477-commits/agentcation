/**
 * Phase 4: Location & Behavior Memory (app-locations.json).
 *
 * Remembers verified app/URL/project locations, winning launch strategies,
 * average launch latency, preferred tools, and promoted compound playbooks.
 * Invalidates stale targets automatically when missing or after >2 consecutive failures.
 */
import fs from 'node:fs';
import path from 'node:path';

import { redactSettings } from './redact';
import type { AppIndexService } from './appIndex';
import { getAppLogger } from './appLogger';
import { normalizeQuery } from './appText';
import { DEFAULT_ALLOWED_DIRS, isPathAllowed } from './localTools';

export type LocationKind = 'uwp' | 'exe' | 'lnk' | 'protocol' | 'cli' | 'pwa' | 'url' | 'project';

export interface LocationRecord {
  key: string;
  displayName: string;
  kind: LocationKind;
  target: string;
  args?: string[];
  winningStrategy: string;
  processName?: string;
  windowTitleRegex?: string;
  avgLaunchMs: number;
  successCount: number;
  failCount: number;
  lastVerifiedAt: number;
  lastUsedAt: number;
}

export interface PlaybookRecord {
  key: string;
  rawExample: string;
  steps: string[];
  successCount: number;
  lastUsedAt: number;
}

export interface BehaviorPreferences {
  preferredTerminal?: string;
  preferredEditor?: string;
  preferredBrowser?: string;
  preferredAvd?: string;
  projects: Record<string, string>;
  playbooks: Record<string, PlaybookRecord>;
}

export interface AppLocationsFile {
  version: 1;
  updatedAt: number;
  locations: Record<string, LocationRecord>;
  preferences: BehaviorPreferences;
}

export function resolveLocationMemoryPath(): string {
  if (process.env.DEVUSE_APP_LOCATIONS_PATH) return process.env.DEVUSE_APP_LOCATIONS_PATH;
  try {
    if (process.env.NODE_ENV === 'development') {
      const repoRoot = path.resolve(process.cwd(), '../..');
      if (fs.existsSync(path.join(repoRoot, 'pnpm-workspace.yaml'))) {
        return path.resolve(repoRoot, 'data/app-locations.json');
      }
    }
  } catch {
    // fall through
  }
  try {
    const electron = require('electron') as { app?: { getPath(name: string): string } };
    if (electron.app) return path.join(electron.app.getPath('userData'), 'app-locations.json');
  } catch {
    // not inside electron
  }
  return path.resolve(process.cwd(), 'data/app-locations.json');
}

function emptyFile(): AppLocationsFile {
  return {
    version: 1,
    updatedAt: 0,
    locations: {},
    preferences: { projects: {}, playbooks: {} },
  };
}

export class LocationMemoryService {
  private data: AppLocationsFile;

  constructor(
    private readonly filePath: string = resolveLocationMemoryPath(),
    private readonly exists: (p: string) => boolean = (p) => fs.existsSync(p),
    private readonly allowedDirs: string[] = DEFAULT_ALLOWED_DIRS,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.data = this.load();
  }

  public getFilePath(): string {
    return this.filePath;
  }

  private load(): AppLocationsFile {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<AppLocationsFile>;
        if (parsed && parsed.version === 1 && parsed.locations && typeof parsed.locations === 'object') {
          return {
            version: 1,
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
            locations: parsed.locations,
            preferences: {
              preferredTerminal: parsed.preferences?.preferredTerminal,
              preferredEditor: parsed.preferences?.preferredEditor,
              preferredBrowser: parsed.preferences?.preferredBrowser,
              preferredAvd: parsed.preferences?.preferredAvd,
              projects: parsed.preferences?.projects ?? {},
              playbooks: parsed.preferences?.playbooks ?? {},
            },
          };
        }
      }
    } catch (err) {
      getAppLogger().warn('[LocationMemory] failed to load, starting empty:', err);
    }
    return emptyFile();
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      this.data.updatedAt = this.now();
      const safeData = redactSettings(this.data as unknown as Record<string, unknown>);
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(safeData, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      getAppLogger().error('[LocationMemory] failed to save:', err);
    }
  }

  public getAllLocations(): LocationRecord[] {
    return Object.values(this.data.locations);
  }

  public getPreferences(): BehaviorPreferences {
    return this.data.preferences;
  }

  /**
   * Look up a cached location and validate that its target still exists.
   * Returns null (and deletes the record) if the target is missing or invalid.
   */
  public getVerified(rawKey: string, index?: AppIndexService): LocationRecord | null {
    const key = normalizeQuery(rawKey);
    if (!key) return null;
    const rec = this.data.locations[key];
    if (!rec) return null;

    if (rec.failCount > 2) {
      delete this.data.locations[key];
      this.save();
      return null;
    }

    let valid = true;
    if (rec.kind === 'exe' || rec.kind === 'lnk' || rec.kind === 'cli') {
      if (path.win32.isAbsolute(rec.target) && !this.exists(rec.target)) {
        valid = false;
      }
    } else if (rec.kind === 'uwp' || rec.kind === 'pwa') {
      if (index && index.getEntries().length > 0) {
        valid = index.getEntries().some((e) => e.launchTarget === rec.target);
      }
    } else if (rec.kind === 'url') {
      valid = /^https:\/\/[^\s"<>|]+$/i.test(rec.target);
    } else if (rec.kind === 'project') {
      valid = isPathAllowed(rec.target, this.allowedDirs) && this.exists(rec.target);
    }

    if (!valid) {
      delete this.data.locations[key];
      this.save();
      return null;
    }
    return rec;
  }

  public recordSuccess(input: {
    key: string;
    displayName: string;
    kind: LocationKind;
    target: string;
    args?: string[];
    winningStrategy: string;
    processName?: string;
    windowTitleRegex?: string;
    launchMs: number;
  }): void {
    const key = normalizeQuery(input.key);
    if (!key || !input.target) return;
    if (input.kind === 'project' && !isPathAllowed(input.target, this.allowedDirs)) {
      return;
    }
    const existing = this.data.locations[key];
    const prevCount = existing?.successCount ?? 0;
    const prevAvg = existing?.avgLaunchMs ?? input.launchMs;
    const newCount = prevCount + 1;
    const avgLaunchMs = Math.round((prevAvg * prevCount + input.launchMs) / newCount);
    const ts = this.now();

    this.data.locations[key] = {
      key,
      displayName: input.displayName,
      kind: input.kind,
      target: input.target,
      args: input.args,
      winningStrategy: input.winningStrategy,
      processName: input.processName,
      windowTitleRegex: input.windowTitleRegex,
      avgLaunchMs,
      successCount: newCount,
      failCount: 0,
      lastVerifiedAt: ts,
      lastUsedAt: ts,
    };
    this.save();
  }

  public recordFailure(rawKey: string): boolean {
    const key = normalizeQuery(rawKey);
    if (!key) return false;
    const existing = this.data.locations[key];
    if (!existing) return false;
    existing.failCount += 1;
    existing.lastUsedAt = this.now();
    let purged = false;
    if (existing.failCount > 2) {
      delete this.data.locations[key];
      purged = true;
    }
    this.save();
    return purged;
  }

  public rememberProject(name: string, projectPath: string): void {
    if (!isPathAllowed(projectPath, this.allowedDirs)) return;
    const key = normalizeQuery(name);
    if (!key) return;
    this.data.preferences.projects[key] = path.resolve(projectPath);
    this.save();
  }

  public setPreference(
    field: 'preferredTerminal' | 'preferredEditor' | 'preferredBrowser' | 'preferredAvd',
    value: string,
  ): void {
    if (!value.trim()) return;
    this.data.preferences[field] = value.trim();
    this.save();
  }

  public recordCompoundSuccess(rawCommand: string, stepLabels: string[]): boolean {
    const key = normalizeQuery(rawCommand);
    if (!key || stepLabels.length < 2) return false;
    const existing = this.data.preferences.playbooks[key];
    const count = (existing?.successCount ?? 0) + 1;
    this.data.preferences.playbooks[key] = {
      key,
      rawExample: rawCommand,
      steps: stepLabels,
      successCount: count,
      lastUsedAt: this.now(),
    };
    this.save();
    return count >= 2;
  }

  public clear(): void {
    this.data = emptyFile();
    this.save();
  }
}

let sharedLoc: LocationMemoryService | null = null;

export function getLocationMemory(): LocationMemoryService {
  if (!sharedLoc) sharedLoc = new LocationMemoryService();
  return sharedLoc;
}

export function resetLocationMemoryForTests(next: LocationMemoryService | null): void {
  sharedLoc = next;
}
