import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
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
      where: { id, organizationId, platform: 'whatsapp' },
    })
    if (!conversation) throw Object.assign(new Error('Conversation not found'), { status: 404 })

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
