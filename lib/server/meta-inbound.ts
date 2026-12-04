import { prisma } from './prisma'
import { handleIncomingText } from './bizniz-reply'
import { decryptMeta } from './meta-token'
import { sendMetaText } from './meta-graph'
import { findMetaPageByAccount } from './meta-page'

export type MetaInbound = {
  platform: 'instagram' | 'messenger'
  accountId: string
  senderId: string
  mid: string | null
  text: string
}

type MessagingItem = {
  sender?: { id?: string }
  recipient?: { id?: string }
  message?: { mid?: string; text?: string; is_echo?: boolean; attachments?: unknown[] }
}

const seenMids = new Map<string, number>()

function alreadySeen(mid: string) {
  const exp = seenMids.get(mid)
  if (exp && exp > Date.now()) return true
  if (seenMids.size > 1000) {
    const now = Date.now()
    for (const [key, until] of seenMids) if (until <= now) seenMids.delete(key)
  }
  seenMids.set(mid, Date.now() + 120_000)
  return false
}

export function parseMetaEvents(body: unknown): MetaInbound[] {
  const root = body as { object?: string; entry?: { id?: string; messaging?: MessagingItem[] }[] }
  const platform = root.object === 'instagram' ? 'instagram' : root.object === 'page' ? 'messenger' : null
  if (!platform || !Array.isArray(root.entry)) return []

  const out: MetaInbound[] = []
  for (const entry of root.entry) {
    for (const item of entry.messaging || []) {
      const message = item.message
      if (!message || message.is_echo) continue
      const senderId = item.sender?.id
      const accountId = entry.id || item.recipient?.id
      if (!senderId || !accountId || senderId === accountId) continue
      const text = message.text?.trim() || (message.attachments?.length ? '[مرفق]' : '')
      if (!text) continue
      out.push({
        platform,
        accountId,
        senderId,
        mid: message.mid || null,
        text: text.slice(0, 4000),
      })
    }
  }
  return out
}

export async function acceptMetaEvent(event: MetaInbound) {
  if (event.mid && alreadySeen(event.mid)) return
  if (event.mid) {
    const dup = await prisma.bizMessage.findFirst({
      where: { waMessageId: event.mid },
      select: { id: true },
    })
    if (dup) return
  }

  const page = await findMetaPageByAccount(event.platform, event.accountId)
  if (!page) {
    console.warn('[meta] no connected account for', event.platform, event.accountId)
    return
  }

  let token: string
  try {
    token = decryptMeta(page.tokenCipher)
  } catch (err) {
    console.error('[meta] token', (err as Error).message)
    return
  }

  await handleIncomingText({
    organizationId: page.organizationId,
    userId: page.userId,
    remoteJid: event.senderId,
    contactName: null,
    text: event.text,
    waMessageId: event.mid,
    platform: event.platform,
    sendText: async (_jid, body) => {
      await sendMetaText({
        platform: event.platform,
        pageId: page.pageId,
        instagramId: page.instagramId,
        token,
        recipientId: event.senderId,
        text: body,
      })
    },
  })
}
