import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { getSession } from '@/lib/server/whatsapp-session'
import { aiStateOf, contactLabel } from '@/lib/server/biz-format'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DAY_MS = 24 * 60 * 60 * 1000

function startOfUtcDay(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

export async function GET() {
  try {
    const { organizationId, userId } = await requireUserContext()
    const session = await getSession(userId)

    const now = new Date()
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    const chartFrom = startOfUtcDay(new Date(now.getTime() - 13 * DAY_MS))
    const waConversation = { organizationId, platform: 'whatsapp' }

    const [
      messagesThisMonth,
      messagesPrevMonth,
      monthRows,
      chartRows,
      conversations,
      clientCount,
      quietChats,
      story,
    ] = await Promise.all([
      prisma.bizMessage.count({
        where: { createdAt: { gte: monthStart }, conversation: waConversation },
      }),
      prisma.bizMessage.count({
        where: { createdAt: { gte: prevMonthStart, lt: monthStart }, conversation: waConversation },
      }),
      prisma.bizMessage.findMany({
        where: { createdAt: { gte: monthStart }, conversation: waConversation },
        select: { conversationId: true, role: true, createdAt: true, isFallback: true },
        orderBy: [{ conversationId: 'asc' }, { createdAt: 'asc' }],
        take: 10000,
      }),
      prisma.bizMessage.findMany({
        where: { createdAt: { gte: chartFrom }, conversation: waConversation },
        select: { createdAt: true },
        take: 10000,
      }),
      prisma.bizConversation.findMany({
        where: waConversation,
        orderBy: { updatedAt: 'desc' },
        take: 12,
        include: { messages: { orderBy: { createdAt: 'desc' }, take: 6 } },
      }),
      prisma.bizConversation.count({ where: waConversation }),
      prisma.bizConversation.count({
        where: { ...waConversation, OR: [{ aiPaused: true }, { humanUntil: { gt: now } }] },
      }),
      prisma.businessStory.findUnique({ where: { userId }, select: { payload: true } }),
    ])

    const byDay = new Map<string, number>()
    for (let i = 0; i < 14; i++) {
      byDay.set(new Date(chartFrom.getTime() + i * DAY_MS).toISOString().slice(0, 10), 0)
    }
    for (const row of chartRows) {
      const key = row.createdAt.toISOString().slice(0, 10)
      if (byDay.has(key)) byDay.set(key, (byDay.get(key) || 0) + 1)
    }
    const chart = [...byDay.entries()].map(([date, value]) => ({
      date,
      label: new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }),
      value,
    }))

    // Response time = first AI reply after a customer turn, per conversation.
    let responseTotalMs = 0
    let responseCount = 0
    let aiReplies = 0
    let fallbackReplies = 0
    let ownerReplies = 0
    let waitingSince: Date | null = null
    let currentConversation = ''
    for (const m of monthRows) {
      if (m.conversationId !== currentConversation) {
        currentConversation = m.conversationId
        waitingSince = null
      }
      if (m.role === 'customer') {
        waitingSince ??= m.createdAt
        continue
      }
      if (m.role === 'assistant') {
        aiReplies++
        if (m.isFallback) fallbackReplies++
      } else if (m.role === 'owner') {
        ownerReplies++
      }
      if (waitingSince) {
        responseTotalMs += m.createdAt.getTime() - waitingSince.getTime()
        responseCount++
        waitingSince = null
      }
    }

    const recentLogs = conversations
      .map((c) => {
        const contact = contactLabel(c.remoteJid, c.contactName)
        const customer = c.messages.find((m) => m.role === 'customer')
        if (!customer) return null
        const reply = c.messages.find((m) => m.role !== 'customer' && m.createdAt >= customer.createdAt)
        return {
          id: c.id,
          clientName: contact.name,
          initials: contact.initials,
          platformId: 'whatsapp' as const,
          customerMessage: customer.text,
          aiResponse: reply?.text || '',
          responder: reply ? (reply.role === 'owner' ? 'owner' : 'ai') : null,
          at: (reply?.createdAt || customer.createdAt).toISOString(),
          conversationId: c.id,
          aiState: aiStateOf(c),
        }
      })
      .filter((log): log is NonNullable<typeof log> => Boolean(log))

    const clients = conversations.slice(0, 8).map((c) => {
      const contact = contactLabel(c.remoteJid, c.contactName)
      return {
        id: c.id,
        name: contact.name,
        initials: contact.initials,
        lastPreview: c.preview || '',
        lastMessageAt: c.updatedAt.toISOString(),
      }
    })

    const messageDeltaPct =
      messagesPrevMonth > 0
        ? Math.round(((messagesThisMonth - messagesPrevMonth) / messagesPrevMonth) * 100)
        : messagesThisMonth > 0
          ? 100
          : 0

    const linked = session.status === 'ready'
    const storyPayload = (story?.payload || {}) as { businessName?: string; agentPrompt?: string }
    const storyReady = Boolean(storyPayload.businessName?.trim() || storyPayload.agentPrompt?.trim())

    return Response.json({
      success: true,
      userId,
      whatsapp: {
        session,
        linked,
        accountLabel: session.phoneE164 || undefined,
        autoReplyPaused: session.autoReplyPaused,
        status: linked
          ? session.autoReplyPaused
            ? 'paused'
            : 'active'
          : session.status === 'connecting' || session.status === 'reconnecting' || session.status === 'qr'
            ? 'paused'
            : 'disconnected',
        messagesThisMonth,
        messageDeltaPct,
        lastActivityAt: conversations[0]?.updatedAt?.toISOString() || null,
        clientCount,
      },
      metrics: {
        avgResponseSec: responseCount ? Math.round(responseTotalMs / responseCount / 1000) : null,
        aiReplies,
        ownerReplies,
        fallbackReplies,
        quietChats,
      },
      setup: {
        whatsappLinked: linked || Boolean(session.phoneE164),
        storyReady,
        hasConversations: clientCount > 0,
      },
      chart,
      recentLogs,
      clients,
    })
  } catch (err) {
    return jsonError(err)
  }
}
