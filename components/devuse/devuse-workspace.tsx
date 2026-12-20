'use client'

import { useState } from 'react'
import { Bot, PanelLeft, RotateCcw } from 'lucide-react'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'
import { DevuseComposer } from './devuse-composer'
import { DevuseMessageList } from './devuse-message-list'
import { DevuseSidebar } from './devuse-sidebar'
import {
  DEVUSE_MODES,
  devuseCopy,
  type DevuseModeId,
  type DevuseThread,
  type DevuseVariant,
} from './types'

function formatTimeNow(): string {
  const now = new Date()
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function createThread(lang: Lang, index: number, mode: DevuseModeId = 'assistant'): DevuseThread {
  const copy = devuseCopy(lang)
  return {
    id: `thread-${Date.now()}-${index}`,
    title: index === 1 ? copy.sampleThreadTitle : `${copy.newChat} ${index}`,
    mode,
    updatedAt: formatTimeNow(),
    messages: [],
  }
}

export function DevuseWorkspace({
  lang,
  variant,
}: {
  lang: Lang
  variant: DevuseVariant
}) {
  const copy = devuseCopy(lang)
  const isDave = variant === 'dave'

  const [threads, setThreads] = useState<DevuseThread[]>(() => [createThread(lang, 1)])
  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0].id)
  const [draft, setDraft] = useState('')
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false)

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0]

  function handleNewThread() {
    const next = createThread(lang, threads.length + 1, activeThread.mode)
    setThreads((prev) => [next, ...prev])
    setActiveThreadId(next.id)
    setMobileThreadsOpen(false)
  }

  function handleDeleteThread(id: string) {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id)
      if (remaining.length === 0) {
        const fresh = createThread(lang, 1)
        setActiveThreadId(fresh.id)
        return [fresh]
      }
      if (id === activeThreadId) {
        setActiveThreadId(remaining[0].id)
      }
      return remaining
    })
  }

  function handleClearActive() {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id ? { ...t, messages: [], updatedAt: formatTimeNow() } : t,
      ),
    )
  }

  function handleModeChange(mode: DevuseModeId) {
    setThreads((prev) =>
      prev.map((t) => (t.id === activeThread.id ? { ...t, mode } : t)),
    )
  }

  function submitText(text: string) {
    const trimmed = text.trim()
    if (!trimmed) return

    const stamp = formatTimeNow()
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user' as const,
      content: trimmed,
      createdAt: stamp,
    }
    const placeholderMsg = {
      id: `a-${Date.now() + 1}`,
      role: 'assistant' as const,
      content: `${copy.pendingReplyTitle} — ${copy.pendingReplyBody}`,
      createdAt: stamp,
      isPlaceholder: true,
    }

    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== activeThread.id) return t
        const nextTitle =
          t.messages.length === 0
            ? trimmed.length > 32
              ? `${trimmed.slice(0, 32)}…`
              : trimmed
            : t.title
        return {
          ...t,
          title: nextTitle,
          updatedAt: stamp,
          messages: [...t.messages, userMsg, placeholderMsg],
        }
      }),
    )
    setDraft('')
  }

  return (
    <section
      className={cn(
        'flex h-[calc(100dvh-11.5rem)] min-h-[540px] flex-col overflow-hidden rounded-2xl border border-white/[0.08] lg:flex-row',
        isDave ? 'bg-white/[0.02]' : 'bz-glass',
      )}
    >
      <DevuseSidebar
        lang={lang}
        variant={variant}
        threads={threads}
        activeThreadId={activeThread.id}
        onSelectThread={(id) => {
          setActiveThreadId(id)
          setMobileThreadsOpen(false)
        }}
        onNewThread={handleNewThread}
        onDeleteThread={handleDeleteThread}
        openMobile={mobileThreadsOpen}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileThreadsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300 lg:hidden"
            >
              <PanelLeft size={13} />
              <span>{copy.toggleThreads}</span>
            </button>
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border',
                isDave
                  ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                  : 'border-sky-400/30 bg-sky-500/15 text-sky-300',
              )}
            >
              <Bot size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-semibold text-white">
                  {activeThread.title}
                </h2>
                <span
                  className={cn(
                    'rounded-full border px-2 py-0.5 font-mono text-[10px]',
                    isDave
                      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-sky-400/30 bg-sky-500/10 text-sky-200',
                  )}
                >
                  {copy.uiReadyBadge}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                {DEVUSE_MODES[activeThread.mode][lang].hint} · {copy.noBackendNotice}
              </p>
            </div>
          </div>

          {activeThread.messages.length > 0 ? (
            <button
              type="button"
              onClick={handleClearActive}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
            >
              <RotateCcw size={12} />
              <span>{copy.clearChat}</span>
            </button>
          ) : null}
        </header>

        <DevuseMessageList
          lang={lang}
          variant={variant}
          messages={activeThread.messages}
          onPickPrompt={(prompt) => submitText(prompt)}
        />

        <DevuseComposer
          lang={lang}
          variant={variant}
          draft={draft}
          mode={activeThread.mode}
          onDraftChange={setDraft}
          onModeChange={handleModeChange}
          onSend={() => submitText(draft)}
        />
      </div>
    </section>
  )
}
