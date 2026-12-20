'use client'

import { MessageSquarePlus, MessagesSquare, Trash2 } from 'lucide-react'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'
import { DEVUSE_MODES, devuseCopy, type DevuseThread, type DevuseVariant } from './types'

interface DevuseSidebarProps {
  lang: Lang
  variant: DevuseVariant
  threads: DevuseThread[]
  activeThreadId: string
  onSelectThread: (id: string) => void
  onNewThread: () => void
  onDeleteThread: (id: string) => void
  openMobile?: boolean
}

export function DevuseSidebar({
  lang,
  variant,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  openMobile = false,
}: DevuseSidebarProps) {
  const copy = devuseCopy(lang)
  const isDave = variant === 'dave'

  return (
    <aside
      className={cn(
        'flex w-full shrink-0 flex-col border-b border-white/[0.08] p-3 lg:w-64 lg:border-b-0',
        lang === 'ar' ? 'lg:border-l' : 'lg:border-r',
        isDave ? 'bg-black/25' : 'bg-white/[0.02]',
        !openMobile && 'hidden lg:flex',
      )}
    >
      <button
        type="button"
        onClick={onNewThread}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition',
          isDave
            ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            : 'border border-sky-400/30 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25',
        )}
      >
        <MessageSquarePlus size={14} />
        <span>{copy.newChat}</span>
      </button>

      <div className="mt-4 flex items-center justify-between px-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {copy.historyTitle}
        </span>
        <span className="font-mono text-[10px] text-slate-500">{threads.length}</span>
      </div>

      <div className="mt-2 flex-1 space-y-1 overflow-y-auto pr-0.5">
        {threads.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-slate-500">{copy.emptyHistory}</p>
        ) : (
          threads.map((thread) => {
            const active = thread.id === activeThreadId
            const modeLabel = DEVUSE_MODES[thread.mode][lang].label
            return (
              <div
                key={thread.id}
                className={cn(
                  'group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition',
                  active
                    ? isDave
                      ? 'border-white/15 bg-white/[0.07] text-white'
                      : 'border-sky-400/30 bg-sky-500/10 text-white'
                    : 'border-transparent text-slate-400 hover:border-white/[0.08] hover:bg-white/[0.03] hover:text-slate-200',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectThread(thread.id)}
                  className="flex min-w-0 flex-1 items-start gap-2 text-start"
                >
                  <MessagesSquare
                    size={14}
                    className={cn(
                      'mt-0.5 shrink-0',
                      active
                        ? isDave
                          ? 'text-emerald-400'
                          : 'text-sky-400'
                        : 'text-slate-500',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{thread.title}</p>
                    <p className="truncate text-[10px] text-slate-500">
                      {modeLabel} · {thread.messages.length}
                    </p>
                  </div>
                </button>
                {threads.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    aria-label={copy.clearChat}
                    className="rounded-md p-1 text-slate-500 opacity-0 transition hover:bg-white/[0.06] hover:text-rose-300 group-hover:opacity-100"
                  >
                    <Trash2 size={12} />
                  </button>
                ) : null}
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
