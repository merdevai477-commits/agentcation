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
  message?: {
    mid?: string
    text?: string
    is_echo?: boolean
    is_deleted?: boolean
    is_self?: boolean
    attachments?: unknown[]
    payload?: { text?: string } | string
  }
  postback?: { title?: string; payload?: string }
}

type Entry = {
  id?: string
  field?: string
  value?: MessagingItem
  messaging?: MessagingItem[]
  standby?: MessagingItem[]
  changes?: { field?: string; value?: MessagingItem }[]
}

function itemsFromEntry(entry: Entry): MessagingItem[] {
  const items: MessagingItem[] = []
  if (Array.isArray(entry.messaging)) items.push(...entry.messaging)
  if (Array.isArray(entry.standby)) items.push(...entry.standby)
  if (Array.isArray(entry.changes)) {
    for (const change of entry.changes) {
      if (change?.field === 'messages' && change.value && typeof change.value === 'object') {
        items.push(change.value)
      }
    }
  }
  if (entry.field === 'messages' && entry.value && typeof entry.value === 'object') {
    items.push(entry.value)
  }
  return items
}

function itemText(item: MessagingItem): string {
  const message = item.message
  if (message?.is_echo || message?.is_deleted) return ''
  const payload = message?.payload
  const fromPayload = typeof payload === 'string' ? payload : payload?.text
  const text = (message?.text || fromPayload || item.postback?.title || item.postback?.payload || '').trim()
  if (text) return text
  if (message?.attachments?.length) return '[مرفق]'
  return ''
}

export function webhookShape(body: unknown): string {
  const root = body as { object?: string; entry?: Entry[] }
  const entry = Array.isArray(root.entry) ? root.entry[0] : null
  if (!entry) return `${root.object || 'none'}:empty`
  const keys = Object.keys(entry).join(',')
  const changeFields = (entry.changes || []).map((c) => c.field || '?').join('|')
  return `${root.object || 'none'}:${keys}${changeFields ? `:${changeFields}` : ''}`
}

export function parseMetaEvents(body: unknown): MetaInbound[] {
  const root = body as { object?: string; entry?: Entry[] }
  const platform = root.object === 'instagram' ? 'instagram' : root.object === 'page' ? 'messenger' : null
  if (!platform || !Array.isArray(root.entry)) return []

  const out: MetaInbound[] = []
  for (const entry of root.entry) {
    for (const item of itemsFromEntry(entry)) {
      const senderId = item.sender?.id
      const accountId = entry.id || item.recipient?.id
      if (!senderId || !accountId || senderId === accountId) continue
      const text = itemText(item)
      if (!text) continue
      out.push({
        platform,
        accountId,
        senderId,
        mid: item.message?.mid || null,
        text: text.slice(0, 4000),
      })
    }
  }
  return out
}
