/** Behaviour knobs for the WhatsApp business agent. Shared by the dashboard and the reply pipeline. */
export type AgentSettings = {
  replyLength: 'short' | 'medium' | 'detailed'
  emoji: 'none' | 'light' | 'expressive'
  addressStyle: 'casual' | 'respectful'
  greeting: string
  closingCta: string
  unsureAction: 'ask' | 'handoff' | 'contact'
  handoffContact: string
  outsideHoursMessage: string
  collectLeads: boolean
  upsell: boolean
  sharePrices: boolean
  useCustomerName: boolean
  replySpeed: 'instant' | 'natural'
  /**
   * Send an approved answer word for word instead of letting the model rephrase
   * it. Costs nothing and replies instantly, but ignores conversation context.
   */
  instantAnswers: boolean
}

export type TrainingExample = { customer: string; reply: string }

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  replyLength: 'short',
  emoji: 'light',
  addressStyle: 'casual',
  greeting: '',
  closingCta: '',
  unsureAction: 'ask',
  handoffContact: '',
  outsideHoursMessage: '',
  collectLeads: false,
  upsell: false,
  sharePrices: true,
  useCustomerName: true,
  replySpeed: 'instant',
  instantAnswers: false,
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

export function normalizeAgentSettings(input: unknown): AgentSettings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const d = DEFAULT_AGENT_SETTINGS
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
  return {
    replyLength: pick(s.replyLength, ['short', 'medium', 'detailed'] as const, d.replyLength),
    emoji: pick(s.emoji, ['none', 'light', 'expressive'] as const, d.emoji),
    addressStyle: pick(s.addressStyle, ['casual', 'respectful'] as const, d.addressStyle),
    greeting: String(s.greeting ?? '').slice(0, 600),
    closingCta: String(s.closingCta ?? '').slice(0, 300),
    unsureAction: pick(s.unsureAction, ['ask', 'handoff', 'contact'] as const, d.unsureAction),
    handoffContact: String(s.handoffContact ?? '').slice(0, 200),
    outsideHoursMessage: String(s.outsideHoursMessage ?? '').slice(0, 600),
    collectLeads: bool(s.collectLeads, d.collectLeads),
    upsell: bool(s.upsell, d.upsell),
    sharePrices: bool(s.sharePrices, d.sharePrices),
    useCustomerName: bool(s.useCustomerName, d.useCustomerName),
    replySpeed: pick(s.replySpeed, ['instant', 'natural'] as const, d.replySpeed),
    instantAnswers: bool(s.instantAnswers, d.instantAnswers),
  }
}

export function normalizeExamples(input: unknown): TrainingExample[] {
  if (!Array.isArray(input)) return []
  return input
    .map((e) => ({
      customer: String((e as TrainingExample)?.customer ?? '').trim(),
      reply: String((e as TrainingExample)?.reply ?? '').trim(),
    }))
    .filter((e) => e.customer && e.reply)
}

export const DIALECTS = ['auto', 'egyptian_colloquial', 'gulf', 'levantine', 'msa', 'english'] as const
export const TONES = ['friendly_support', 'sales', 'formal', 'playful', 'luxury'] as const
