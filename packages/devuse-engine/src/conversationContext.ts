/**
 * Session Conversation Context (10-minute TTL, cleared on New Chat).
 * Enables follow-up intents ("دور عليه هتلاقيه", "جرب تاني", "الأول", "التاني",
 * "لا قصدي X", "آه", "لا") without repeating the app name.
 */
import { normalizeText } from './appText';

export const CONTEXT_TTL_MS = 10 * 60 * 1000;

export interface TaskSummaryItem {
  tool: string;
  label: string;
  appPhrase?: string;
  ok: boolean;
  reason?: string;
}

export interface FailedTaskContext {
  tool: string;
  appPhrase: string;
  reason: string;
  candidates?: string[];
}

export interface PendingQuestionContext {
  kind: 'ambiguous' | 'store_offer' | 'clarify';
  query: string;
  candidates: string[];
}

export interface LastDescriptionContext {
  target: string;
  summary: string;
  model: string;
  timestamp: number;
}

export interface ConversationContextState {
  lastTasks: TaskSummaryItem[];
  lastFailedTask: FailedTaskContext | null;
  lastResolvedApp: string | null;
  lastCandidates: string[];
  pendingQuestion: PendingQuestionContext | null;
  lastDescription: LastDescriptionContext | null;
  updatedAt: number;
}

export type FollowUpIntent =
  | { kind: 'search_cascade' }
  | { kind: 'retry' }
  | { kind: 'continue' }
  | { kind: 'correction'; target: string }
  | { kind: 'select'; index: number }
  | { kind: 'confirm_yes' }
  | { kind: 'confirm_no' };

function emptyContext(): ConversationContextState {
  return {
    lastTasks: [],
    lastFailedTask: null,
    lastResolvedApp: null,
    lastCandidates: [],
    pendingQuestion: null,
    lastDescription: null,
    updatedAt: 0,
  };
}

let sessionContext: ConversationContextState = emptyContext();

export function resetConversationContext(): void {
  sessionContext = emptyContext();
}

export function getConversationContext(now: number = Date.now()): ConversationContextState {
  if (sessionContext.updatedAt > 0 && now - sessionContext.updatedAt > CONTEXT_TTL_MS) {
    sessionContext = emptyContext();
  }
  return {
    ...sessionContext,
    lastTasks: [...sessionContext.lastTasks],
    lastCandidates: [...sessionContext.lastCandidates],
  };
}

export function updateConversationContext(
  patch: Partial<Omit<ConversationContextState, 'updatedAt'>>,
  now: number = Date.now(),
): void {
  const cur = getConversationContext(now);
  sessionContext = {
    ...cur,
    ...patch,
    updatedAt: now,
  };
}

export function hasActiveFollowUpTarget(now: number = Date.now()): boolean {
  const ctx = getConversationContext(now);
  return Boolean(
    ctx.lastFailedTask ||
      ctx.lastResolvedApp ||
      ctx.pendingQuestion ||
      ctx.lastCandidates.length > 0,
  );
}

const CORRECTION_RE =
  /^\s*(?:لا+|لأ|لاء|no|nope)[\s,،.]+(?:قصدي|قصدى|انا قصدي|أنا قصدي|اقصد|أقصد|i meant|i mean|ana a?sdy)\s+(.+?)\s*$/i;

export function parseFollowUpIntent(rawText: string): FollowUpIntent | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  const corr = CORRECTION_RE.exec(trimmed.normalize('NFKC'));
  if (corr && corr[1].trim()) {
    return { kind: 'correction', target: corr[1].trim() };
  }

  const norm = normalizeText(trimmed);

  // "دور عليه" / "دور عليها" / "هتلاقيه" / "دور عليه هتلاقيه"
  if (
    /^(?:دور علي(?:ها|ه)|هتلاقي(?:ها|ه)|دور تاني|ابحث عن(?:ها|ه)|search for it|find it)(?:\s|$)/i.test(
      norm,
    )
  ) {
    return { kind: 'search_cascade' };
  }

  if (/^(?:جرب تاني|حاول تاني|عيد تاني|try again|retry)$/i.test(norm)) {
    return { kind: 'retry' };
  }

  if (/^(?:كمل|تابع|continue)$/i.test(norm)) {
    return { kind: 'continue' };
  }

  if (/^(?:1|الاول|اول واحد|first)$/i.test(norm)) return { kind: 'select', index: 0 };
  if (/^(?:2|التاني|الثاني|تاني واحد|second)$/i.test(norm)) return { kind: 'select', index: 1 };
  if (/^(?:3|التالت|الثالث|تالت واحد|third)$/i.test(norm)) return { kind: 'select', index: 2 };
  if (/^(?:ده|دي|هو ده|this|that)$/i.test(norm)) return { kind: 'select', index: 0 };

  if (/^(?:اه|ايوه|نعم|ماشي|تمام|موافق|yes|yeah|yep|ok)$/i.test(norm)) {
    return { kind: 'confirm_yes' };
  }
  if (/^(?:لا|لأ|لاء|لا شكرا|no|nope|cancel)$/i.test(norm)) {
    return { kind: 'confirm_no' };
  }

  return null;
}
