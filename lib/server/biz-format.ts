export function initials(name: string | null | undefined, fallback: string) {
  const raw = (name || fallback || '?').trim()
  const parts = raw.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0]![0] || ''}${parts[1]![0] || ''}`.toUpperCase()
  return raw.slice(0, 2).toUpperCase()
}

export function contactLabel(remoteJid: string, contactName: string | null | undefined) {
  const phone = remoteJid.replace(/@.*/, '')
  return { phone, name: contactName || `+${phone}`, initials: initials(contactName, phone) }
}

export type AiState = 'on' | 'chat_paused' | 'human'

export function aiStateOf(c: { aiPaused: boolean; humanUntil: Date | null }): AiState {
  if (c.aiPaused) return 'chat_paused'
  if (c.humanUntil && c.humanUntil.getTime() > Date.now()) return 'human'
  return 'on'
}

export function senderRole(role: string): 'customer' | 'ai' | 'owner' {
  if (role === 'assistant') return 'ai'
  if (role === 'owner') return 'owner'
  return 'customer'
}
