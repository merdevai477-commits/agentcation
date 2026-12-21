import fs from 'node:fs';
import path from 'node:path';
import { getPathsAdapter } from './adapters';

export interface LearnedGuideEntry {
  trigger: string;
  guidance: string;
  updatedAt: string;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Local-only store of user-taught recovery instructions under userData/devuse/learned-guides.json.
 * Never uploaded or synced; only the matching guidance snippet is passed as context when needed.
 */
export class LearnedGuidesService {
  private readonly filePath: string;
  private entries: LearnedGuideEntry[] = [];

  constructor(customPath?: string) {
    this.filePath = customPath ?? path.join(getPathsAdapter().getUserDataDir(), 'learned-guides.json');
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (Array.isArray(raw)) {
        this.entries = raw.filter(
          (e): e is LearnedGuideEntry =>
            Boolean(e) &&
            typeof e === 'object' &&
            typeof (e as LearnedGuideEntry).trigger === 'string' &&
            typeof (e as LearnedGuideEntry).guidance === 'string',
        );
      }
    } catch {
      this.entries = [];
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.entries.slice(-50), null, 2), 'utf8');
    } catch {
      // best-effort persistence
    }
  }

  remember(trigger: string, guidance: string): void {
    const cleanTrigger = trigger.trim().slice(0, 160);
    const cleanGuidance = guidance.trim().slice(0, 200);
    if (!cleanTrigger || !cleanGuidance) return;
    const key = cleanTrigger.toLowerCase();
    this.entries = this.entries.filter((e) => e.trigger.toLowerCase() !== key);
    this.entries.push({
      trigger: cleanTrigger,
      guidance: cleanGuidance,
      updatedAt: new Date().toISOString(),
    });
    this.save();
  }

  findMatch(commandText: string): LearnedGuideEntry | null {
    const qTokens = tokenize(commandText);
    if (qTokens.length === 0 || this.entries.length === 0) return null;
    const qSet = new Set(qTokens);

    let best: LearnedGuideEntry | null = null;
    let bestScore = 0;
    for (const entry of this.entries) {
      const eTokens = tokenize(entry.trigger);
      if (eTokens.length === 0) continue;
      let overlap = 0;
      for (const t of eTokens) {
        if (qSet.has(t)) overlap += 1;
      }
      const score = overlap / Math.max(eTokens.length, qTokens.length);
      if (score >= 0.5 && score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    return best;
  }
}
