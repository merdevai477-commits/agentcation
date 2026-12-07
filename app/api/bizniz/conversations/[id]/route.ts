import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { aiStateOf } from '@/lib/server/biz-format'
import { answerWaitingCustomer } from '@/lib/server/bizniz-reply'
import { sendMetaText } from '@/lib/server/meta-graph'
import { pageToken } from '@/lib/server/meta-page'
import { sendAgentText } from '@/lib/server/whatsapp-session'

async function outgoingSender(organizationId: string, userId: string, platform: string, remoteJid: string) {
  if (platform === 'instagram' || platform === 'messenger') {
    const page = await prisma.metaPage.findUnique({
      where: { organizationId_platform: { organizationId, platform } },
    })
    if (!page) throw Object.assign(new Error(`Connect ${platform} first`), { status: 409 })
    const token = await pageToken(page)
    const channel = platform as 'instagram' | 'messenger'
    return async (_jid: string, text: string) => {
      await sendMetaText({
        platform: channel,
        pageId: page.pageId,
        instagramId: page.instagramId,
        token,
        recipientId: remoteJid,
        text,
      })
    }
  }
  if (platform === 'whatsapp') {
    return async (jid: string, text: string) => {
      await sendAgentText(userId, jid, text)
    }
  }
  throw Object.assign(new Error('This channel cannot reply yet'), { status: 400 })
}

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Body: `{ aiPaused: boolean }` — pausing stops AI in this chat; resuming also ends a human takeover. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId, userId } = await requireUserContext()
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

    let message = null
    let replyError = ''
    if (!body.aiPaused) {
      try {
        const sent = await answerWaitingCustomer({
          organizationId,
          userId,
          conversationId: id,
          sendText: await outgoingSender(organizationId, userId, updated.platform, updated.remoteJid),
        })
        if (sent) {
          message = {
            id: sent.id,
            role: 'ai' as const,
            senderLabel: 'AI Agent',
            text: sent.text,
            at: sent.createdAt.toISOString(),
            isFallback: sent.isFallback,
          }
        }
      } catch (err) {
        replyError = (err as Error).message
        console.error('[bizniz/resume]', replyError)
      }
    }

    return Response.json({ success: true, aiState: aiStateOf(updated), message, replyError })
  } catch (err) {
    return jsonError(err)
  }
}
