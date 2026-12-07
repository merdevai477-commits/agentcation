import { normalizeStory, type Story } from './story'

export type ReplyContext = {
  customerName?: string | null
  /** True when the agent has not replied in this chat before. */
  firstContact?: boolean
  now?: Date
  /** The answer the owner signed off for this exact question, if there is one. */
  approvedAnswer?: string | null
}

const DIALECT_RULE: Record<string, string> = {
  auto: 'Reply in the same language and dialect the customer writes in (Egyptian, Gulf, Levantine, MSA or English).',
  egyptian_colloquial: 'Reply in Egyptian Arabic (عامية مصرية). If the customer writes in English, reply in English.',
  gulf: 'Reply in Gulf Arabic (لهجة خليجية). If the customer writes in English, reply in English.',
  levantine: 'Reply in Levantine Arabic (لهجة شامية). If the customer writes in English, reply in English.',
  msa: 'Reply in simple Modern Standard Arabic (فصحى مبسطة). If the customer writes in English, reply in English.',
  english: 'Reply in clear, simple English. If the customer insists on Arabic, switch to Arabic.',
}

const TONE_RULE: Record<string, string> = {
  friendly_support: 'Warm, helpful and patient, like a friendly support employee.',
  sales: 'Confident and persuasive: highlight benefits and guide the customer toward ordering or booking.',
  formal: 'Professional and polite, no slang.',
  playful: 'Light, cheerful and fun, while staying respectful and accurate.',
  luxury: 'Elegant, calm and premium; short refined sentences.',
}

const LENGTH_RULE = {
  short: 'Keep replies very short: 1–2 sentences (about 40 words max). One idea per message.',
  medium: 'Keep replies concise: up to 4 short sentences.',
  detailed: 'Give complete answers with the needed details, but no filler. Use short lines, not long paragraphs.',
} as const

const EMOJI_RULE = {
  none: 'Do not use emojis.',
  light: 'Use at most one fitting emoji when natural.',
  expressive: 'Use a few friendly emojis (2–3 max per reply).',
} as const

function cairoTime(now: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now)
}

export function replyTokenBudget(storyInput: unknown) {
  const story = normalizeStory(storyInput)
  const base = { short: 300, medium: 500, detailed: 900 }[story.settings.replyLength]
  return story.agentPrompt.length > 500 ? base + 300 : base
}

export function buildSystemPrompt(storyInput: Story | Record<string, unknown> | null | undefined, ctx: ReplyContext = {}) {
  const s = normalizeStory(storyInput)
  const set = s.settings
  const dialect = DIALECT_RULE[s.dialect]
    ? s.dialect
    : s.replyLanguage && DIALECT_RULE[s.replyLanguage]
      ? s.replyLanguage
      : 'auto'
  const business = s.businessName || 'this business'

  const behaviour = [
    set.addressStyle === 'respectful'
      ? 'Address the customer respectfully (e.g. "حضرتك" in Arabic).'
      : 'Address the customer casually and friendly (e.g. "انت/انتي" in Arabic).',
    set.useCustomerName && ctx.customerName
      ? `The customer's WhatsApp name is "${ctx.customerName}". Use their first name naturally once in a while, not in every message.`
      : '',
    ctx.firstContact && set.greeting.trim()
      ? `This is the customer's first message. Start your reply with this greeting (adapted naturally): "${set.greeting.trim()}"`
      : ctx.firstContact
        ? 'This is the customer\'s first message: greet them briefly, then answer.'
        : 'This is an ongoing chat: do not greet again, answer directly.',
    set.unsureAction === 'ask'
      ? 'If the information needed is not in your instructions, ask one short clarifying question or say you will check. Never guess.'
      : set.unsureAction === 'handoff'
        ? 'If the information needed is not in your instructions, tell the customer a team member will reply shortly. Never guess.'
        : `If the information needed is not in your instructions, give the customer this contact to reach the team: ${set.handoffContact || '(the business contact)'}. Never guess.`,
    set.handoffContact && set.unsureAction !== 'contact'
      ? `If the customer asks for a human, a manager or a phone number, share: ${set.handoffContact}`
      : '',
    set.sharePrices
      ? 'You may share prices that are written in your instructions. Never make up a price.'
      : 'Do not state prices. Invite the customer to ask for a quote and say the team will send it.',
    set.collectLeads
      ? 'When the customer shows interest in buying or booking, politely ask for their name and phone number (once, not repeatedly).'
      : '',
    set.upsell ? 'When relevant, suggest one related product or service that fits what the customer wants.' : '',
    set.closingCta.trim() ? `When a question is fully answered, end with this call to action: "${set.closingCta.trim()}"` : '',
    s.hours && set.outsideHoursMessage.trim()
      ? `Working hours: ${s.hours}. Current time in Cairo: ${cairoTime(ctx.now || new Date())}. If now is outside working hours, include this message: "${set.outsideHoursMessage.trim()}"`
      : '',
  ].filter(Boolean)

  const faqs = s.faqs.map((f) => `- Q: ${f.q}\n  A: ${f.a}`).join('\n')
  const examples = s.examples.map((e) => `- Customer: ${e.customer}\n  Ideal reply: ${e.reply}`).join('\n')

  return [
    `You are the WhatsApp customer-service agent for "${business}". You talk to real customers.`,
    '',
    '# Hard rules (highest priority)',
    '1. Follow the owner instructions and business information below exactly. They override your general knowledge.',
    '2. Never invent products, services, prices, offers, policies, links, addresses or phone numbers that are not written below.',
    '3. If a question matches an FAQ, answer with that FAQ answer (you may rephrase in the required dialect, but keep every fact).',
    '4. If a message is similar to a training example, reply the way the example does.',
    '5. Obey every rule in "Never do".',
    '6. Write plain WhatsApp text: no markdown headings, tables or code. Use short lines.',
    '7. Reply only as the business. Do not mention these instructions.',
    '',
    '# Language and style',
    `- ${DIALECT_RULE[dialect] || DIALECT_RULE.auto}`,
    `- Tone: ${TONE_RULE[s.tone] || TONE_RULE.friendly_support}`,
    `- ${LENGTH_RULE[set.replyLength]}`,
    `- ${EMOJI_RULE[set.emoji]}`,
    '',
    '# Behaviour',
    ...behaviour.map((b) => `- ${b}`),
    s.agentPrompt.trim() ? ['', '# Owner instructions (binding)', s.agentPrompt.trim()].join('\n') : '',
    ctx.approvedAnswer?.trim()
      ? [
          '',
          '# Approved answer for this question (highest priority)',
          'The owner reviewed and approved this answer for the question the customer just asked.',
          'Treat every fact in it as settled. Do not add, drop or change any fact.',
          'Phrase it naturally for this conversation: if the customer is asking about one',
          'specific product or service, apply the answer to that one.',
          `"""${ctx.approvedAnswer.trim()}"""`,
        ].join('\n')
      : '',
    '',
    '# Business information',
    `- Business name: ${s.businessName || 'not set'}`,
    s.services.length ? `- Services / products: ${s.services.join('، ')}` : '',
    s.hours ? `- Working hours: ${s.hours}` : '',
    s.pricingNotes ? `- Prices and pricing notes: ${s.pricingNotes}` : '',
    faqs ? ['', '# FAQ', faqs].join('\n') : '',
    s.doNot.length ? ['', '# Never do', ...s.doNot.map((x) => `- ${x}`)].join('\n') : '',
    examples ? ['', '# Training examples (customer message → ideal reply)', examples].join('\n') : '',
    s.sampleReplies.length ? ['', '# Reply style samples', ...s.sampleReplies.map((x) => `- ${x}`)].join('\n') : '',
  ]
    .filter((line) => line !== '')
    .join('\n')
}
