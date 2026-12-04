import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { aiStateOf, contactLabel, senderRole } from '@/lib/server/biz-format'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const { organizationId, userId } = await requireUserContext()
    const url = new URL(req.url)
    const platform = url.searchParams.get('platform') || 'whatsapp'

    const rows = await prisma.bizConversation.findMany({
      where: {
        organizationId,
        ...(platform !== 'all' ? { platform } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 80,
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 60,
        },
      },
    })

    const conversations = rows.map((c) => {
      const contact = contactLabel(c.remoteJid, c.contactName)
      const isPhone = c.platform === 'whatsapp'
      const channelName = c.platform === 'instagram' ? 'Instagram' : c.platform === 'messenger' ? 'Messenger' : contact.name
      return {
        id: c.id,
        platformId: c.platform as 'whatsapp' | 'instagram' | 'telegram' | 'messenger',
        remoteJid: c.remoteJid,
        clientName: c.contactName || (isPhone ? contact.name : channelName),
        phone: isPhone ? `+${contact.phone}` : c.remoteJid,
        initials: contact.initials,
        preview: c.preview || '',
        updatedAt: c.updatedAt.toISOString(),
        aiState: aiStateOf(c),
        humanUntil: c.humanUntil?.toISOString() || null,
        userId,
        messages: c.messages.reverse().map((m) => {
          const role = senderRole(m.role)
          return {
            id: m.id,
            role,
            senderLabel: role === 'ai' ? 'AI Agent' : role === 'owner' ? 'You' : contact.name,
            text: m.text,
            at: m.createdAt.toISOString(),
            isFallback: m.isFallback,
          }
        }),
      }
    })

    return Response.json({ success: true, userId, conversations })
  } catch (err) {
    return jsonError(err)
  }
}
