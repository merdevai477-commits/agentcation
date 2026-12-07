import { prisma } from './prisma'
import { answerKey } from './intent'

/** How many distinct wordings are worth keeping per entry for the owner to see. */
const MAX_VARIANTS = 12

/** A question has to repeat before it is worth the owner's attention. */
export const REVIEW_THRESHOLD = 2

export type ApprovedAnswer = { id: string; key: string; answer: string }

/**
 * The approved answer for a question, if the owner has signed one off.
 * Returns null for pending and rejected entries so an unreviewed guess never
 * reaches a customer as settled fact.
 */
/** Approved answers are the only ones a customer may hear as settled fact. */
export function pickApproved(
  row: { id: string; key: string; answer: string; status: string } | null,
): ApprovedAnswer | null {
  if (!row || row.status !== 'approved') return null
  return { id: row.id, key: row.key, answer: row.answer }
}

export async function findApproved(
  organizationId: string,
  text: string,
): Promise<ApprovedAnswer | null> {
  const resolved = answerKey(text)
  if (!resolved) return null

  const row = await prisma.answerEntry.findUnique({
    where: { organizationId_key: { organizationId, key: resolved.key } },
    select: { id: true, key: true, answer: true, status: true },
  })
  return pickApproved(row)
}

/**
 * Remember that this question was asked and what the agent answered.
 *
 * An existing entry only gains a hit and a wording: its answer is left alone,
 * because once the owner edits or approves an answer the agent must not quietly
 * overwrite it with a fresh generation.
 */
export async function recordQuestion(
  organizationId: string,
  text: string,
  answer: string,
) {
  const resolved = answerKey(text)
  if (!resolved) return null

  const question = text.trim().slice(0, 500)
  const existing = await prisma.answerEntry.findUnique({
    where: { organizationId_key: { organizationId, key: resolved.key } },
    select: { id: true, variants: true },
  })

  if (!existing) {
    return prisma.answerEntry.create({
      data: {
        organizationId,
        intent: resolved.intent,
        key: resolved.key,
        question,
        answer: answer.trim().slice(0, 4000),
        hits: 1,
        variants: [question],
      },
    })
  }

  const variants = Array.isArray(existing.variants) ? (existing.variants as string[]) : []
  const next = variants.includes(question) ? variants : [...variants, question].slice(-MAX_VARIANTS)

  return prisma.answerEntry.update({
    where: { id: existing.id },
    data: { hits: { increment: 1 }, variants: next },
  })
}

/** Bump the counter when an approved answer is reused, for the owner's stats. */
export async function countHit(id: string) {
  await prisma.answerEntry.update({ where: { id }, data: { hits: { increment: 1 } } }).catch(() => undefined)
}

export async function listAnswers(organizationId: string) {
  const rows = await prisma.answerEntry.findMany({
    where: {
      organizationId,
      OR: [{ status: { not: 'pending' } }, { hits: { gte: REVIEW_THRESHOLD } }],
    },
    orderBy: [{ status: 'asc' }, { hits: 'desc' }, { updatedAt: 'desc' }],
    take: 200,
  })
  const rank = { pending: 0, approved: 1, rejected: 2 }
  return rows
    .map((row) => ({
      id: row.id,
      intent: row.intent,
      key: row.key,
      question: row.question,
      answer: row.answer,
      status: row.status as 'pending' | 'approved' | 'rejected',
      hits: row.hits,
      variants: Array.isArray(row.variants) ? (row.variants as string[]) : [],
      updatedAt: row.updatedAt.toISOString(),
    }))
    .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.hits - a.hits)
}

export type AnswerRow = Awaited<ReturnType<typeof listAnswers>>[number]
