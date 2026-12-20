/**
 * App Resolver: user utterance (Arabic / Egyptian / Arabizi / English, typos allowed)
 * -> AppEntry from the App Index or WebTarget from web-services.json.
 *
 * 3-score matching: lexical (exact/prefix/token/JW) + phoneticKey + alias exact.
 * Thresholds:
 *   - >= 0.85: execute immediately
 *   - 0.60..0.85: execute if top - second >= 0.15, else ask 1 short question
 *   - < 0.60: hand off to Brain with top candidates
 */
import aliasesRaw from './aliases.ar.json';
import webServicesRaw from './web-services.json';
import type { AppEntry } from './appIndex';
import {
  OPEN_VERBS,
  OPEN_VERB_PHRASES,
  convertArabiziDigits,
  jaroWinkler,
  normalizeArabiziToken,
  normalizeQuery,
  normalizeText,
  phoneticKey,
  stripDefiniteArticle,
  tokenize,
} from './appText';

export { normalizeQuery, normalizeText } from './appText';

export type MatchTier = 'user_alias' | 'exact' | 'alias' | 'prefix' | 'token' | 'phonetic' | 'fuzzy';

export interface Candidate {
  entry: AppEntry;
  score: number;
  lexicalScore: number;
  phoneticScore: number;
  aliasScore: number;
  via: MatchTier;
}

export interface WebTarget {
  name: string;
  url: string;
}

export interface ResolveResult {
  entry: AppEntry | null;
  confidence: number;
  candidates: Candidate[];
  ambiguous: boolean;
  query: string;
  webTarget?: WebTarget;
  reason?: 'not_found' | 'ambiguous';
}

export interface ResolveContext {
  entries: AppEntry[];
  userAliases?: Record<string, string>;
  /** Lowercased process names that are running right now. */
  running?: ReadonlySet<string>;
}

export const HIGH_CONFIDENCE = 0.85;
export const ACCEPT_THRESHOLD = 0.60;
export const CLEAR_GAP = 0.15;
const MIN_CANDIDATE_SCORE = 0.45;

type AliasMap = Map<string, string[]>;

function buildAliasMap(raw: Record<string, unknown>): AliasMap {
  const map: AliasMap = new Map();
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('_') || !Array.isArray(value)) continue;
    const targets = value.filter((v): v is string => typeof v === 'string');
    const nk = normalizeQuery(key);
    if (!nk) continue;
    const existing = map.get(nk) ?? [];
    map.set(nk, [...existing, ...targets]);
  }
  return map;
}

export const BUILTIN_ALIASES: AliasMap = buildAliasMap(aliasesRaw as Record<string, unknown>);

const WEB_SERVICES: Map<string, WebTarget> = (() => {
  const m = new Map<string, WebTarget>();
  for (const [name, url] of Object.entries(webServicesRaw as Record<string, string>)) {
    if (typeof url === 'string' && url.startsWith('https://')) {
      m.set(normalizeText(name), { name, url });
    }
  }
  return m;
})();

function nameMatchesTarget(entry: AppEntry, targetNorm: string): boolean {
  return (
    normalizeText(entry.displayName) === targetNorm ||
    entry.normalizedNames.includes(targetNorm)
  );
}

function scoreLexical(q: string, qTokens: string[], name: string): { score: number; via: MatchTier } {
  if (name === q) return { score: 1, via: 'exact' };

  let best: { score: number; via: MatchTier } = { score: 0, via: 'fuzzy' };
  const consider = (score: number, via: MatchTier) => {
    if (score > best.score) best = { score, via };
  };

  if (q.length >= 3 && name.startsWith(q)) {
    consider(0.80 + 0.12 * (q.length / name.length), 'prefix');
  }

  const nTokens = tokenize(name);
  if (qTokens.length > 0 && qTokens.every((t) => nTokens.includes(t))) {
    consider(0.82 + 0.08 * (qTokens.length / nTokens.length), 'token');
  } else if (qTokens.length > 1) {
    const shared = qTokens.filter((t) => nTokens.includes(t)).length;
    const jac = shared / (qTokens.length + nTokens.length - shared);
    if (jac >= 0.5) consider(0.58 + 0.3 * jac, 'token');
  }

  if (q.length >= 3) {
    const lenRatio = Math.min(q.length, name.length) / Math.max(q.length, name.length);
    const lenPenalty = 0.35 * (1 - lenRatio);
    const jw = jaroWinkler(q, name);
    if (jw >= 0.88) {
      consider(Math.max(0, Math.min(0.88, 0.55 + (jw - 0.85) * 2.2) - lenPenalty), 'fuzzy');
    }
    const qNormFr = normalizeArabiziToken(q.replace(/\s+/g, ''));
    const nNormFr = name.replace(/\s+/g, '');
    const jwFr = jaroWinkler(qNormFr, nNormFr);
    if (jwFr >= 0.90) {
      consider(Math.max(0, Math.min(0.86, 0.54 + (jwFr - 0.85) * 2.1) - lenPenalty), 'fuzzy');
    }
  }
  return best;
}

function scorePhonetic(qPh: string, name: string): number {
  if (qPh.length < 3) return 0;
  const nPh = phoneticKey(name);
  if (nPh.length < 3) return 0;
  if (qPh === nPh) {
    return qPh.length >= 4 ? 0.90 : 0.84;
  }
  const lenRatio = Math.min(qPh.length, nPh.length) / Math.max(qPh.length, nPh.length);
  const pjw = jaroWinkler(qPh, nPh);
  if (pjw >= 0.90 && Math.min(qPh.length, nPh.length) >= 4) {
    return Math.max(0, Math.min(0.84, 0.52 + (pjw - 0.85) * 2.1) - 0.3 * (1 - lenRatio));
  }
  return 0;
}

export function resolveWebTarget(utterance: string, userAliases?: Record<string, string>): WebTarget | undefined {
  const q = normalizeQuery(utterance);
  if (!q) return undefined;
  const userTarget = userAliases?.[normalizeText(q)] ?? userAliases?.[q];
  if (userTarget) {
    const wt = WEB_SERVICES.get(normalizeText(userTarget));
    if (wt) return wt;
  }
  const direct = WEB_SERVICES.get(q);
  if (direct) return direct;

  const aliasTargets = BUILTIN_ALIASES.get(q) ?? [];
  for (const t of aliasTargets) {
    const wt = WEB_SERVICES.get(normalizeText(t));
    if (wt) return wt;
  }
  // Phonetic match against known web services
  const qPh = phoneticKey(q);
  if (qPh.length >= 3) {
    for (const wt of WEB_SERVICES.values()) {
      if (phoneticKey(wt.name) === qPh) return wt;
    }
  }
  return undefined;
}

export function resolveApp(utterance: string, ctx: ResolveContext): ResolveResult {
  const q = normalizeQuery(utterance);
  const empty: ResolveResult = {
    entry: null,
    confidence: 0,
    candidates: [],
    ambiguous: false,
    query: q,
    reason: 'not_found',
  };
  if (!q) return empty;

  const qTokens = tokenize(q);
  const qPh = phoneticKey(q);

  const userTarget = ctx.userAliases?.[normalizeText(q)] ?? ctx.userAliases?.[q];
  const userTargetNorm = userTarget ? normalizeText(userTarget) : null;
  const aliasTargets = (BUILTIN_ALIASES.get(q) ?? []).map((t) => normalizeText(t));
  // Also check alias dictionary on phonetic key fallback for slight Arabizi typos
  const noSpaceQ = q.replace(/\s+/g, '');
  const altAliasTargets = aliasTargets.length === 0 ? (BUILTIN_ALIASES.get(noSpaceQ) ?? []).map((t) => normalizeText(t)) : [];
  const allAliasTargets = [...aliasTargets, ...altAliasTargets];

  const scored: Candidate[] = [];
  for (const entry of ctx.entries) {
    let lexicalScore = 0;
    let lexicalVia: MatchTier = 'fuzzy';
    let phoneticScore = 0;
    let aliasScore = 0;
    let aliasVia: MatchTier = 'alias';

    if (userTargetNorm && nameMatchesTarget(entry, userTargetNorm)) {
      aliasScore = 1.0;
      aliasVia = 'user_alias';
    }
    for (let i = 0; i < allAliasTargets.length; i += 1) {
      if (nameMatchesTarget(entry, allAliasTargets[i])) {
        const s = 0.98 - i * 0.005;
        if (s > aliasScore) {
          aliasScore = s;
          aliasVia = 'alias';
        }
      }
    }

    const names = new Set<string>([normalizeText(entry.displayName), ...entry.normalizedNames]);
    for (const name of names) {
      if (!name) continue;
      const lex = scoreLexical(q, qTokens, name);
      if (lex.score > lexicalScore) {
        lexicalScore = lex.score;
        lexicalVia = lex.via;
      }
      const ph = scorePhonetic(qPh, name);
      if (ph > phoneticScore) phoneticScore = ph;
    }

    let base = Math.max(aliasScore, lexicalScore, phoneticScore);
    if (base < MIN_CANDIDATE_SCORE) continue;

    let via: MatchTier = lexicalVia;
    if (aliasScore >= lexicalScore && aliasScore >= phoneticScore) via = aliasVia;
    else if (phoneticScore > lexicalScore) via = 'phonetic';

    if (entry.kind === 'cli') base *= 0.96;
    const boost =
      Math.min(0.04, entry.launchCount * 0.01) +
      (entry.processName && ctx.running?.has(entry.processName.toLowerCase()) ? 0.03 : 0);
    const total = via === 'user_alias' ? 1.0 : Math.min(1, base + boost);

    scored.push({
      entry,
      score: total,
      lexicalScore,
      phoneticScore,
      aliasScore,
      via,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.via === 'user_alias' && b.via !== 'user_alias') return -1;
    if (b.via === 'user_alias' && a.via !== 'user_alias') return 1;
    return 0;
  });
  const topCandidates = scored.slice(0, 4);

  if (scored.length === 0 || scored[0].score < ACCEPT_THRESHOLD) {
    const webTarget = resolveWebTarget(utterance, ctx.userAliases);
    return {
      entry: null,
      confidence: scored[0]?.score ?? 0,
      candidates: topCandidates,
      ambiguous: false,
      query: q,
      webTarget,
      reason: 'not_found',
    };
  }

  const top = scored[0];
  // Phonetic-only match (no strong lexical >= 0.60 and no alias) must ask instead of guessing
  if (
    top.via === 'phonetic' &&
    top.lexicalScore < 0.60 &&
    top.aliasScore === 0
  ) {
    return {
      entry: null,
      confidence: top.score,
      candidates: topCandidates,
      ambiguous: true,
      query: q,
      reason: 'ambiguous',
    };
  }

  // If a partial CLI match (< 0.85) competes with a known web service (e.g. "جيت هب" vs "git"), prefer the web service.
  if (top.entry.kind === 'cli' && top.score < HIGH_CONFIDENCE) {
    const webTarget = resolveWebTarget(utterance, ctx.userAliases);
    if (webTarget) {
      return {
        entry: null,
        confidence: top.score,
        candidates: topCandidates,
        ambiguous: false,
        query: q,
        webTarget,
        reason: 'not_found',
      };
    }
  }
  // CLI shims (e.g. code.cmd) never compete with a GUI app that already matched.
  const rivals = scored
    .slice(1)
    .filter((c) => c.score >= ACCEPT_THRESHOLD && (top.entry.kind === 'cli' || c.entry.kind !== 'cli'));
  const second = rivals[0];

  if (
    top.score < HIGH_CONFIDENCE &&
    second &&
    top.score - second.score < CLEAR_GAP &&
    top.via !== 'user_alias'
  ) {
    // Auto-prefer Windows PowerShell over Windows PowerShell ISE
    const psWinner = [top, ...rivals].find(
      (c) => normalizeText(c.entry.displayName) === 'windows powershell',
    );
    const hasIse = [top, ...rivals].some((c) => /ise/i.test(c.entry.displayName));
    if (psWinner && hasIse) {
      return {
        entry: psWinner.entry,
        confidence: psWinner.score,
        candidates: topCandidates,
        ambiguous: false,
        query: q,
      };
    }
    return {
      entry: null,
      confidence: top.score,
      candidates: [top, ...rivals.filter((c) => top.score - c.score < CLEAR_GAP)].slice(0, 4),
      ambiguous: true,
      query: q,
      reason: 'ambiguous',
    };
  }

  // Even above 0.85, if two non-CLI apps tie closely (e.g. Python 3.11 vs 3.12), clarify.
  if (
    top.score >= HIGH_CONFIDENCE &&
    second &&
    top.score - second.score < 0.03 &&
    top.via !== 'user_alias'
  ) {
    const psWinner = [top, ...rivals].find(
      (c) => normalizeText(c.entry.displayName) === 'windows powershell',
    );
    const hasIse = [top, ...rivals].some((c) => /ise/i.test(c.entry.displayName));
    if (psWinner && hasIse) {
      return {
        entry: psWinner.entry,
        confidence: psWinner.score,
        candidates: topCandidates,
        ambiguous: false,
        query: q,
      };
    }
    return {
      entry: null,
      confidence: top.score,
      candidates: [top, ...rivals.filter((c) => top.score - c.score < 0.06)].slice(0, 4),
      ambiguous: true,
      query: q,
      reason: 'ambiguous',
    };
  }

  return {
    entry: top.entry,
    confidence: top.score,
    candidates: topCandidates,
    ambiguous: false,
    query: q,
  };
}

// ---------------------------------------------------------------------------
// Intent parsing
// ---------------------------------------------------------------------------

const NEGATIVE_VERBS = new Set([
  'نزل', 'نزللي', 'نزلي', 'حمل', 'حمللي', 'حملي', 'ثبت', 'سطب',
  'install', 'download', 'setup', 'uninstall',
  'اقفل', 'قفل', 'close', 'kill', 'امسح', 'delete', 'اشرح', 'explain',
]);

const LEADING_FILLERS = new Set([
  'يلا', 'لو', 'سمحت', 'تكرمت', 'ممكن', 'عايز', 'عاوز', 'عايزه', 'نفسي', 'افتح', 'تفتح', 'تفتحلي',
  'ياعم', 'من', 'فضلك', 'يا', 'باشا', 'معلم', 'هندسه', 'غالي', 'معلش', 'ديف', 'دev', 'ياديف',
  'برضه', 'بسرعه', 'دلوقتي', 'حالا', 'بقي', 'بقا', 'كده', 'شويه', 'حاجه', 'لي', 'ليا', 'لينا',
  'مش', 'مشكله', 'please', 'pls', 'plz', 'can', 'you', 'could', 'i', 'want', 'to', 'now',
  'hey', 'dev', 'bro', 'man', 'quickly', 'asap',
]);

const TRAILING_FILLERS = new Set([
  'لو', 'سمحت', 'تكرمت', 'من', 'فضلك', 'بسرعه', 'دلوقتي', 'حالا', 'برضه', 'بقي', 'بقا', 'يلا',
  'كده', 'شويه', 'حاجه', 'معلش', 'يا', 'باشا', 'معلم', 'هندسه', 'غالي', 'ديف', 'ياديف', 'مش', 'مشكله',
  'please', 'pls', 'plz', 'now', 'quickly', 'asap', 'bro', 'man', 'thanks', 'شكرا',
]);

const SEPARATOR_TOKENS = new Set([
  'ثم', 'بعدين', 'وبعدين', 'وبعدها', 'بعدها', 'then', 'after',
]);

const CONJUNCTION_TOKENS = new Set(['و', 'and']);

const ATTACHED_WAW_ACTIONS = /^و(ادخل|اكتب|ابحث|روح|دوس|اضغط|سجل|شغل|افتح|اعمل|سيرش|ادوس|اعمللي|دور|ابدا|صور|اقفل)/;

export interface OpenIntent {
  /** Primary app/site phrase as the user wrote it. */
  appPhrase: string;
  /** Additional apps when user asks "افتح X و Y". */
  extraApps?: string[];
  /** Rest of a compound action request (original text), if any. */
  rest: string;
  /** Verb that triggered the open intent. */
  verb: string;
}

function stripTrailingFillers(tokens: string[]): string[] {
  const out = [...tokens];
  while (out.length > 1) {
    const last = normalizeText(out[out.length - 1]);
    if (TRAILING_FILLERS.has(last)) {
      out.pop();
      continue;
    }
    // Two-word trailing filler: "لو مش مشكله" / "لو سمحت"
    if (out.length > 2 && normalizeText(out[out.length - 2]) === 'لو' && last === 'سمحت') {
      out.pop();
      out.pop();
      continue;
    }
    break;
  }
  return out;
}

function matchVerbAt(rawTokens: string[], i: number): { verb: string; advance: number } | null {
  const t1 = normalizeText(rawTokens[i]);
  const t1Ar = convertArabiziDigits(t1);
  if (i + 1 < rawTokens.length) {
    const t2 = normalizeText(rawTokens[i + 1]);
    const t2Ar = convertArabiziDigits(t2);
    for (const [p1, p2] of OPEN_VERB_PHRASES) {
      if ((t1 === p1 || t1Ar === p1) && (t2 === p2 || t2Ar === p2)) {
        return { verb: `${p1} ${p2}`, advance: 2 };
      }
    }
  }
  if (OPEN_VERBS.has(t1) || OPEN_VERBS.has(t1Ar)) {
    return { verb: t1, advance: 1 };
  }
  // Handle "عايز افتح" / "ممكن تفتح" where "افتح" is a verb after a modal
  if (
    (t1 === 'ممكن' || t1 === 'عايز' || t1 === 'عاوز' || t1 === 'نفسي' || t1 === 'ابغى') &&
    i + 1 < rawTokens.length
  ) {
    const next = normalizeText(rawTokens[i + 1]);
    if (next === 'افتح' || next === 'افتحلي' || next === 'تفتح' || next === 'تفتحلي' || next === 'تشغل' || next === 'شغل') {
      return { verb: `${t1} ${next}`, advance: 2 };
    }
  }
  return null;
}

/**
 * Detect "open <app> [and <more>]" in Arabic, Egyptian dialect, Arabizi, or English.
 * Returns null for negative verbs ("نزل", "حمّل", "install") or non-open sentences.
 */
export function parseOpenIntent(text: string): OpenIntent | null {
  const raw = (text || '').trim();
  if (!raw) return null;
  const rawTokens = raw.split(/\s+/);

  // Reject immediately if the main verb is a negative action (download/install/close/explain)
  for (let k = 0; k < Math.min(3, rawTokens.length); k += 1) {
    const nt = normalizeText(rawTokens[k]);
    if (NEGATIVE_VERBS.has(nt)) return null;
  }

  let i = 0;
  let matchedVerb: { verb: string; advance: number } | null = null;
  while (i < rawTokens.length) {
    const m = matchVerbAt(rawTokens, i);
    if (m) {
      matchedVerb = m;
      i += m.advance;
      break;
    }
    const norm = normalizeText(rawTokens[i]);
    const normAr = convertArabiziDigits(norm);
    // Allow "يا دev" / "يا ديف" / "لو مش مشكلة"
    if (LEADING_FILLERS.has(norm) || LEADING_FILLERS.has(normAr) || /^يا/.test(norm)) {
      i += 1;
      continue;
    }
    return null;
  }
  if (!matchedVerb || i >= rawTokens.length) return null;

  // Strip immediate post-verb fillers like "لي", "ليا", "لينا", "لو سمحت", "بسرعة"
  while (i < rawTokens.length) {
    const nt = normalizeText(rawTokens[i]);
    if (
      nt === 'لي' || nt === 'ليا' || nt === 'لينا' ||
      nt === 'بسرعه' || nt === 'دلوقتي' || nt === 'حالا' || nt === 'برضه' ||
      nt === 'معلش' || nt === 'كده' || nt === 'شويه' || nt === 'بقي' || nt === 'بقا'
    ) {
      i += 1;
      continue;
    }
    break;
  }

  const appTokens: string[] = [];
  const extraApps: string[] = [];
  let rest = '';

  for (; i < rawTokens.length; i += 1) {
    const tok = rawTokens[i];
    const norm = normalizeText(tok);

    if (SEPARATOR_TOKENS.has(norm) && appTokens.length > 0) {
      rest = rawTokens.slice(i + 1).join(' ');
      break;
    }
    if (CONJUNCTION_TOKENS.has(norm) && appTokens.length > 0 && i + 1 < rawTokens.length) {
      const tailTokens = stripTrailingFillers(rawTokens.slice(i + 1));
      const nextVerb = matchVerbAt(tailTokens, 0);
      if (nextVerb) {
        const nextApp = tailTokens.slice(nextVerb.advance).join(' ').trim();
        if (nextApp && tailTokens.slice(nextVerb.advance).length <= 3) {
          extraApps.push(nextApp);
          break;
        }
      }
      // Two apps: "افتح كروم و نوتباد" (short second phrase with no action verb)
      if (tailTokens.length > 0 && tailTokens.length <= 2 && !ATTACHED_WAW_ACTIONS.test(normalizeText(tailTokens[0]))) {
        extraApps.push(tailTokens.join(' '));
        break;
      }
      rest = rawTokens.slice(i + 1).join(' ');
      break;
    }
    if (ATTACHED_WAW_ACTIONS.test(norm) && appTokens.length > 0) {
      const strippedFirst = tok.replace(/^[وَُِْ]/, '');
      const restTokens = [strippedFirst, ...rawTokens.slice(i + 1)];
      const maybeVerb = matchVerbAt(restTokens, 0);
      if (
        maybeVerb &&
        (maybeVerb.verb === 'افتح' || maybeVerb.verb === 'شغل') &&
        restTokens.slice(maybeVerb.advance).length <= 2 &&
        restTokens.slice(maybeVerb.advance).length > 0
      ) {
        extraApps.push(restTokens.slice(maybeVerb.advance).join(' '));
        break;
      }
      rest = restTokens.join(' ');
      break;
    }
    // Attached waw + app name: split in parseOpenIntent ONLY when the tail is a known alias/web service
    // (otherwise unknown multi-word names like "كوكو واوا" stay intact, and segmentAppPhrase handles index entries).
    if (
      /^و[\p{L}]/u.test(norm) &&
      appTokens.length > 0 &&
      rawTokens.length - i <= 2 &&
      !KNOWN_WAW_WORDS.test(norm)
    ) {
      const candidate2 = [tok.replace(/^[وَُِْ]/, ''), ...rawTokens.slice(i + 1)].join(' ');
      const candNorm = normalizeQuery(candidate2);
      if (
        stripDefiniteArticle(normalizeText(candidate2)).length >= 3 &&
        (BUILTIN_ALIASES.has(candNorm) || Boolean(resolveWebTarget(candidate2)))
      ) {
        extraApps.push(candidate2);
        break;
      }
    }
    appTokens.push(tok);
  }

  const cleanedApp = stripTrailingFillers(appTokens).join(' ').trim();
  if (!normalizeQuery(cleanedApp)) return null;

  return {
    appPhrase: cleanedApp,
    ...(extraApps.length > 0 ? { extraApps } : {}),
    rest: rest.trim(),
    verb: matchedVerb.verb,
  };
}

const CORRECTION_RE = /^\s*(?:لا+|لأ|لاء|no|nope)[\s,،.]+(?:قصدي|قصدى|انا قصدي|أنا قصدي|اقصد|أقصد|i meant|i mean|ana a?sdy)\s+(.+?)\s*$/i;

/** "لا قصدي X" / "no, I meant X" -> X (the app the user really wanted). */
export function parseCorrection(text: string): string | null {
  const m = CORRECTION_RE.exec((text || '').normalize('NFKC'));
  if (!m) return null;
  const target = m[1].trim();
  return normalizeQuery(target) ? target : null;
}

const KNOWN_WAW_WORDS = /^(?:واي|واتساب|واتس|ويندوز|ورد|وورد|ون\s*درايف|وورك|واير|ويب|whatsapp|windows|word|winrar)$/i;

function scoreSegment(seg: string, ctx: ResolveContext): number {
  const clean = seg.trim();
  if (!clean) return -1;
  const res = resolveApp(clean, ctx);
  if (res.entry && res.confidence >= 0.85) return res.confidence;
  if (res.entry && !res.ambiguous && res.confidence >= 0.72) return res.confidence;
  const wt = resolveWebTarget(clean, ctx.userAliases);
  if (wt) return 0.95;
  // Also check BUILTIN_ALIASES directly when ctx.entries is empty (pure parser mode)
  const nq = normalizeQuery(clean);
  if (BUILTIN_ALIASES.has(nq)) return 0.93;
  return -1;
}

function dpSplitTokens(tokens: string[], ctx: ResolveContext): string[] {
  if (tokens.length <= 1) return tokens.length === 1 ? [tokens[0]] : [];
  const n = tokens.length;
  interface DpState {
    score: number;
    parts: string[];
  }
  const dp: Array<DpState | null> = new Array(n + 1).fill(null);
  dp[0] = { score: 0, parts: [] };

  for (let i = 1; i <= n; i += 1) {
    for (let j = Math.max(0, i - 4); j < i; j += 1) {
      const prev = dp[j];
      if (!prev || prev.parts.length >= 5) continue;
      const span = tokens.slice(j, i).join(' ');
      const segScore = scoreSegment(span, ctx);
      if (segScore < 0) continue;
      // Token-weighted coverage minus a per-split tie-breaker (0.15):
      // covering 2 tokens with 1 exact 2-word app (2*1.0 - 0.15 = 1.85) beats two 1-word partial overlaps (2*(0.87-0.15) = 1.44).
      const tokenCount = i - j;
      const total = prev.score + segScore * tokenCount - 0.15;
      const cur = dp[i];
      if (
        !cur ||
        total > cur.score + 0.01 ||
        (Math.abs(total - cur.score) <= 0.01 && prev.parts.length + 1 < cur.parts.length)
      ) {
        dp[i] = { score: total, parts: [...prev.parts, span] };
      }
    }
  }

  if (dp[n] && dp[n]!.parts.length >= 1) {
    return dp[n]!.parts;
  }
  return [tokens.join(' ')];
}

/**
 * Segment a multi-app phrase (with or without separators, including attached "و")
 * into up to 5 individual app/service phrases using DP over tokens.
 */
export function segmentAppPhrase(
  phrase: string,
  ctx: ResolveContext = { entries: [] },
): string[] {
  const trimmed = (phrase || '').trim();
  if (!trimmed) return [];

  // 1. If the full phrase already matches cleanly (>= 0.85 or web service), keep as 1
  if (scoreSegment(trimmed, ctx) >= 0.85) {
    return [trimmed];
  }

  // 2. Split on explicit separators first
  const sepRe = /\s*(?:[,،+&]|\r?\n|\s+(?:و|and|then|and then|after that|ثم|وبعدين|بعدها|وبعد كده|بعد كده)\s+)\s*/i;
  const rough = trimmed.split(sepRe).map((s) => s.trim()).filter(Boolean);

  const expanded: string[] = [];
  for (const chunk of rough) {
    // Handle attached "و" inside a chunk (e.g. "كرسر وريل واي وشات جي بي تي")
    const rawTokens = chunk.split(/\s+/).filter(Boolean);
    const groups: string[][] = [[]];
    for (let i = 0; i < rawTokens.length; i += 1) {
      const tok = rawTokens[i];
      const normTok = normalizeText(tok);
      if (
        i > 0 &&
        /^و[\p{L}]/u.test(normTok) &&
        !KNOWN_WAW_WORDS.test(normTok)
      ) {
        const stripped = tok.replace(/^[وَُِْ]/, '');
        const withWawScore = scoreSegment(tok, ctx);
        const withoutWawScore = scoreSegment(stripped, ctx);
        // Strip leading "و" only when the stripped token (or its start) actually matches a known app/site
        if (withoutWawScore >= 0.85 && withoutWawScore > withWawScore) {
          groups.push([stripped]);
          continue;
        }
        // Also handle multi-word attached-waw start like "وشات جي بي تي" -> look ahead up to 3 tokens
        const lookahead = [stripped, ...rawTokens.slice(i + 1, i + 4)].join(' ');
        if (scoreSegment(lookahead, ctx) >= 0.85 || scoreSegment([stripped, rawTokens[i + 1] ?? ''].join(' '), ctx) >= 0.85) {
          groups.push([stripped]);
          continue;
        }
      }
      groups[groups.length - 1].push(tok);
    }

    for (const grp of groups) {
      if (grp.length === 0) continue;
      const joined = grp.join(' ');
      if (scoreSegment(joined, ctx) >= 0.85) {
        expanded.push(joined);
      } else {
        expanded.push(...dpSplitTokens(grp, ctx));
      }
    }
  }

  return expanded.slice(0, 5);
}
