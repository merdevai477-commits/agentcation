import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { recordOwnerMessage } from '@/lib/server/bizniz-reply'
import { sendMetaText } from '@/lib/server/meta-graph'
import { pageToken } from '@/lib/server/meta-page'
import { sendOwnerMessage } from '@/lib/server/whatsapp-session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId, userId } = await requireUserContext()
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as { text?: unknown }
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (!text) throw Object.assign(new Error('Message text is required'), { status: 400 })
    if (text.length > 4000) throw Object.assign(new Error('Message is too long'), { status: 400 })

    const conversation = await prisma.bizConversation.findFirst({
      where: { id, organizationId },
    })
    if (!conversation) throw Object.assign(new Error('Conversation not found'), { status: 404 })

    if (conversation.platform === 'instagram' || conversation.platform === 'messenger') {
      const platform = conversation.platform
      const page = await prisma.metaPage.findUnique({
        where: { organizationId_platform: { organizationId, platform } },
      })
      if (!page) throw Object.assign(new Error(`Connect ${platform} first`), { status: 409 })
      await sendMetaText({
        platform: conversation.platform,
        pageId: page.pageId,
        instagramId: page.instagramId,
        token: await pageToken(page),
        recipientId: conversation.remoteJid,
        text,
      })
      const { message } = await recordOwnerMessage({
        organizationId,
        userId,
        remoteJid: conversation.remoteJid,
        text,
        waMessageId: null,
        platform: conversation.platform,
      })
      return Response.json({
        success: true,
        message: {
          id: message.id,
          role: 'owner',
          senderLabel: 'You',
          text: message.text,
          at: message.createdAt.toISOString(),
          isFallback: false,
        },
      })
    }

    if (conversation.platform !== 'whatsapp') {
      throw Object.assign(new Error('This channel cannot send yet'), { status: 400 })
    }

    const { message } = await sendOwnerMessage(userId, organizationId, conversation.remoteJid, text)
    return Response.json({
      success: true,
      message: {
        id: message.id,
        role: 'owner',
        senderLabel: 'You',
        text: message.text,
        at: message.createdAt.toISOString(),
        isFallback: false,
      },
    })
  } catch (err) {
    return jsonError(err)
  }
}
