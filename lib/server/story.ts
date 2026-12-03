import { DEFAULT_STORY } from './org'
import {
  normalizeAgentSettings,
  normalizeExamples,
  type AgentSettings,
  type TrainingExample,
} from '@/lib/bizniz/agent-settings'

export type Story = typeof DEFAULT_STORY & {
  ownerName?: string
  replyLanguage?: string
  /** Full freeform agent instructions — used as primary WhatsApp system prompt */
  agentPrompt?: string
  settings: AgentSettings
  examples: TrainingExample[]
}

function uniqueStrings(values: string[]) {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
}

function uniqueFaqs(faqs: { q: string; a: string }[]) {
  const seen = new Set<string>()
  return faqs.filter((f) => {
    const key = f.q.trim().toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function uniqueExamples(examples: TrainingExample[]) {
  const seen = new Set<string>()
  return examples.filter((e) => {
    const key = `${e.customer.toLowerCase()}→${e.reply.toLowerCase()}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function normalizeStory(input: unknown): Story {
  const base = {
    ...DEFAULT_STORY,
    ...(input && typeof input === 'object' ? (input as Record<string, unknown>) : {}),
  }
  return {
    businessName: String(base.businessName || ''),
    dialect: String(base.dialect || 'egyptian_colloquial'),
    tone: String(base.tone || 'friendly_support'),
    services: Array.isArray(base.services) ? uniqueStrings(base.services.map(String)) : [],
    hours: String(base.hours || ''),
    pricingNotes: String(base.pricingNotes || ''),
    faqs: Array.isArray(base.faqs)
      ? uniqueFaqs(
          (base.faqs as { q?: string; a?: string }[])
            .map((f) => ({ q: String(f?.q || '').trim(), a: String(f?.a || '').trim() }))
            .filter((f) => f.q || f.a),
        )
      : [],
    doNot: Array.isArray(base.doNot) ? uniqueStrings(base.doNot.map(String)) : [],
    sampleReplies: Array.isArray(base.sampleReplies) ? uniqueStrings(base.sampleReplies.map(String)) : [],
    ownerName: String((base as { ownerName?: string }).ownerName || ''),
    replyLanguage: String((base as { replyLanguage?: string }).replyLanguage || ''),
    agentPrompt: String((base as { agentPrompt?: string }).agentPrompt || ''),
    settings: normalizeAgentSettings((base as { settings?: unknown }).settings),
    examples: uniqueExamples(normalizeExamples((base as { examples?: unknown }).examples)),
  }
}

/** Apply a partial update from the trainer. List fields are appended (deduplicated), scalars replaced. */
export function mergeStory(current: Story, patch: Partial<Story>): Story {
  const scalars = Object.fromEntries(
    Object.entries(patch).filter(
      ([k, v]) =>
        typeof v === 'string' && v.trim() && !['agentPrompt'].includes(k),
    ),
  )
  return normalizeStory({
    ...current,
    ...scalars,
    services: patch.services?.length ? [...current.services, ...patch.services] : current.services,
    faqs: patch.faqs?.length ? [...current.faqs, ...patch.faqs] : current.faqs,
    doNot: patch.doNot?.length ? [...current.doNot, ...patch.doNot] : current.doNot,
    sampleReplies: patch.sampleReplies?.length
      ? [...current.sampleReplies, ...patch.sampleReplies]
      : current.sampleReplies,
    examples: patch.examples?.length ? [...current.examples, ...patch.examples] : current.examples,
    settings: patch.settings ? { ...current.settings, ...patch.settings } : current.settings,
    // Full prompt always replaces when provided (never concatenate huge duplicates)
    agentPrompt:
      typeof patch.agentPrompt === 'string' && patch.agentPrompt.trim()
        ? patch.agentPrompt.trim()
        : current.agentPrompt || '',
  })
}

/** Owner pasted a full customer-service prompt (not a short chat note). */
export function looksLikeAgentPrompt(message: string) {
  const t = message.trim()
  if (t.length < 350) return false
  const hits = [
    /أنت المساعد/i,
    /هويتك ودورك/i,
    /مهمتك الأساسية/i,
    /الشعار الرسمي/i,
    /system prompt/i,
    /##\s*\d+/,
    /Captain AI/i,
    /خدمة عملاء/i,
    /تعامل مع (العملاء|المستخدمين)/i,
    /رابط أندرويد|play\.google\.com/i,
    /لا تخترع|لا تدّعِ|لا تدعي/i,
  ].filter((re) => re.test(t)).length
  return hits >= 2 || t.length >= 1200
}

export function inferBusinessNameFromPrompt(message: string, fallback = '') {
  const m =
    message.match(/تطبيق\s+([A-Za-z0-9+]+)/) ||
    message.match(/لتطبيق\s+([A-Za-z0-9+]+)/) ||
    message.match(/\b(90Plus|90\s*Plus)\b/i)
  return (m?.[1] || fallback || '').replace(/\s+/g, '') || fallback
}
