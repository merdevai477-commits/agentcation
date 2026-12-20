/**
 * App Flow: the single entry point that ties normalize -> resolve -> launch ->
 * verify -> learn together, with structured per-request instrumentation and debug traces.
 *
 * It is deliberately free of Electron / action-memory imports so the same code
 * runs in the app, in unit tests, in explain-open.ts, and in bench-open-app.ts.
 */
import {
  AppIndexService,
  getAppIndex,
  isEntryTargetValid,
  type AppEntry,
  type FailureReason,
} from './appIndex';
import { getAppLogger } from './appLogger';
import {
  openApp,
  openWebUrl,
  listRunningProcessNames,
  realDeps,
  type LaunchResult,
  type LauncherDeps,
} from './appLauncher';
import {
  parseCorrection,
  parseOpenIntent,
  resolveApp,
  resolveWebTarget,
  type Candidate,
  type OpenIntent,
  type ResolveResult,
  type WebTarget,
} from './appResolver';
import { normalizeQuery, normalizeText } from './appText';

export interface OpenMetrics {
  query: string;
  appName: string;
  t_normalize: number;
  t_resolve: number;
  t_launch: number;
  t_verify: number;
  t_total: number;
  strategyUsed: string;
  confidence: number;
  vlmCalled: boolean;
  ok: boolean;
  reason?: string;
}

export interface OpenTraceCandidate {
  displayName: string;
  kind: string;
  score: number;
  lexicalScore: number;
  phoneticScore: number;
  aliasScore: number;
  via: string;
}

export type TraceDecision =
  | 'launch_app'
  | 'focus_app'
  | 'open_url'
  | 'ask_clarification'
  | 'handoff_brain'
  | 'handoff_vlm'
  | 'not_open_intent'
  | 'elevation_blocked';

export interface OpenDebugTrace {
  rawInput: string;
  normalizedInput: string;
  normalizedQuery: string;
  openIntent: OpenIntent | null;
  candidates: OpenTraceCandidate[];
  webTarget?: WebTarget;
  decision: TraceDecision;
  routeTaken: 'appFlow' | 'Brain' | 'FastReplay' | 'VLM';
  bypassReason?: string;
  timestamp: number;
}

export interface AppFlowHooks {
  onSuccess?(info: { entry: AppEntry; query: string; metrics: OpenMetrics }): void;
  onFailure?(info: { query: string; reason: string; detail?: string; entry?: AppEntry }): void;
}

export interface AppFlowOptions {
  inTerminal?: boolean;
  focusOnly?: boolean;
  deps?: LauncherDeps;
  index?: AppIndexService;
  hooks?: AppFlowHooks;
  /** Skip the (slow) running-process lookup used for tie-breaking. */
  skipRunningLookup?: boolean;
}

export interface AppFlowResult {
  /** True when this layer owned the request (launched, focused, opened URL, asked a question, or failed after resolving). */
  handled: boolean;
  ok: boolean;
  summary: string;
  entry?: AppEntry;
  webTarget?: WebTarget;
  launch?: LaunchResult;
  metrics?: OpenMetrics;
  /** Compound request tail, to be executed after the app is open. */
  rest?: string;
  ambiguous?: { question: string; candidates: string[] };
  /** Candidates passed to Brain when confidence < 0.60. */
  candidates?: OpenTraceCandidate[];
  /** Caller should continue with the VLM loop (all direct strategies failed). */
  handoffToVlm?: boolean;
  reason?: FailureReason | 'verify_unavailable' | 'foreground_blocked';
  debugTrace?: OpenDebugTrace;
}

let sharedHooks: AppFlowHooks = {};

export function setAppFlowHooks(hooks: AppFlowHooks): void {
  sharedHooks = hooks;
}

interface PendingClarification {
  query: string;
  candidates: AppEntry[];
  rest: string;
  inTerminal?: boolean;
}

let pending: PendingClarification | null = null;
let lastOpen: { query: string; entryName: string } | null = null;
let lastRefreshAt = 0;
const REFRESH_COOLDOWN_MS = 30_000;

/** Test helper. */
export function resetAppFlowState(): void {
  pending = null;
  lastOpen = null;
  lastRefreshAt = 0;
}

function toTraceCandidates(candidates: Candidate[]): OpenTraceCandidate[] {
  return candidates.map((c) => ({
    displayName: c.entry.displayName,
    kind: c.entry.kind,
    score: Number(c.score.toFixed(3)),
    lexicalScore: Number(c.lexicalScore.toFixed(3)),
    phoneticScore: Number(c.phoneticScore.toFixed(3)),
    aliasScore: Number(c.aliasScore.toFixed(3)),
    via: c.via,
  }));
}

function emitTrace(trace: OpenDebugTrace): void {
  getAppLogger().info(`[OpenTrace] ${JSON.stringify(trace)}`);
}

async function refreshOnce(index: AppIndexService): Promise<void> {
  const now = Date.now();
  if (now - lastRefreshAt < REFRESH_COOLDOWN_MS) return;
  lastRefreshAt = now;
  await index.refresh().catch((e) => getAppLogger().warn('[AppFlow] refresh failed', e));
}

function buildQuestion(candidates: Candidate[] | AppEntry[]): { question: string; names: string[] } {
  const names = candidates
    .map((c) => ('entry' in c ? c.entry.displayName : c.displayName))
    .slice(0, 4);
  const question = `قصدك أنهي واحد: ${names.map((n, i) => `${i + 1}) ${n}`).join(' ، ')} ؟ (Which one: ${names
    .map((n, i) => `${i + 1}) ${n}`)
    .join(', ')}?)`;
  return { question, names };
}

export function formatMetricsTable(rows: OpenMetrics[]): string {
  const header = ['query', 'ok', 'strategy', 'conf', 'norm', 'resolve', 'launch', 'verify', 'total', 'vlm'];
  const lines = rows.map((m) => [
    m.query.slice(0, 26),
    m.ok ? 'OK' : `FAIL:${m.reason ?? '?'}`,
    m.strategyUsed,
    m.confidence.toFixed(2),
    `${m.t_normalize}`,
    `${m.t_resolve}`,
    `${m.t_launch}`,
    `${m.t_verify}`,
    `${m.t_total}`,
    m.vlmCalled ? 'yes' : 'no',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...lines.map((l) => l[i].length)));
  const fmt = (cols: string[]) => cols.map((c, i) => c.padEnd(widths[i])).join(' | ');
  const ok = rows.filter((r) => r.ok);
  const avg = ok.length ? Math.round(ok.reduce((s, r) => s + r.t_total, 0) / ok.length) : 0;
  return [
    fmt(header),
    widths.map((w) => '-'.repeat(w)).join('-|-'),
    ...lines.map(fmt),
    `success ${ok.length}/${rows.length} | avg t_total(success)=${avg}ms | vlm calls on success=${ok.filter((r) => r.vlmCalled).length}`,
  ].join('\n');
}

function logMetrics(m: OpenMetrics): void {
  getAppLogger().info(
    `[AppFlow] ${JSON.stringify({
      t_normalize: m.t_normalize,
      t_resolve: m.t_resolve,
      t_launch: m.t_launch,
      t_verify: m.t_verify,
      t_total: m.t_total,
      strategyUsed: m.strategyUsed,
      confidence: Number(m.confidence.toFixed(3)),
      vlmCalled: m.vlmCalled,
      ok: m.ok,
      reason: m.reason,
      query: m.query,
    })}`,
  );
}

async function resolveWithRefresh(
  query: string,
  index: AppIndexService,
  skipRunning: boolean,
): Promise<ResolveResult> {
  await index.ensureReady();
  const ctx = () => ({ entries: index.getEntries(), userAliases: index.getUserAliases() });
  let r = resolveApp(query, ctx());
  if (!r.entry && !r.ambiguous && !r.webTarget) {
    await refreshOnce(index);
    r = resolveApp(query, ctx());
  }
  if (r.ambiguous && !skipRunning) {
    const running = await listRunningProcessNames();
    r = resolveApp(query, { ...ctx(), running });
  }
  return r;
}

/**
 * Dry-run diagnostics for any user utterance (never launches anything).
 * Used by scripts/explain-open.ts and unit tests.
 */
export async function explainOpenRequest(
  rawInput: string,
  options: { index?: AppIndexService } = {},
): Promise<OpenDebugTrace> {
  const index = options.index ?? getAppIndex();
  await index.ensureReady();
  const normalizedInput = normalizeText(rawInput);
  const openIntent = parseOpenIntent(rawInput);
  const phrase = openIntent?.appPhrase ?? rawInput;
  const normalizedQuery = normalizeQuery(phrase);

  if (!openIntent) {
    return {
      rawInput,
      normalizedInput,
      normalizedQuery,
      openIntent: null,
      candidates: [],
      decision: 'not_open_intent',
      routeTaken: 'Brain',
      bypassReason: 'No open verb matched (or negative verb like download/install/close).',
      timestamp: Date.now(),
    };
  }

  const resolved = resolveApp(phrase, {
    entries: index.getEntries(),
    userAliases: index.getUserAliases(),
  });
  const candidates = toTraceCandidates(resolved.candidates);

  let decision: TraceDecision = 'handoff_brain';
  let routeTaken: OpenDebugTrace['routeTaken'] = 'Brain';
  let bypassReason: string | undefined;

  if (resolved.ambiguous) {
    decision = 'ask_clarification';
    routeTaken = 'appFlow';
  } else if (resolved.entry) {
    decision = 'launch_app';
    routeTaken = 'appFlow';
  } else if (resolved.webTarget) {
    decision = 'open_url';
    routeTaken = 'appFlow';
  } else {
    decision = 'handoff_brain';
    routeTaken = 'Brain';
    bypassReason = 'Confidence < 0.60 and no known web service matched.';
  }

  return {
    rawInput,
    normalizedInput,
    normalizedQuery,
    openIntent,
    candidates,
    webTarget: resolved.webTarget,
    decision,
    routeTaken,
    bypassReason,
    timestamp: Date.now(),
  };
}

/**
 * Open (or focus) an app or known web service from a free-text name.
 * Never touches the VLM; if everything fails it reports handoff/candidates.
 */
export async function openAppByQuery(query: string, options: AppFlowOptions = {}): Promise<AppFlowResult> {
  const index = options.index ?? getAppIndex();
  const hooks = options.hooks ?? sharedHooks;
  const deps = options.deps ?? realDeps;
  const tStart = Date.now();

  const n0 = Date.now();
  const normalized = normalizeQuery(query);
  const t_normalize = Date.now() - n0;

  const r0 = Date.now();
  const resolved = normalized
    ? await resolveWithRefresh(query, index, !!options.skipRunningLookup)
    : ({ entry: null, confidence: 0, candidates: [], ambiguous: false, query: '', reason: 'not_found' } as ResolveResult);
  const t_resolve = Date.now() - r0;

  const traceCandidates = toTraceCandidates(resolved.candidates);

  const baseMetrics = (extra: Partial<OpenMetrics>): OpenMetrics => ({
    query,
    appName: resolved.entry?.displayName ?? resolved.webTarget?.name ?? '',
    t_normalize,
    t_resolve,
    t_launch: 0,
    t_verify: 0,
    t_total: Date.now() - tStart,
    strategyUsed: 'none',
    confidence: resolved.confidence,
    vlmCalled: false,
    ok: false,
    ...extra,
  });

  if (resolved.ambiguous) {
    const { question, names } = buildQuestion(resolved.candidates);
    pending = {
      query: normalized,
      candidates: resolved.candidates.map((c) => c.entry),
      rest: '',
      inTerminal: options.inTerminal,
    };
    index.recordFailure(query, 'ambiguous', names.join(' | '));
    const metrics = baseMetrics({ reason: 'ambiguous' });
    logMetrics(metrics);
    const trace: OpenDebugTrace = {
      rawInput: query,
      normalizedInput: normalizeText(query),
      normalizedQuery: normalized,
      openIntent: null,
      candidates: traceCandidates,
      decision: 'ask_clarification',
      routeTaken: 'appFlow',
      timestamp: Date.now(),
    };
    emitTrace(trace);
    hooks.onFailure?.({ query, reason: 'ambiguous', detail: names.join(' | ') });
    return {
      handled: true,
      ok: false,
      summary: question,
      ambiguous: { question, candidates: names },
      candidates: traceCandidates,
      metrics,
      reason: 'ambiguous',
      debugTrace: trace,
    };
  }

  // Known web service fallback when no installed app matched
  if (!resolved.entry && resolved.webTarget && !options.focusOnly) {
    const wt = resolved.webTarget;
    const launch = await openWebUrl(wt.url, deps);
    const metrics = baseMetrics({
      t_launch: launch.tLaunchMs,
      t_verify: 0,
      strategyUsed: 'open_url',
      confidence: 0.95,
      ok: launch.ok,
      reason: launch.reason,
      vlmCalled: !launch.ok,
    });
    logMetrics(metrics);
    const trace: OpenDebugTrace = {
      rawInput: query,
      normalizedInput: normalizeText(query),
      normalizedQuery: normalized,
      openIntent: null,
      candidates: traceCandidates,
      webTarget: wt,
      decision: 'open_url',
      routeTaken: 'appFlow',
      timestamp: Date.now(),
    };
    emitTrace(trace);
    if (launch.ok) {
      return {
        handled: true,
        ok: true,
        summary: `Opened ${wt.name} (${wt.url}) in browser in ${metrics.t_total}ms.`,
        webTarget: wt,
        launch,
        metrics,
        debugTrace: trace,
      };
    }
    return {
      handled: false,
      ok: false,
      summary: `Could not open ${wt.url}: ${launch.detail ?? launch.reason}`,
      webTarget: wt,
      launch,
      metrics,
      handoffToVlm: true,
      debugTrace: trace,
    };
  }

  if (!resolved.entry) {
    index.recordFailure(query, 'not_found');
    const metrics = baseMetrics({ reason: 'not_found', vlmCalled: false });
    logMetrics(metrics);
    const trace: OpenDebugTrace = {
      rawInput: query,
      normalizedInput: normalizeText(query),
      normalizedQuery: normalized,
      openIntent: null,
      candidates: traceCandidates,
      decision: 'handoff_brain',
      routeTaken: 'Brain',
      bypassReason: 'No installed app or web service matched (>= 0.60).',
      timestamp: Date.now(),
    };
    emitTrace(trace);
    hooks.onFailure?.({ query, reason: 'not_found' });
    const suggestionNames = traceCandidates.slice(0, 2).map((c) => c.displayName);
    const friendlyMsg =
      suggestionNames.length > 0
        ? `مفيش تطبيق بالاسم ده ("${query}")، تقصد ${suggestionNames.join(' أو ')}؟`
        : `مفيش تطبيق بالاسم ده ("${query}").`;
    return {
      handled: false,
      ok: false,
      summary: friendlyMsg,
      candidates: traceCandidates,
      metrics,
      reason: 'not_found',
      handoffToVlm: true,
      debugTrace: trace,
    };
  }

  // Candidate Fallback Chain: primary entry + up to 3 candidates with score >= 0.80
  const candidatePool: AppEntry[] = [resolved.entry];
  for (const c of resolved.candidates) {
    if (c.score >= 0.80 && !candidatePool.some((e) => e.id === c.entry.id)) {
      candidatePool.push(c.entry);
    }
    if (candidatePool.length >= 3) break;
  }

  let entry = candidatePool[0];
  let launch: LaunchResult = {
    ok: false,
    strategyUsed: 'none',
    tResolveMs: t_resolve,
    tLaunchMs: 0,
    tVerifyMs: 0,
    reason: 'not_found',
    handoffToVlm: true,
    strategiesTried: [],
  };
  const triedEntries: string[] = [];

  for (const cand of candidatePool) {
    if (!isEntryTargetValid(cand, deps.exists)) {
      index.removeStaleEntry(cand.id, `missing target: ${cand.launchTarget}`);
      triedEntries.push(`${cand.displayName}:stale`);
      continue;
    }
    entry = cand;
    launch = await openApp(
      cand,
      {
        inTerminal: options.inTerminal,
        focusOnly: options.focusOnly,
        tResolveMs: t_resolve,
      },
      deps,
    );
    triedEntries.push(`${cand.displayName}:${launch.ok ? launch.strategyUsed : launch.reason ?? 'fail'}`);
    if (launch.ok || launch.reason === 'elevation') {
      break;
    }
  }

  // Web-services fallback after all app candidates fail (before any VLM)
  if (!launch.ok && launch.reason !== 'elevation' && !options.focusOnly) {
    const wt = resolveWebTarget(query, index.getUserAliases());
    if (wt) {
      const webLaunch = await openWebUrl(wt.url, deps);
      if (webLaunch.ok) {
        const webMetrics = baseMetrics({
          t_launch: webLaunch.tLaunchMs,
          t_verify: 0,
          strategyUsed: 'open_url',
          confidence: 0.95,
          ok: true,
          vlmCalled: false,
        });
        logMetrics(webMetrics);
        const webTrace: OpenDebugTrace = {
          rawInput: query,
          normalizedInput: normalizeText(query),
          normalizedQuery: normalized,
          openIntent: null,
          candidates: traceCandidates,
          webTarget: wt,
          decision: 'open_url',
          routeTaken: 'appFlow',
          bypassReason: `App candidates failed (${triedEntries.join(', ')}); fell back to web-services.`,
          timestamp: Date.now(),
        };
        emitTrace(webTrace);
        return {
          handled: true,
          ok: true,
          summary: `Opened ${wt.name} (${wt.url}) in browser after app fallback in ${webMetrics.t_total}ms.`,
          webTarget: wt,
          launch: webLaunch,
          metrics: webMetrics,
          debugTrace: webTrace,
        };
      }
    }
  }

  lastOpen = { query: normalized, entryName: entry.displayName };

  const metrics = baseMetrics({
    t_launch: launch.tLaunchMs,
    t_verify: launch.tVerifyMs,
    strategyUsed: launch.strategyUsed,
    ok: launch.ok,
    reason: launch.reason,
    vlmCalled: !!launch.handoffToVlm,
  });
  logMetrics(metrics);

  const trace: OpenDebugTrace = {
    rawInput: query,
    normalizedInput: normalizeText(query),
    normalizedQuery: normalized,
    openIntent: null,
    candidates: traceCandidates,
    decision: launch.ok
      ? launch.strategyUsed === 'focus_existing'
        ? 'focus_app'
        : 'launch_app'
      : launch.reason === 'elevation'
        ? 'elevation_blocked'
        : 'handoff_vlm',
    routeTaken: launch.ok ? 'appFlow' : launch.handoffToVlm ? 'VLM' : 'appFlow',
    timestamp: Date.now(),
  };
  emitTrace(trace);

  if (launch.ok) {
    if (!options.focusOnly || launch.strategyUsed !== 'focus_existing') {
      index.recordLaunch(entry.id);
    }
    hooks.onSuccess?.({ entry, query, metrics });
    return {
      handled: true,
      ok: true,
      summary:
        launch.strategyUsed === 'focus_existing'
          ? `Focused ${entry.displayName} (already running).`
          : `Opened ${entry.displayName} via ${launch.strategyUsed} in ${metrics.t_total}ms.`,
      entry,
      launch,
      metrics,
      debugTrace: trace,
    };
  }

  const reason: FailureReason =
    launch.reason === 'verify_unavailable' ? 'launch_error' : (launch.reason as FailureReason) ?? 'launch_error';
  index.recordFailure(query, reason, launch.detail);
  hooks.onFailure?.({ query, reason, detail: launch.detail, entry });
  return {
    handled: true,
    ok: false,
    summary: `Could not open ${entry.displayName}: ${launch.detail ?? launch.reason}`,
    entry,
    launch,
    metrics,
    reason: launch.reason,
    handoffToVlm: launch.handoffToVlm,
    debugTrace: trace,
  };
}

/**
 * @deprecated Use `runCommandPipeline` from `./commandPipeline` as the single entry point.
 * Decide whether a user message is an app/site open request and handle it FIRST.
 * Order: pending clarification answer -> correction -> open intent (single or multi-app).
 * Returns handled=false when the message must continue through Brain/VLM.
 */
export async function tryHandleAppRequest(text: string, options: AppFlowOptions = {}): Promise<AppFlowResult> {
  const index = options.index ?? getAppIndex();
  const trimmed = (text || '').trim();
  const none: AppFlowResult = { handled: false, ok: false, summary: '' };
  if (!trimmed) return none;

  // 1) Answer to a previous "which one?" question
  if (pending) {
    const p = pending;
    pending = null;
    const num = /^\s*([1-9])\s*[).]?\s*$/.exec(trimmed);
    let chosen: AppEntry | null = null;
    if (num) {
      chosen = p.candidates[Number(num[1]) - 1] ?? null;
    } else {
      const r = resolveApp(trimmed, { entries: p.candidates });
      chosen = r.entry;
    }
    if (chosen) {
      if (p.query) index.setUserAlias(p.query, chosen.displayName);
      return openAppByQuery(chosen.displayName, options);
    }
  }

  // 2) Correction: "لا قصدي X"
  const correction = parseCorrection(trimmed);
  if (correction) {
    const target = resolveApp(correction, { entries: index.getEntries(), userAliases: index.getUserAliases() });
    if (target.entry && lastOpen) {
      index.setUserAlias(lastOpen.query, target.entry.displayName);
      lastOpen = null;
      return openAppByQuery(target.entry.displayName, options);
    }
    if (target.entry) return openAppByQuery(target.entry.displayName, options);
    return none;
  }

  // 3) Open intent: single or multi-app
  const intent = parseOpenIntent(trimmed);
  if (!intent) {
    emitTrace({
      rawInput: trimmed,
      normalizedInput: normalizeText(trimmed),
      normalizedQuery: normalizeQuery(trimmed),
      openIntent: null,
      candidates: [],
      decision: 'not_open_intent',
      routeTaken: 'Brain',
      bypassReason: 'Not an open intent.',
      timestamp: Date.now(),
    });
    return none;
  }

  // Resolve primary app/site (always try; never silently skip by token count)
  const result = await openAppByQuery(intent.appPhrase, options);
  const activePending = pending as PendingClarification | null;
  if (activePending && intent.rest) activePending.rest = intent.rest;

  // Handle second app in "افتح X و Y" if primary succeeded
  if (result.ok && intent.extraApps && intent.extraApps.length > 0) {
    const summaries = [result.summary];
    for (const extra of intent.extraApps) {
      const extraRes = await openAppByQuery(extra, options);
      summaries.push(extraRes.summary);
    }
    return {
      ...result,
      summary: summaries.join(' | '),
      rest: intent.rest || undefined,
    };
  }

  return {
    ...result,
    rest: intent.rest || undefined,
  };
}

export function listApps(filter: string | undefined, index: AppIndexService = getAppIndex()): Array<{ name: string; kind: string }> {
  const f = filter ? normalizeQuery(filter) : '';
  return index
    .getEntries()
    .filter((e) => e.source.some((s) => s !== 'path' && s !== 'running') || e.kind !== 'cli')
    .filter((e) => !f || e.normalizedNames.some((n) => n.includes(f)) || normalizeText(e.displayName).includes(f))
    .slice(0, 60)
    .map((e) => ({ name: e.displayName, kind: e.kind }));
}
