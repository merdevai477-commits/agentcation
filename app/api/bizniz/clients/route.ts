import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { aiStateOf, contactLabel } from '@/lib/server/biz-format'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()

    const rows = await prisma.bizConversation.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      take: 500,
      include: { _count: { select: { messages: true } } },
    })

    const clients = rows.map((c) => {
      const contact = contactLabel(c.remoteJid, c.contactName)
      return {
        id: c.id,
        conversationId: c.id,
        name: contact.name,
        phone: `+${contact.phone}`,
        initials: contact.initials,
        platforms: [c.platform as 'whatsapp' | 'instagram' | 'telegram' | 'messenger'],
        lastPreview: c.preview || '',
        lastMessageAt: c.updatedAt.toISOString(),
        firstSeenAt: c.createdAt.toISOString(),
        messageCount: c._count.messages,
        aiState: aiStateOf(c),
      }
    })

    return Response.json({ success: true, clients })
  } catch (err) {
    return jsonError(err)
  }
}
