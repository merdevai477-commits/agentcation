'use client'

import { useEffect, useRef, useState } from 'react'
import { Bot, Check, Copy, Sparkles, UserRound } from 'lucide-react'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'
import { devuseCopy, type DevuseMessage, type DevuseVariant } from './types'

interface DevuseMessageListProps {
  lang: Lang
  variant: DevuseVariant
  messages: DevuseMessage[]
  onPickPrompt: (prompt: string) => void
}

export function DevuseMessageList({
  lang,
  variant,
  messages,
  onPickPrompt,
}: DevuseMessageListProps) {
  const copy = devuseCopy(lang)
  const isDave = variant === 'dave'
  const endRef = useRef<HTMLDivElement>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr))
      }, 1600)
    } catch {
      /* ignore clipboard error */
    }
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
        <div
          className={cn(
            'mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border',
            isDave
              ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
              : 'border-sky-400/30 bg-sky-500/15 text-sky-300',
          )}
        >
          <Sparkles size={22} />
        </div>
        <h2 className="text-lg font-semibold text-white">{copy.welcomeTitle}</h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
          {copy.welcomeBody}
        </p>

        <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-3">
          {copy.prompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onPickPrompt(prompt)}
              className={cn(
                'rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-start text-xs leading-relaxed text-slate-300 transition',
                isDave
                  ? 'hover:border-emerald-400/30 hover:bg-emerald-500/10 hover:text-white'
                  : 'hover:border-sky-400/35 hover:bg-sky-500/10 hover:text-white',
              )}
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
      {messages.map((msg) => {
        const isUser = msg.role === 'user'
        return (
          <div
            key={msg.id}
            className={cn('flex items-start gap-3', isUser ? 'flex-row-reverse' : 'flex-row')}
          >
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border',
                isUser
                  ? 'border-white/15 bg-white/[0.08] text-slate-200'
                  : isDave
                    ? 'border-emerald-400/25 bg-emerald-500/15 text-emerald-300'
                    : 'border-sky-400/30 bg-sky-500/15 text-sky-300',
              )}
            >
              {isUser ? <UserRound size={15} /> : <Bot size={15} />}
            </div>

            <div
              className={cn(
                'group relative max-w-[82%] rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed sm:max-w-[75%]',
                isUser
                  ? isDave
                    ? 'border-emerald-400/25 bg-emerald-500/10 text-slate-100'
                    : 'border-sky-400/30 bg-sky-500/15 text-white'
                  : msg.isPlaceholder
                    ? 'border-dashed border-white/15 bg-white/[0.02] text-slate-300'
                    : 'border-white/[0.08] bg-white/[0.04] text-slate-200',
              )}
            >
              <div className="mb-1 flex items-center justify-between gap-4 text-[10px] text-slate-400">
                <span className="font-medium">{isUser ? copy.you : copy.agent}</span>
                <span>{msg.createdAt}</span>
              </div>

              <p className="whitespace-pre-wrap break-words">{msg.content}</p>

              {!msg.isPlaceholder ? (
                <button
                  type="button"
                  onClick={() => handleCopy(msg.id, msg.content)}
                  aria-label={copy.copy}
                  className="mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-slate-400 opacity-0 transition hover:bg-white/[0.06] hover:text-slate-200 group-hover:opacity-100"
                >
                  {copiedId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedId === msg.id ? copy.copied : copy.copy}</span>
                </button>
              ) : null}
            </div>
          </div>
        )
      })}
      <div ref={endRef} />
    </div>
  )
}
