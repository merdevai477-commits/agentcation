import { DEFAULT_AGENT_SETTINGS, type AgentSettings, type TrainingExample } from './agent-settings'
import type { LearnedItem } from './learned'

/** Same-origin Next.js API — no separate backend URL (fixes Failed to fetch on production). */
const API_BASE = ''

export type WhatsAppSessionStatus =
  | 'stopped'
  | 'qr'
  | 'connecting'
  | 'reconnecting'
  | 'ready'
  | 'logged_out'

export type WhatsAppSession = {
  userId?: string
  status: WhatsAppSessionStatus | string
  phoneE164: string | null
  displayName: string | null
  lastError: string | null
  lastQrAt?: string | null
  qrDataUrl?: string | null
  linked?: boolean
  autoReplyPaused?: boolean
  live?: boolean
  hasCreds?: boolean
  canRestart?: boolean
  sessionsDurable?: boolean
  sessionsDir?: string
}

export type BusinessStory = {
  businessName: string
  dialect: string
  tone: string
  services: string[]
  hours: string
  pricingNotes: string
  faqs: { q: string; a: string }[]
  doNot: string[]
  sampleReplies: string[]
  ownerName?: string
  replyLanguage?: string
  /** Full freeform WhatsApp agent prompt */
  agentPrompt?: string
  settings: AgentSettings
  examples: TrainingExample[]
}

export const EMPTY_STORY: BusinessStory = {
  businessName: '',
  dialect: 'egyptian_colloquial',
  tone: 'friendly_support',
  services: [],
  hours: '',
  pricingNotes: '',
  faqs: [],
  doNot: [],
  sampleReplies: [],
  agentPrompt: '',
  settings: DEFAULT_AGENT_SETTINGS,
  examples: [],
}

type TokenFn = () => Promise<string | null>

async function apiFetch<T>(path: string, getToken: TokenFn, init?: RequestInit): Promise<T> {
  const token = await getToken()
  if (!token) throw new Error('Not signed in')

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string })?.error || (data as { message?: string })?.message || res.statusText)
  }
  return data as T
}

export async function fetchWhatsAppSession(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; session: WhatsAppSession }>(
    '/api/bizniz/whatsapp/session',
    getToken,
  )
  return data.session
}

export async function startWhatsApp(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; session: WhatsAppSession }>(
    '/api/bizniz/whatsapp/start',
    getToken,
    { method: 'POST' },
  )
  return data.session
}

export async function stopWhatsApp(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; session: WhatsAppSession }>(
    '/api/bizniz/whatsapp/stop',
    getToken,
    { method: 'POST' },
  )
  return data.session
}

export async function clearWhatsApp(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; session: WhatsAppSession }>(
    '/api/bizniz/whatsapp/clear',
    getToken,
    { method: 'POST' },
  )
  return data.session
}

/** Soft restart from saved creds — no new QR. */
export async function restartWhatsApp(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; session: WhatsAppSession }>(
    '/api/bizniz/whatsapp/restart',
    getToken,
    { method: 'POST' },
  )
  return data.session
}

export async function fetchBusinessStory(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; story: BusinessStory }>(
    '/api/bizniz/business-story',
    getToken,
  )
  return data.story
}

export async function previewAgentReply(
  getToken: TokenFn,
  story: BusinessStory,
  history: { role: 'user' | 'assistant'; content: string }[],
) {
  const data = await apiFetch<{ success: boolean; reply: string }>('/api/bizniz/agent-preview', getToken, {
    method: 'POST',
    body: JSON.stringify({ story, history }),
  })
  return data.reply
}

export async function saveBusinessStory(getToken: TokenFn, story: BusinessStory) {
  const data = await apiFetch<{ success: boolean; story: BusinessStory }>(
    '/api/bizniz/business-story',
    getToken,
    { method: 'PUT', body: JSON.stringify({ story }) },
  )
  return data.story
}

/** `human` = owner replied by hand recently, AI waits; `chat_paused` = owner turned AI off for this chat. */
export type AiState = 'on' | 'chat_paused' | 'human'

export type LiveMessage = {
  id: string
  role: 'customer' | 'ai' | 'owner'
  senderLabel: string
  text: string
  at: string
  isFallback?: boolean
}

export type LiveConversation = {
  id: string
  platformId: 'whatsapp' | 'instagram' | 'telegram' | 'messenger'
  remoteJid: string
  clientName: string
  phone: string
  initials: string
  preview: string
  updatedAt: string
  aiState: AiState
  humanUntil: string | null
  messages: LiveMessage[]
}

export async function fetchLiveConversations(getToken: TokenFn, platform = 'whatsapp') {
  const data = await apiFetch<{ success: boolean; conversations: LiveConversation[] }>(
    `/api/bizniz/conversations?platform=${encodeURIComponent(platform)}`,
    getToken,
  )
  return data.conversations
}

export async function setConversationAi(getToken: TokenFn, conversationId: string, aiPaused: boolean) {
  return apiFetch<{ success: boolean; aiState: AiState; message?: LiveMessage | null; replyError?: string }>(
    `/api/bizniz/conversations/${encodeURIComponent(conversationId)}`,
    getToken,
    { method: 'PATCH', body: JSON.stringify({ aiPaused }) },
  )
}

export async function sendManualReply(getToken: TokenFn, conversationId: string, text: string) {
  const data = await apiFetch<{ success: boolean; message: LiveMessage }>(
    `/api/bizniz/conversations/${encodeURIComponent(conversationId)}/reply`,
    getToken,
    { method: 'POST', body: JSON.stringify({ text }) },
  )
  return data.message
}

export async function setAutoReplyPaused(getToken: TokenFn, paused: boolean) {
  const data = await apiFetch<{ success: boolean; session: WhatsAppSession }>(
    '/api/bizniz/whatsapp/automation',
    getToken,
    { method: 'POST', body: JSON.stringify({ paused }) },
  )
  return data.session
}

export type LiveClient = {
  id: string
  conversationId: string
  name: string
  phone: string
  initials: string
  platforms: ('whatsapp' | 'instagram' | 'telegram' | 'messenger')[]
  lastPreview: string
  lastMessageAt: string
  firstSeenAt: string
  messageCount: number
  aiState: AiState
}

export type AnswerEntry = {
  id: string
  intent: string
  key: string
  question: string
  answer: string
  status: 'pending' | 'approved' | 'rejected'
  hits: number
  variants: string[]
  updatedAt: string
}

export async function fetchAnswers(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; answers: AnswerEntry[] }>(
    '/api/bizniz/answers',
    getToken,
  )
  return data.answers
}

export async function createAnswer(getToken: TokenFn, question: string, answer: string) {
  return apiFetch<{ success: boolean; id: string }>('/api/bizniz/answers', getToken, {
    method: 'POST',
    body: JSON.stringify({ question, answer }),
  })
}

export async function updateAnswer(
  getToken: TokenFn,
  id: string,
  patch: { answer?: string; status?: AnswerEntry['status'] },
) {
  return apiFetch<{ success: boolean }>(`/api/bizniz/answers/${encodeURIComponent(id)}`, getToken, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export async function deleteAnswer(getToken: TokenFn, id: string) {
  return apiFetch<{ success: boolean }>(`/api/bizniz/answers/${encodeURIComponent(id)}`, getToken, {
    method: 'DELETE',
  })
}

export async function fetchClients(getToken: TokenFn) {
  const data = await apiFetch<{ success: boolean; clients: LiveClient[] }>('/api/bizniz/clients', getToken)
  return data.clients
}

export type BiznizOverview = {
  success: boolean
  userId: string
  whatsapp: {
    session: WhatsAppSession
    linked: boolean
    accountLabel?: string
    autoReplyPaused: boolean
    status: 'active' | 'paused' | 'error' | 'disconnected'
    messagesThisMonth: number
    messageDeltaPct: number
    lastActivityAt: string | null
    clientCount: number
  }
  metrics: {
    avgResponseSec: number | null
    aiReplies: number
    ownerReplies: number
    fallbackReplies: number
    quietChats: number
  }
  setup: {
    whatsappLinked: boolean
    storyReady: boolean
    hasConversations: boolean
  }
  chart: { date: string; label: string; value: number }[]
  recentLogs: {
    id: string
    clientName: string
    initials: string
    platformId: 'whatsapp'
    customerMessage: string
    aiResponse: string
    responder: 'ai' | 'owner' | null
    at: string
    conversationId: string
    aiState: AiState
  }[]
  clients: {
    id: string
    name: string
    initials: string
    lastPreview: string
    lastMessageAt: string
  }[]
}

export async function fetchBiznizOverview(getToken: TokenFn) {
  return apiFetch<BiznizOverview>('/api/bizniz/overview', getToken)
}

export async function sendTrainerMessage(
  getToken: TokenFn,
  message: string,
  history: { role: string; content: string }[],
) {
  return apiFetch<{
    success: boolean
    reply: string
    story: BusinessStory
    saved: boolean
    learned?: LearnedItem[]
    userId: string
  }>('/api/bizniz/trainer/chat', getToken, {
    method: 'POST',
    body: JSON.stringify({ message, history }),
  })
}

/** SSE over fetch (cookies/session via same-origin + Bearer). */
export function subscribeWhatsAppEvents(
  getToken: TokenFn,
  onEvent: (payload: Record<string, unknown> & { type?: string }) => void,
): () => void {
  let aborted = false
  let failures = 0
  const controller = new AbortController()
  const backoff = () =>
    new Promise((r) => setTimeout(r, Math.min(60_000, 2000 * 2 ** Math.min(failures++, 5))))

  void (async () => {
    while (!aborted) {
      try {
        const token = await getToken()
        if (!token || aborted) return

        const res = await fetch(`${API_BASE}/api/bizniz/whatsapp/events`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
          signal: controller.signal,
        })
        if (!res.ok || !res.body) {
          await backoff()
          continue
        }
        failures = 0

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (!aborted) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const chunks = buffer.split('\n\n')
          buffer = chunks.pop() || ''
          for (const chunk of chunks) {
            const line = chunk.split('\n').find((l) => l.startsWith('data: '))
            if (!line) continue
            try {
              onEvent(JSON.parse(line.slice(6)) as Record<string, unknown>)
            } catch {
              /* ignore */
            }
          }
        }
      } catch (err) {
        if (aborted || (err as Error)?.name === 'AbortError') return
        await backoff()
      }
    }
  })()

  return () => {
    aborted = true
    controller.abort()
  }
}
