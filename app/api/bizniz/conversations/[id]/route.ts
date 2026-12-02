import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { aiStateOf } from '@/lib/server/biz-format'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Body: `{ aiPaused: boolean }` — pausing stops AI in this chat; resuming also ends a human takeover. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as { aiPaused?: unknown }
    if (typeof body.aiPaused !== 'boolean') {
      throw Object.assign(new Error('aiPaused (boolean) is required'), { status: 400 })
    }

    const existing = await prisma.bizConversation.findFirst({ where: { id, organizationId } })
    if (!existing) throw Object.assign(new Error('Conversation not found'), { status: 404 })

    const updated = await prisma.bizConversation.update({
      where: { id },
      data: body.aiPaused ? { aiPaused: true } : { aiPaused: false, humanUntil: null },
    })

    return Response.json({ success: true, aiState: aiStateOf(updated) })
  } catch (err) {
    return jsonError(err)
  }
}
