/**
 * Copyright (c) 2025 Bytedance, Inc. and its affiliates.
 * SPDX-License-Identifier: Apache-2.0
 */
import fs from 'node:fs';
import path from 'node:path';
import { getPathsAdapter } from './adapters';
import { getAppLogger } from './appLogger';

export interface ScreenSize {
  width: number;
  height: number;
}

export interface RecordedStep {
  stepIndex: number;
  timestamp: number;
  actionType: string;
  actionInputs: Record<string, unknown>;
  thought?: string;
  reflection?: string;
  costMs?: number;
  screenSize?: ScreenSize;
  scaleFactor?: number;
}

export type TaskMemoryStatus = 'running' | 'succeeded' | 'failed' | 'stopped';

export interface TaskMemoryEntry {
  id: string;
  rawInstruction: string;
  normalizedInstruction: string;
  operator: string;
  model: string;
  screenSize: ScreenSize;
  status: TaskMemoryStatus;
  steps: RecordedStep[];
  createdAt: number;
  updatedAt: number;
  totalDurationMs: number;
  useCount: number;
  successCount: number;
}

export interface KnownTargetEntry {
  label: string;
  actionType: string;
  actionInputs: Record<string, unknown>;
  screenSize: ScreenSize;
  hitCount: number;
  lastUsedAt: number;
}

export interface KnownProjectLocation {
  name: string;
  path: string;
  recommendedCommand?: string;
  scripts?: Record<string, string>;
  updatedAt: number;
}

export interface KnownAvdLocation {
  avdName: string;
  emulatorExe?: string;
  updatedAt: number;
}

export interface KnownAppLocation {
  name: string;
  exePath: string;
  updatedAt: number;
}

export interface KnownLocations {
  projects: Record<string, KnownProjectLocation>;
  avds: Record<string, KnownAvdLocation>;
  apps: Record<string, KnownAppLocation>;
}

export interface ActionMemoryFile {
  version: 1;
  updatedAt: number;
  tasks: TaskMemoryEntry[];
  knownTargets: Record<string, KnownTargetEntry>;
  knownLocations: KnownLocations;
}

const MAX_TASKS = 200;
const MIN_RELEVANT_SCORE = 0.25;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'then',
  'and',
  'please',
  'help',
  'can',
  'you',
  'your',
  'want',
  'need',
  'until',
  'when',
  'wait',
  'using',
  'only',
  'its',
  'are',
  'not',
  'في',
  'من',
  'على',
  'الى',
  'إلى',
  'ثم',
  'او',
  'أو',
  'ان',
  'أن',
  'هذا',
  'هذه',
  'مع',
  'عن',
]);

const NON_ACTION_TYPES = new Set(['call_user', 'error_env', 'max_loop']);

export function normalizeInstruction(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?,;:،؟]+$/g, '')
    .trim();
}

function tokenize(text: string): Set<string> {
  const normalized = normalizeInstruction(text);
  const rawTokens = normalized.split(/[^\p{L}\p{N}_./-]+/u);
  const result = new Set<string>();
  for (const token of rawTokens) {
    if (token.length >= 2 && !STOP_WORDS.has(token)) {
      result.add(token);
    }
  }
  return result;
}

function computeSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function screenSizesMatch(a: ScreenSize, b: ScreenSize): boolean {
  return a.width === b.width && a.height === b.height;
}

function createEmptyLocations(): KnownLocations {
  return {
    projects: {},
    avds: {},
    apps: {},
  };
}

function createEmptyMemory(): ActionMemoryFile {
  return {
    version: 1,
    updatedAt: Date.now(),
    tasks: [],
    knownTargets: {},
    knownLocations: createEmptyLocations(),
  };
}

function resolveDefaultMemoryPath(): string {
  try {
    if (process.env.NODE_ENV === 'development') {
      const candidate = path.resolve(
        process.cwd(),
        '../../data/action-memory.json',
      );
      const repoRoot = path.resolve(process.cwd(), '../..');
      if (fs.existsSync(path.join(repoRoot, 'pnpm-workspace.yaml'))) {
        return candidate;
      }
    }
  } catch {
    // Fallback to userData path below.
  }

  try {
    return path.join(getPathsAdapter().getUserDataDir(), 'action-memory.json');
  } catch {
    return path.resolve(process.cwd(), 'data/action-memory.json');
  }
}

function sanitizeActionInputs(
  inputs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!inputs || typeof inputs !== 'object') {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (/api.?key|token|secret|password/i.test(key)) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

function extractLandmarkKey(thought: string): string | null {
  const lower = thought.toLowerCase();
  const suffix = lower.includes('taskbar') ? '_taskbar' : '';
  if (lower.includes('start menu') || lower.includes('start button')) {
    return `windows_start_button${suffix}`;
  }
  if (lower.includes('search box') || lower.includes('search bar')) {
    return 'windows_search_box';
  }
  if (lower.includes('vs code') || lower.includes('vscode')) {
    return `vscode_icon${suffix}`;
  }
  if (
    lower.includes('cursor') &&
    (lower.includes('open') || lower.includes('app') || lower.includes('icon'))
  ) {
    return `cursor_app${suffix}`;
  }
  if (lower.includes('notepad')) {
    return `notepad${suffix}`;
  }
  if (lower.includes('close button')) {
    return 'close_button';
  }
  return null;
}

function extractTargetLabel(step: RecordedStep): string | null {
  if (step.actionType === 'hotkey' && typeof step.actionInputs?.key === 'string') {
    return `hotkey:${step.actionInputs.key.trim().toLowerCase()}`;
  }
  if (
    step.actionType === 'type' &&
    typeof step.actionInputs?.content === 'string' &&
    step.actionInputs.content.length <= 64
  ) {
    return `type:${step.actionInputs.content.trim().toLowerCase()}`;
  }
  if (step.actionInputs?.start_box && step.thought) {
    const landmark = extractLandmarkKey(step.thought);
    if (landmark) {
      return `${step.actionType}:${landmark}`;
    }
    const cleanThought = step.thought
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (cleanThought.length >= 6) {
      return `${step.actionType}:${cleanThought.toLowerCase()}`;
    }
  }
  return null;
}

export class ActionMemoryService {
  private readonly filePath: string;
  private memory: ActionMemoryFile;

  constructor(filePath?: string) {
    this.filePath = filePath || resolveDefaultMemoryPath();
    this.memory = this.loadFromDisk();
  }

  public getFilePath(): string {
    return this.filePath;
  }

  private loadFromDisk(): ActionMemoryFile {
    try {
      if (!fs.existsSync(this.filePath)) {
        return createEmptyMemory();
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ActionMemoryFile>;
      if (
        parsed &&
        parsed.version === 1 &&
        Array.isArray(parsed.tasks) &&
        parsed.knownTargets &&
        typeof parsed.knownTargets === 'object'
      ) {
        const rawLoc = parsed.knownLocations;
        const knownLocations: KnownLocations = {
          projects:
            rawLoc?.projects && typeof rawLoc.projects === 'object'
              ? rawLoc.projects
              : {},
          avds:
            rawLoc?.avds && typeof rawLoc.avds === 'object' ? rawLoc.avds : {},
          apps:
            rawLoc?.apps && typeof rawLoc.apps === 'object' ? rawLoc.apps : {},
        };
        return {
          version: 1,
          updatedAt: parsed.updatedAt ?? Date.now(),
          tasks: parsed.tasks,
          knownTargets: parsed.knownTargets,
          knownLocations,
        };
      }
    } catch (error) {
      getAppLogger().warn('[ActionMemory] Failed to load memory file, resetting:', error);
    }
    return createEmptyMemory();
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      this.memory.updatedAt = Date.now();
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.memory, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (error) {
      getAppLogger().error('[ActionMemory] Failed to save memory file:', error);
    }
  }

  private pruneTasks(): void {
    if (this.memory.tasks.length <= MAX_TASKS) return;
    this.memory.tasks.sort((a, b) => {
      if (a.status === 'succeeded' && b.status !== 'succeeded') return -1;
      if (b.status === 'succeeded' && a.status !== 'succeeded') return 1;
      return b.updatedAt - a.updatedAt;
    });
    this.memory.tasks = this.memory.tasks.slice(0, MAX_TASKS);
  }

  public startTask(params: {
    rawInstruction: string;
    operator: string;
    model: string;
    screenSize: ScreenSize;
  }): string {
    const now = Date.now();
    const id = `task_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const entry: TaskMemoryEntry = {
      id,
      rawInstruction: params.rawInstruction,
      normalizedInstruction: normalizeInstruction(params.rawInstruction),
      operator: params.operator,
      model: params.model,
      screenSize: { ...params.screenSize },
      status: 'running',
      steps: [],
      createdAt: now,
      updatedAt: now,
      totalDurationMs: 0,
      useCount: 1,
      successCount: 0,
    };
    this.memory.tasks.push(entry);
    this.pruneTasks();
    this.saveToDisk();
    return id;
  }

  public recordStep(taskId: string, step: RecordedStep): void {
    const task = this.memory.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const cleanStep: RecordedStep = {
      stepIndex: step.stepIndex,
      timestamp: step.timestamp,
      actionType: step.actionType,
      actionInputs: sanitizeActionInputs(step.actionInputs),
      thought: step.thought,
      reflection: step.reflection,
      costMs: step.costMs,
      screenSize: step.screenSize ? { ...step.screenSize } : undefined,
      scaleFactor: step.scaleFactor,
    };

    task.steps.push(cleanStep);
    task.updatedAt = Date.now();

    const label = extractTargetLabel(cleanStep);
    const effectiveScreenSize = cleanStep.screenSize ?? task.screenSize;
    if (label && !NON_ACTION_TYPES.has(cleanStep.actionType)) {
      const targetKey = `${effectiveScreenSize.width}x${effectiveScreenSize.height}::${label}`;
      const existing = this.memory.knownTargets[targetKey];
      if (existing) {
        existing.hitCount += 1;
        existing.lastUsedAt = Date.now();
        existing.actionInputs = cleanStep.actionInputs;
      } else {
        this.memory.knownTargets[targetKey] = {
          label,
          actionType: cleanStep.actionType,
          actionInputs: cleanStep.actionInputs,
          screenSize: { ...effectiveScreenSize },
          hitCount: 1,
          lastUsedAt: Date.now(),
        };
      }
    }

    this.saveToDisk();
  }

  public finishTask(
    taskId: string,
    status: Exclude<TaskMemoryStatus, 'running'>,
    totalDurationMs: number,
  ): void {
    const task = this.memory.tasks.find((t) => t.id === taskId);
    if (!task) return;

    task.status = status;
    task.totalDurationMs = Math.max(0, Math.round(totalDurationMs));
    task.updatedAt = Date.now();
    if (status === 'succeeded') {
      task.successCount += 1;
      // Remove older failed/stopped duplicates for the same task+operator+resolution
      this.memory.tasks = this.memory.tasks.filter(
        (t) =>
          t.id === task.id ||
          t.status === 'succeeded' ||
          t.normalizedInstruction !== task.normalizedInstruction ||
          t.operator !== task.operator ||
          !screenSizesMatch(t.screenSize, task.screenSize),
      );
    }

    this.pruneTasks();
    this.saveToDisk();
  }

  public findExactPlaybook(
    instruction: string,
    operator: string,
    screenSize: ScreenSize,
  ): TaskMemoryEntry | null {
    const normalized = normalizeInstruction(instruction);
    const candidates = this.memory.tasks.filter(
      (t) =>
        t.status === 'succeeded' &&
        t.normalizedInstruction === normalized &&
        t.operator === operator &&
        screenSizesMatch(t.screenSize, screenSize) &&
        t.steps.some(
          (s) => s.actionType !== 'finished' && !NON_ACTION_TYPES.has(s.actionType),
        ),
    );
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      if (b.successCount !== a.successCount) return b.successCount - a.successCount;
      return b.updatedAt - a.updatedAt;
    });
    return candidates[0];
  }

  public recordPlaybookReplayHit(taskId: string): void {
    const task = this.memory.tasks.find((t) => t.id === taskId);
    if (!task) return;
    task.useCount += 1;
    task.successCount += 1;
    task.updatedAt = Date.now();
    this.saveToDisk();
  }

  public findRelevantMemories(
    instruction: string,
    operator: string,
    screenSize: ScreenSize,
    limit = 3,
  ): TaskMemoryEntry[] {
    const queryTokens = tokenize(instruction);
    const scored: Array<{ task: TaskMemoryEntry; score: number }> = [];

    for (const task of this.memory.tasks) {
      if (task.status !== 'succeeded') continue;
      if (task.operator !== operator) continue;
      if (!screenSizesMatch(task.screenSize, screenSize)) continue;
      if (task.steps.length === 0) continue;

      const score = computeSimilarity(
        queryTokens,
        tokenize(task.normalizedInstruction),
      );
      if (score >= MIN_RELEVANT_SCORE) {
        scored.push({ task, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.task.updatedAt - a.task.updatedAt;
    });
    return scored.slice(0, limit).map((item) => item.task);
  }

  public rememberProject(
    entry: Omit<KnownProjectLocation, 'updatedAt'>,
  ): void {
    const key = normalizeInstruction(entry.name || entry.path);
    if (!key || !entry.path) return;
    const existing = this.memory.knownLocations.projects[key];
    this.memory.knownLocations.projects[key] = {
      name: entry.name || existing?.name || path.basename(entry.path),
      path: path.resolve(entry.path),
      recommendedCommand:
        entry.recommendedCommand ?? existing?.recommendedCommand,
      scripts: entry.scripts ?? existing?.scripts,
      updatedAt: Date.now(),
    };
    this.saveToDisk();
  }

  public rememberAvd(entry: Omit<KnownAvdLocation, 'updatedAt'>): void {
    const key = normalizeInstruction(entry.avdName);
    if (!key) return;
    const existing = this.memory.knownLocations.avds[key];
    this.memory.knownLocations.avds[key] = {
      avdName: entry.avdName,
      emulatorExe: entry.emulatorExe ?? existing?.emulatorExe,
      updatedAt: Date.now(),
    };
    this.saveToDisk();
  }

  public rememberApp(entry: Omit<KnownAppLocation, 'updatedAt'>): void {
    const key = normalizeInstruction(entry.name);
    if (!key || !entry.exePath) return;
    this.memory.knownLocations.apps[key] = {
      name: entry.name,
      exePath: entry.exePath,
      updatedAt: Date.now(),
    };
    this.saveToDisk();
  }

  public buildBrainLocationContext(): string {
    const projects = Object.values(this.memory.knownLocations.projects);
    const avds = Object.values(this.memory.knownLocations.avds);
    const apps = Object.values(this.memory.knownLocations.apps);
    if (projects.length === 0 && avds.length === 0 && apps.length === 0) {
      return '';
    }

    const lines: string[] = ['Remembered locations on this PC (reuse directly when matching):'];
    if (projects.length > 0) {
      lines.push('- Projects:');
      for (const proj of projects.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 15)) {
        const cmdPart = proj.recommendedCommand
          ? ` | start: ${proj.recommendedCommand}`
          : '';
        lines.push(`  - ${proj.name}: ${proj.path}${cmdPart}`);
      }
    }
    if (avds.length > 0) {
      lines.push(
        `- Android AVDs: ${avds
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, 10)
          .map((a) => a.avdName)
          .join(', ')}`,
      );
    }
    if (apps.length > 0) {
      lines.push('- Apps:');
      for (const appEntry of apps.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10)) {
        lines.push(`  - ${appEntry.name}: ${appEntry.exePath}`);
      }
    }
    return lines.join('\n');
  }

  public buildMemoryPromptSection(
    instruction: string,
    operator: string,
    screenSize: ScreenSize,
  ): string {
    const matches = this.findRelevantMemories(
      instruction,
      operator,
      screenSize,
      3,
    );

    const queryTokens = tokenize(instruction);
    const relevantTargets = Object.values(this.memory.knownTargets)
      .filter((t) => {
        if (!t.actionType || NON_ACTION_TYPES.has(t.actionType)) return false;
        if (t.actionType === 'type') return false;
        if (!screenSizesMatch(t.screenSize, screenSize)) return false;
        return Boolean(t.actionInputs?.start_box || t.actionInputs?.start_coords);
      })
      .map((target) => {
        const labelTokens = tokenize(target.label.replace(/[_:]/g, ' '));
        let overlap = 0;
        for (const token of queryTokens) {
          if (labelTokens.has(token)) overlap += 1;
        }
        return {
          target,
          score: overlap * 10 + target.hitCount,
        };
      })
      .sort((a, b) => b.score - a.score || b.target.lastUsedAt - a.target.lastUsedAt)
      .slice(0, 6)
      .map((entry) => entry.target);

    if (matches.length === 0 && relevantTargets.length === 0) {
      return '';
    }

    const lines: string[] = [
      '',
      '## Local Action Memory (Previously Verified Steps on This PC)',
      'Reuse these verified actions/coordinates when they match the current screen:',
    ];

    for (const match of matches) {
      lines.push(
        `- Task: "${match.rawInstruction}" (succeeded ${match.successCount}x, ${match.steps.length} steps)`,
      );
      const compactSteps = match.steps
        .filter((s) => !NON_ACTION_TYPES.has(s.actionType))
        .slice(0, 8)
        .map(
          (s, idx) =>
            `  ${idx + 1}. ${s.actionType}(${JSON.stringify(s.actionInputs)})`,
        );
      lines.push(...compactSteps);
    }

    if (relevantTargets.length > 0) {
      lines.push(
        `### Known Screen Locations on This PC (${screenSize.width}x${screenSize.height}):`,
      );
      for (const target of relevantTargets) {
        const coord =
          target.actionInputs?.start_coords ?? target.actionInputs?.start_box;
        lines.push(
          `- ${target.label}: ${target.actionType}(${JSON.stringify(coord)}) [seen ${target.hitCount}x]`,
        );
      }
    }

    return lines.join('\n');
  }
}

let sharedInstance: ActionMemoryService | null = null;

export function getActionMemory(): ActionMemoryService {
  if (!sharedInstance) {
    sharedInstance = new ActionMemoryService();
  }
  return sharedInstance;
}
