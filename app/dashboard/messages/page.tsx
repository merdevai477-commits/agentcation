'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@clerk/nextjs'
import { Bot, Loader2, Send, UserRound } from 'lucide-react'
import {
  fetchLiveConversations,
  sendManualReply,
  setConversationAi,
  type LiveConversation,
} from '@/lib/bizniz/api'
import { platformLabel } from '@/lib/bizniz/platforms'
import { useBizEvents } from '@/lib/bizniz/use-biz-events'
import { useLiveOverview } from '@/lib/bizniz/use-live-overview'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { MotionIn } from '@/components/bizniz/motion-in'
import { PlatformIcon } from '@/components/bizniz/platform-icon'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'
import { cn } from '@/lib/utils'

function MessagesInner() {
  const params = useSearchParams()
  const { getToken, isSignedIn } = useAuth()
  const { t, lang, ago } = useBizCopy()
  const { data: overview } = useLiveOverview()

  const [q, setQ] = useState('')
  const [channel, setChannel] = useState<'all' | 'needs_human' | 'whatsapp' | 'instagram' | 'messenger'>('all')
  const [threads, setThreads] = useState<LiveConversation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState(params.get('c') || '')
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(params.get('c')))
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [togglingAi, setTogglingAi] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const tokenFn = useCallback(() => getToken(), [getToken])

  const load = useCallback(async () => {
    if (!isSignedIn) {
      setLoading(false)
      return
    }
    try {
      setThreads(await fetchLiveConversations(tokenFn, 'all'))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [isSignedIn, tokenFn])

  useEffect(() => {
    void load()
    // Safety net in case the live event stream drops.
    const timer = setInterval(() => void load(), 60000)
    return () => clearInterval(timer)
  }, [load])

  useBizEvents((type) => {
    if (type === 'message') void load()
  })

  const needsHumanCount = useMemo(
    () =>
      threads.filter(
        (c) => c.aiState === 'human' || c.aiState === 'chat_paused' || c.messages.some((m) => m.isFallback),
      ).length,
    [threads],
  )

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return threads.filter((c) => {
      if (channel === 'needs_human') {
        const needs =
          c.aiState === 'human' || c.aiState === 'chat_paused' || c.messages.some((m) => m.isFallback)
        if (!needs) return false
      } else if (channel !== 'all' && c.platformId !== channel) {
        return false
      }
      if (!needle) return true
      return `${c.clientName} ${c.phone} ${c.preview} ${c.messages.map((m) => m.text).join(' ')}`
        .toLowerCase()
        .includes(needle)
    })
  }, [channel, q, threads])

  const selected = list.find((c) => c.id === selectedId) || list[0]
  const shown = !selected
    ? []
    : selected.messages.length
      ? selected.messages
      : selected.preview
        ? [
            {
              id: `${selected.id}-preview`,
              role: 'customer' as const,
              senderLabel: selected.clientName,
              text: selected.preview,
              at: selected.updatedAt,
              isFallback: false,
            },
          ]
        : []
  const lastMessageId = shown[shown.length - 1]?.id

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [selected?.id, lastMessageId])

  const agentPaused = overview?.whatsapp.autoReplyPaused ?? false
  const waLive = overview?.whatsapp.session.live ?? true
  const metaThread = selected?.platformId === 'instagram' || selected?.platformId === 'messenger'
  const canSend = metaThread || waLive

  async function send() {
    const text = draft.trim()
    if (!selected || !text || sending) return
    setSending(true)
    setError('')
    try {
      const message = await sendManualReply(tokenFn, selected.id, text)
      setDraft('')
      setThreads((prev) =>
        prev.map((c) =>
          c.id === selected.id
            ? {
                ...c,
                aiState: c.aiState === 'chat_paused' ? c.aiState : 'human',
                preview: text,
                messages: [...c.messages, { ...message, senderLabel: t.you }],
              }
            : c,
        ),
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  async function toggleAi(aiPaused: boolean) {
    if (!selected) return
    setTogglingAi(true)
    setError('')
    try {
      const result = await setConversationAi(tokenFn, selected.id, aiPaused)
      if (result.replyError) setError(result.replyError)
      setThreads((prev) =>
        prev.map((c) =>
          c.id === selected.id
            ? {
                ...c,
                aiState: result.aiState,
                humanUntil: null,
                preview: result.message?.text || c.preview,
                messages: result.message ? [...c.messages, result.message] : c.messages,
              }
            : c,
        ),
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTogglingAi(false)
    }
  }

  const aiNote = !selected
    ? ''
    : agentPaused
      ? t.agentPausedNote
      : selected.aiState === 'chat_paused'
        ? t.chatPausedNote
        : selected.aiState === 'human' && selected.humanUntil
          ? t.humanNote(
              new Date(selected.humanUntil).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
                hour: 'numeric',
                minute: '2-digit',
              }),
            )
          : t.aiOnNote

  return (
    <>
      <MotionIn>
        <BiznizTopbar title={t.messagesTitle} subtitle={t.messagesSub} showNewAutomation={false} />
      </MotionIn>

      <MotionIn delay={50} className="mb-4 flex flex-wrap gap-1.5">
        {(['all', 'needs_human', 'whatsapp', 'instagram', 'messenger'] as const).map((id) => (
          <button
            key={id}
            type="button"
            className={cn('bz-pill inline-flex items-center gap-1.5', channel === id && 'is-active')}
            onClick={() => setChannel(id)}
          >
            <span>
              {id === 'all'
                ? lang === 'ar'
                  ? 'الكل'
                  : 'All'
                : id === 'needs_human'
                  ? lang === 'ar'
                    ? 'محتاج رد بشري'
                    : 'Needs human'
                  : platformLabel(id)}
            </span>
            {id === 'needs_human' && needsHumanCount > 0 ? (
              <span className="inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-amber-400/20 px-1.5 py-0.2 text-[10px] font-bold text-amber-300">
                {needsHumanCount}
              </span>
            ) : null}
          </button>
        ))}
      </MotionIn>

      {error ? (
        <p className="mb-3 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          {error}
        </p>
      ) : null}

      <MotionIn delay={90} className={cn('bz-inbox', mobileShowThread && 'is-thread')}>
        <div className="bz-inbox__list bz-glass">
          <input
            className="bz-inbox__search"
            placeholder={t.searchMessages}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul className="flex-1 overflow-y-auto p-2">
            {list.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={cn('bz-msg-row w-full', selected?.id === c.id && 'bg-white/[0.04]')}
                  onClick={() => {
                    setSelectedId(c.id)
                    setMobileShowThread(true)
                  }}
                >
                  <span className="bz-avatar bz-avatar--sm">{c.initials}</span>
                  <div className="min-w-0 flex-1 text-start">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm text-white">{c.clientName}</span>
                      <PlatformIcon id={c.platformId} size={12} />
                      {c.aiState !== 'on' ? (
                        <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] text-amber-200">
                          {c.aiState === 'human' ? t.you : t.aiState.chat_paused}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-slate-500">{c.preview}</p>
                  </div>
                  <span className="text-[10px] text-slate-600">{ago(c.updatedAt)}</span>
                </button>
              </li>
            ))}
            {loading ? (
              <li className="flex items-center justify-center gap-2 px-3 py-10 text-sm text-slate-500">
                <Loader2 size={14} className="animate-spin" /> {t.loading}
              </li>
            ) : list.length === 0 ? (
              <li className="px-3 py-10 text-center text-sm text-slate-500">{t.noChats}</li>
            ) : null}
          </ul>
        </div>

        <div className="bz-inbox__thread bz-glass flex flex-col">
          {selected ? (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-white/8 px-4 py-3">
                <button type="button" className="bz-inbox__back" onClick={() => setMobileShowThread(false)}>
                  {t.back}
                </button>
                <span className="bz-avatar">{selected.initials}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-white">{selected.clientName}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-500">
                    <PlatformIcon id={selected.platformId} size={12} />
                    {platformLabel(selected.platformId)}
                    {selected.phone ? (
                      <>
                        {' '}
                        · <span dir="ltr">{selected.phone}</span>
                      </>
                    ) : null}
                  </p>
                </div>
                {selected.aiState === 'on' ? (
                  <button
                    type="button"
                    className="bz-btn bz-btn--ghost"
                    disabled={togglingAi}
                    onClick={() => void toggleAi(true)}
                  >
                    {togglingAi ? <Loader2 size={13} className="animate-spin" /> : <UserRound size={13} />}
                    {t.pauseAiChat}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="bz-btn bz-btn--ghost"
                    disabled={togglingAi}
                    onClick={() => void toggleAi(false)}
                  >
                    {togglingAi ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />}
                    {t.resumeAiChat}
                  </button>
                )}
              </div>

              <div ref={scrollRef} className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                {shown.map((m, i) => (
                  <div
                    key={m.id}
                    className={cn(
                      'bz-bubble',
                      m.role === 'customer' && 'bz-bubble--customer',
                      m.role === 'ai' && 'bz-bubble--ai',
                      m.role === 'owner' && 'bz-bubble--owner',
                    )}
                    style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
                  >
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wide opacity-70">
                      {m.role === 'ai' ? t.aiAgent : m.role === 'owner' ? t.you : m.senderLabel}
                      {m.isFallback ? (
                        <span className="ms-1.5 rounded bg-rose-500/25 px-1 text-[9px] normal-case text-rose-100">
                          {t.fallbackTag}
                        </span>
                      ) : null}
                    </p>
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    <p className="mt-1 text-[10px] opacity-60">{ago(m.at)}</p>
                  </div>
                ))}
              </div>

              <p
                className={cn(
                  'border-t border-white/8 px-4 py-2 text-xs',
                  selected.aiState === 'on' ? 'text-slate-500' : 'bg-amber-500/10 text-amber-100',
                )}
              >
                {aiNote}
              </p>

              <form
                className="bz-composer"
                onSubmit={(e) => {
                  e.preventDefault()
                  void send()
                }}
              >
                <textarea
                  rows={1}
                  value={draft}
                  placeholder={
                    metaThread
                      ? lang === 'ar'
                        ? 'اكتب رد — هيتبعت من الصفحة المربوطة'
                        : 'Write a reply — it sends from the connected page'
                      : waLive
                        ? t.composerPlaceholder
                        : t.connectWaEmpty
                  }
                  disabled={!canSend}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void send()
                    }
                  }}
                />
                <button
                  type="submit"
                  className="bz-btn bz-btn--primary"
                  disabled={!draft.trim() || sending || !canSend}
                  aria-label={t.send}
                >
                  {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} className="rtl:-scale-x-100" />}
                  <span className="hidden sm:inline">{sending ? t.sending : t.send}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="grid flex-1 place-items-center text-sm text-slate-500">
              {loading ? t.loading : t.pickChat}
            </div>
          )}
        </div>
      </MotionIn>
    </>
  )
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">…</p>}>
      <MessagesInner />
    </Suspense>
  )
}
