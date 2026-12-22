/**
 * Devuse v0.2 — Procedural Memory (Local-Only Winning Recipes).
 *
 * When a multi-step Brain plan succeeds completely, saves the exact validated task
 * sequence locally in `<userData>/devuse/procedural-recipes.json`.
 * On matching future commands, replays the winning recipe with ZERO Brain planning calls,
 * and automatically demotes/invalidates a recipe if it ever fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import { getPathsAdapter, type GatewayPlanTask } from './adapters';

export interface ProceduralRecipe {
  trigger: string;
  tasks: GatewayPlanTask[];
  successCount: number;
  lastUsedAt: string;
}

function normalizeRecipeKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class ProceduralMemoryService {
  private readonly filePath: string;
  private recipes: ProceduralRecipe[] = [];

  constructor(customPath?: string) {
    this.filePath =
      customPath ?? path.join(getPathsAdapter().getUserDataDir(), 'procedural-recipes.json');
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (Array.isArray(raw)) {
        this.recipes = raw.filter(
          (r): r is ProceduralRecipe =>
            Boolean(r) &&
            typeof r === 'object' &&
            typeof (r as ProceduralRecipe).trigger === 'string' &&
            Array.isArray((r as ProceduralRecipe).tasks) &&
            (r as ProceduralRecipe).tasks.length > 0,
        );
      }
    } catch {
      this.recipes = [];
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.recipes.slice(-100), null, 2), 'utf8');
    } catch {
      // best-effort local persistence
    }
  }

  recordSuccess(trigger: string, tasks: GatewayPlanTask[]): void {
    const clean = trigger.trim().slice(0, 160);
    if (!clean || tasks.length === 0 || tasks.length > 8) return;
    // Never cache destructive or terminal_run recipes automatically
    if (tasks.some((t) => t.tool === 'terminal_run' || t.tool === 'run_project_script' || t.tool === 'drag_on_screen')) {
      return;
    }
    const key = normalizeRecipeKey(clean);
    const existing = this.recipes.find((r) => normalizeRecipeKey(r.trigger) === key);
    if (existing) {
      existing.tasks = tasks;
      existing.successCount += 1;
      existing.lastUsedAt = new Date().toISOString();
    } else {
      this.recipes.push({
        trigger: clean,
        tasks,
        successCount: 1,
        lastUsedAt: new Date().toISOString(),
      });
    }
    this.save();
  }

  findRecipe(commandText: string): ProceduralRecipe | null {
    const key = normalizeRecipeKey(commandText);
    if (!key) return null;
    const exact = this.recipes.find((r) => normalizeRecipeKey(r.trigger) === key);
    if (exact) return exact;

    const qTokens = key.split(' ').filter((t) => t.length >= 2);
    if (qTokens.length < 2) return null;
    const qSet = new Set(qTokens);

    let best: ProceduralRecipe | null = null;
    let bestScore = 0;
    for (const r of this.recipes) {
      const rTokens = normalizeRecipeKey(r.trigger)
        .split(' ')
        .filter((t) => t.length >= 2);
      if (rTokens.length === 0) continue;
      let overlap = 0;
      for (const t of rTokens) {
        if (qSet.has(t)) overlap += 1;
      }
      const score = overlap / Math.max(rTokens.length, qTokens.length);
      if (score >= 0.85 && score > bestScore) {
        bestScore = score;
        best = r;
      }
    }
    return best;
  }

  invalidate(trigger: string): void {
    const key = normalizeRecipeKey(trigger);
    const before = this.recipes.length;
    this.recipes = this.recipes.filter((r) => normalizeRecipeKey(r.trigger) !== key);
    if (this.recipes.length !== before) {
      this.save();
    }
  }
}
