import { setAutoReplyPaused } from '@/lib/server/whatsapp-session'
import { jsonError, requireUserContext } from '@/lib/server/require-user'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Body: `{ paused: boolean }` — global AI auto-reply switch for the linked WhatsApp. */
export async function POST(req: Request) {
  try {
    const { userId, organizationId } = await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as { paused?: unknown }
    if (typeof body.paused !== 'boolean') {
      throw Object.assign(new Error('paused (boolean) is required'), { status: 400 })
    }
    const session = await setAutoReplyPaused(userId, organizationId, body.paused)
    return Response.json({ success: true, session })
  } catch (err) {
    return jsonError(err)
  }
}
