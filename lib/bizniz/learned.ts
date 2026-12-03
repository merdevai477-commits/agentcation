import type { TrainingExample } from './agent-settings'

type StoryLike = {
  services: string[]
  faqs: { q: string; a: string }[]
  doNot: string[]
  sampleReplies: string[]
  examples: TrainingExample[]
  agentPrompt?: string
  businessName?: string
  hours?: string
  pricingNotes?: string
}

const FIELDS = ['businessName', 'hours', 'pricingNotes', 'agentPrompt'] as const
type Field = (typeof FIELDS)[number]

/** One thing the trainer saved from a single owner message, so it can be removed again. */
export type LearnedItem =
  | { kind: 'service' | 'doNot' | 'sample'; value: string }
  | { kind: 'faq'; q: string; a: string }
  | { kind: 'example'; customer: string; reply: string }
  | { kind: 'field'; field: Field; value: string; previous: string }

export function diffLearned(before: StoryLike, after: StoryLike): LearnedItem[] {
  const out: LearnedItem[] = []
  const added = (a: string[], b: string[]) => b.filter((x) => !a.includes(x))
  added(before.services, after.services).forEach((value) => out.push({ kind: 'service', value }))
  added(before.doNot, after.doNot).forEach((value) => out.push({ kind: 'doNot', value }))
  added(before.sampleReplies, after.sampleReplies).forEach((value) => out.push({ kind: 'sample', value }))
  after.faqs
    .filter((f) => !before.faqs.some((b) => b.q === f.q && b.a === f.a))
    .forEach((f) => out.push({ kind: 'faq', q: f.q, a: f.a }))
  after.examples
    .filter((e) => !before.examples.some((b) => b.customer === e.customer && b.reply === e.reply))
    .forEach((e) => out.push({ kind: 'example', customer: e.customer, reply: e.reply }))
  for (const field of FIELDS) {
    const prev = String(before[field] || '')
    const next = String(after[field] || '')
    if (next && next !== prev) out.push({ kind: 'field', field, value: next, previous: prev })
  }
  return out
}

export function removeLearned<S extends StoryLike>(story: S, item: LearnedItem): S {
  switch (item.kind) {
    case 'service':
      return { ...story, services: story.services.filter((x) => x !== item.value) }
    case 'doNot':
      return { ...story, doNot: story.doNot.filter((x) => x !== item.value) }
    case 'sample':
      return { ...story, sampleReplies: story.sampleReplies.filter((x) => x !== item.value) }
    case 'faq':
      return { ...story, faqs: story.faqs.filter((f) => !(f.q === item.q && f.a === item.a)) }
    case 'example':
      return {
        ...story,
        examples: story.examples.filter((e) => !(e.customer === item.customer && e.reply === item.reply)),
      }
    case 'field':
      return String(story[item.field] || '') === item.value ? { ...story, [item.field]: item.previous } : story
  }
}
