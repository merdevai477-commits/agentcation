import { prisma } from './prisma'
import { chatCompletion, buildSystemPrompt, replyTokenBudget } from './openrouter'
import { normalizeStory } from './story'
import { countHit, findApproved, recordQuestion } from './answer-bank'

/** After the owner replies by hand, the AI stays quiet in that chat for this long. */
export const HUMAN_TAKEOVER_MS = 30 * 60 * 1000

const FALLBACK_REPLY = 'حاضر، رسالتك وصلتنا. هنراجع ونرد عليك في أقرب وقت.'

export type BizEmit = (type: string, payload?: Record<string, unknown>) => void

type PendingJob = {
  texts: string[]
  contactName: string | null
  waMessageId: string | null
  timer: ReturnType<typeof setTimeout>
}

const pending = new Map<string, PendingJob>()

function pendingKey(userId: string, remoteJid: string, platform = 'whatsapp') {
  return `${userId}:${platform}:${remoteJid}`
}

export function cancelPendingReply(userId: string, remoteJid: string, platform = 'whatsapp') {
  const key = pendingKey(userId, remoteJid, platform)
  const job = pending.get(key)
  if (job) clearTimeout(job.timer)
  pending.delete(key)
}

async function upsertConversation(
  organizationId: string,
  remoteJid: string,
  contactName: string | null,
  preview: string,
  platform = 'whatsapp',
) {
  return prisma.bizConversation.upsert({
    where: {
      organizationId_platform_remoteJid: { organizationId, platform, remoteJid },
    },
    create: {
      organizationId,
      platform,
      remoteJid,
      contactName: contactName || null,
      preview: preview.slice(0, 500),
    },
    update: {
      contactName: contactName || undefined,
      preview: preview.slice(0, 500),
    },
  })
}

/** Persist the customer line. A too-long platform id must not drop the text or the reply. */
async function storeCustomerMessage(conversationId: string, text: string, waMessageId: string | null) {
  const data = { conversationId, role: 'customer', text, waMessageId }
  try {
    await prisma.bizMessage.create({ data })
  } catch (err) {
    const tooLong = /too long for the column/i.test((err as Error).message || '')
    if (!tooLong || !waMessageId) throw err
    console.error('[bizniz/reply] message id too long, saving the text without it')
    await prisma.bizMessage.create({ data: { ...data, waMessageId: null } })
  }
}

/** Why the AI must stay quiet in this chat right now, or null if it may reply. */
export async function aiBlockReason(userId: string, conversationId: string) {
  const [session, conversation] = await Promise.all([
    prisma.whatsAppSession.findUnique({ where: { userId }, select: { autoReplyPaused: true } }),
    prisma.bizConversation.findUnique({
      where: { id: conversationId },
      select: { aiPaused: true, humanUntil: true },
    }),
  ])
  if (session?.autoReplyPaused) return 'agent_paused'
  if (conversation?.aiPaused) return 'chat_paused'
  if (conversation?.humanUntil && conversation.humanUntil.getTime() > Date.now()) return 'human_takeover'
  return null
}

export async function handleIncomingText({
  organizationId,
  userId,
  remoteJid,
  contactName,
  text,
  waMessageId,
  platform = 'whatsapp',
  sendText,
  simulateTyping,
  emit,
}: {
  organizationId: string
  userId: string
  remoteJid: string
  contactName: string | null
  text: string
  waMessageId: string | null
  platform?: 'whatsapp' | 'instagram' | 'messenger'
  sendText: (jid: string, body: string) => Promise<void>
  simulateTyping?: (jid: string, ms: number) => Promise<void>
  emit?: BizEmit
}) {
  const key = pendingKey(userId, remoteJid, platform)
  const existing = pending.get(key)
  if (existing) clearTimeout(existing.timer)

  const job: PendingJob = {
    texts: existing ? [...existing.texts, text] : [text],
    contactName,
    waMessageId,
    timer: setTimeout(() => {
      pending.delete(key)
      void runReply({
        organizationId,
        userId,
        remoteJid,
        platform,
        job,
        sendText,
        simulateTyping,
        emit,
      }).catch((err) => console.error('[bizniz/reply] runReply', (err as Error).message))
    }, 600),
  }

  pending.set(key, job)
}

async function runReply({
  organizationId,
  userId,
  remoteJid,
  platform,
  job,
  sendText,
  simulateTyping,
  emit,
}: {
  organizationId: string
  userId: string
  remoteJid: string
  platform: string
  job: Omit<PendingJob, 'timer'>
  sendText: (jid: string, body: string) => Promise<void>
  simulateTyping?: (jid: string, ms: number) => Promise<void>
  emit?: BizEmit
}) {
  const merged = job.texts.join('\n').trim()
  if (!merged) return

  const conversation = await upsertConversation(organizationId, remoteJid, job.contactName, merged, platform)

  await storeCustomerMessage(conversation.id, merged, job.waMessageId || null)
  emit?.('message', { conversationId: conversation.id, role: 'customer' })

  await deliverReply({
    organizationId,
    userId,
    conversationId: conversation.id,
    remoteJid,
    contactName: job.contactName,
    customerText: merged,
    sendText,
    simulateTyping,
    emit,
  })
}

/** Reply to a customer message that is already stored, when the AI is allowed to speak. */
async function deliverReply({
  organizationId,
  userId,
  conversationId,
  remoteJid,
  contactName,
  customerText,
  sendText,
  simulateTyping,
  emit,
}: {
  organizationId: string
  userId: string
  conversationId: string
  remoteJid: string
  contactName: string | null
  customerText: string
  sendText: (jid: string, body: string) => Promise<void>
  simulateTyping?: (jid: string, ms: number) => Promise<void>
  emit?: BizEmit
}) {
  const blocked = await aiBlockReason(userId, conversationId)
  if (blocked) {
    console.log('[bizniz/reply] skipped', { userId, reason: blocked })
    return null
  }

  const storyRow =
    (await prisma.businessStory.findUnique({ where: { userId } })) ||
    (await prisma.businessStory.findUnique({ where: { organizationId } }))
  const story = normalizeStory(storyRow?.payload)

  const recent = await prisma.bizMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
    take: 12,
  })
  const history = recent.reverse().map((m) => ({
    role: (m.role === 'customer' ? 'user' : 'assistant') as 'assistant' | 'user',
    content: m.text,
  }))

  const firstContact = !recent.some((m) => m.role !== 'customer')

  // The same question arrives in a dozen wordings. If the owner already
  // approved an answer for it, that answer is the source of truth.
  const approved = await findApproved(organizationId, customerText).catch(() => null)

  let replyText: string
  let isFallback = false
  if (approved && story.settings.instantAnswers) {
    replyText = approved.answer
  } else {
    try {
      replyText = await chatCompletion({
        messages: [
          {
            role: 'system',
            content: buildSystemPrompt(story, {
              customerName: contactName,
              firstContact,
              approvedAnswer: approved?.answer,
            }),
          },
          ...history,
        ],
        maxTokens: replyTokenBudget(story),
        temperature: 0.3,
      })
    } catch (err) {
      console.error('[bizniz/reply]', (err as Error).message)
      replyText = FALLBACK_REPLY
      isFallback = true
    }
  }

  const typingMs =
    story.settings.replySpeed === 'natural'
      ? Math.min(3500, Math.max(900, Math.round(replyText.length * 25)))
      : 350
  if (simulateTyping) {
    await simulateTyping(remoteJid, typingMs)
  } else {
    await new Promise((r) => setTimeout(r, typingMs))
  }

  // The owner may have paused or jumped in while the model was thinking.
  if (await aiBlockReason(userId, conversationId)) {
    console.log('[bizniz/reply] dropped after generation', { userId })
    return null
  }

  await sendText(remoteJid, replyText)

  const message = await prisma.bizMessage.create({
    data: {
      conversationId,
      role: 'assistant',
      text: replyText,
      isFallback,
    },
  })
  await prisma.bizConversation.update({
    where: { id: conversationId },
    data: { preview: replyText.slice(0, 500) },
  })
  emit?.('message', { conversationId, role: 'assistant' })

  // A fallback is not an answer, so it must never become one the owner reviews.
  if (approved) {
    await countHit(approved.id)
  } else if (!isFallback) {
    await recordQuestion(organizationId, customerText, replyText).catch((err) =>
      console.error('[bizniz/reply] recordQuestion', (err as Error).message),
    )
  }

  return message
}

/** After the owner lets the AI speak again, answer the customer message that was left waiting. */
export async function answerWaitingCustomer({
  organizationId,
  userId,
  conversationId,
  sendText,
}: {
  organizationId: string
  userId: string
  conversationId: string
  sendText: (jid: string, body: string) => Promise<void>
}) {
  const conversation = await prisma.bizConversation.findFirst({
    where: { id: conversationId, organizationId },
  })
  if (!conversation) return null
  const last = await prisma.bizMessage.findFirst({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
  })
  if (!last || last.role !== 'customer') return null
  return deliverReply({
    organizationId,
    userId,
    conversationId,
    remoteJid: conversation.remoteJid,
    contactName: conversation.contactName,
    customerText: last.text,
    sendText,
  })
}

/** Store a message the owner sent (from the phone or the dashboard) and hand the chat to the human. */
export async function recordOwnerMessage({
  organizationId,
  userId,
  remoteJid,
  text,
  waMessageId,
  platform = 'whatsapp',
  emit,
}: {
  organizationId: string
  userId: string
  remoteJid: string
  text: string
  waMessageId: string | null
  platform?: 'whatsapp' | 'instagram' | 'messenger'
  emit?: BizEmit
}) {
  cancelPendingReply(userId, remoteJid, platform)

  const conversation = await upsertConversation(organizationId, remoteJid, null, text, platform)
  const message = await prisma.bizMessage.create({
    data: { conversationId: conversation.id, role: 'owner', text, waMessageId },
  })
  await prisma.bizConversation.update({
    where: { id: conversation.id },
    data: { humanUntil: new Date(Date.now() + HUMAN_TAKEOVER_MS) },
  })
  emit?.('message', { conversationId: conversation.id, role: 'owner' })
  return { conversation, message }
}
