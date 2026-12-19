import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { askWatchMentor } from '@/lib/server/dave/watch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as {
      question?: string
      reportId?: string
      history?: { role: 'user' | 'assistant'; content: string }[]
    }

    const question = typeof body.question === 'string' ? body.question.trim() : ''
    if (!question || question.length > 2000) {
      return Response.json({ error: 'Please enter a question (1–2000 characters).' }, { status: 400 })
    }

    const result = await askWatchMentor(organizationId, {
      question,
      reportId: typeof body.reportId === 'string' ? body.reportId : undefined,
      history: Array.isArray(body.history) ? body.history : undefined,
    })
    return Response.json({ success: true, ...result })
  } catch (err) {
    return jsonError(err)
  }
}
