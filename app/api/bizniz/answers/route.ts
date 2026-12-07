import { listAnswers } from '@/lib/server/answer-bank'
import { answerKey } from '@/lib/server/intent'
import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()
    return Response.json({ success: true, answers: await listAnswers(organizationId) })
  } catch (err) {
    return jsonError(err)
  }
}

/** The owner writing a question and its answer by hand, already approved. */
export async function POST(request: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const body = (await request.json().catch(() => ({}))) as {
      question?: string
      answer?: string
    }
    const question = String(body.question || '').trim()
    const answer = String(body.answer || '').trim()
    if (!question || !answer) {
      throw Object.assign(new Error('Question and answer are both required'), { status: 400 })
    }

    const resolved = answerKey(question)
    if (!resolved) {
      throw Object.assign(new Error('That question has no words to match on'), { status: 400 })
    }

    const entry = await prisma.answerEntry.upsert({
      where: { organizationId_key: { organizationId, key: resolved.key } },
      create: {
        organizationId,
        intent: resolved.intent,
        key: resolved.key,
        question: question.slice(0, 500),
        answer: answer.slice(0, 4000),
        status: 'approved',
        hits: 0,
        variants: [question.slice(0, 500)],
      },
      update: { question: question.slice(0, 500), answer: answer.slice(0, 4000), status: 'approved' },
    })

    return Response.json({ success: true, id: entry.id })
  } catch (err) {
    return jsonError(err)
  }
}
