'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  ShieldAlert,
  Sparkles,
  Square,
  UserRound,
  XCircle,
} from 'lucide-react'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'
import {
  devuseCopy,
  formatOutcomeMessage,
  type DevuseMessage,
  type DevuseModeId,
  type DevuseVariant,
} from './types'

interface DevuseMessageListProps {
  lang: Lang
  variant: DevuseVariant
  mode: DevuseModeId
  messages: DevuseMessage[]
  onPickPrompt: (prompt: string) => void
  onCancelCommand: (id: string) => void
  onAnswerQuestion: (id: string, value: string) => void
  onConfirmAction: (id: string, approved: boolean) => void
}

export function DevuseMessageList({
  lang,
  variant,
  mode,
  messages,
  onPickPrompt,
  onCancelCommand,
  onAnswerQuestion,
  onConfirmAction,
}: DevuseMessageListProps) {
  const copy = devuseCopy(lang)
  const isDave = variant === 'dave'
  const endRef = useRef<HTMLDivElement>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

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

  const starterPrompts = mode === 'computer' ? copy.computerPrompts : copy.prompts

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
          {starterPrompts.map((prompt) => (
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
        const rs = msg.runState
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
                'group relative max-w-[85%] rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed sm:max-w-[78%]',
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

              {msg.content ? (
                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
              ) : null}

              {rs ? (
                <div className="mt-2 space-y-2.5">
                  {typeof rs.armingRemainingMs === 'number' && rs.armingRemainingMs > 0 && !rs.result ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-amber-200">
                      <span className="font-medium">
                        {lang === 'ar'
                          ? `سيبدأ التنفيذ خلال ${Math.ceil(rs.armingRemainingMs / 1000)}…`
                          : `Starting in ${Math.ceil(rs.armingRemainingMs / 1000)}…`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCancelCommand(rs.commandId)}
                        className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                      >
                        {copy.cancelBtn}
                      </button>
                    </div>
                  ) : null}

                  {rs.plan && rs.plan.length > 0 ? (
                    <div className="rounded-xl border border-white/[0.08] bg-black/25 p-2.5">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {lang === 'ar' ? 'خطة التنفيذ' : 'Plan'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {rs.plan.map((t, idx) => (
                          <span
                            key={t.id}
                            className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300"
                          >
                            {idx + 1}. {t.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {rs.steps.length > 0 ? (
                    <div className="space-y-1.5">
                      {rs.steps.map((step) => {
                        const verifiedGreen = Boolean(
                          step.outcome?.launched && step.outcome?.foreground && step.outcome?.ready,
                        )
                        const outcomeText = formatOutcomeMessage(step.outcome, lang)
                        return (
                          <div
                            key={`${step.taskId}-${step.stepIndex}`}
                            className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-start gap-2">
                              {step.status === 'running' ? (
                                <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin text-sky-400" />
                              ) : step.status === 'done' && (verifiedGreen || !step.outcome) ? (
                                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" />
                              ) : step.status === 'done' ? (
                                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
                              ) : (
                                <XCircle size={14} className="mt-0.5 shrink-0 text-rose-400" />
                              )}
                              <div className="min-w-0">
                                <p className="font-medium text-slate-100">{step.label}</p>
                                {outcomeText ? (
                                  <p className="text-[11px] text-slate-400">{outcomeText}</p>
                                ) : null}
                              </div>
                            </div>
                            <div className="shrink-0 text-end font-mono text-[10px] text-slate-400">
                              <div>{step.elapsedMs}ms</div>
                              {step.strategy ? <div>{step.strategy}</div> : null}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : null}

                  {rs.question && !rs.question.answered ? (
                    <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3">
                      <p className="mb-2 font-medium text-sky-100">{rs.question.text}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {rs.question.options.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => onAnswerQuestion(rs.commandId, opt)}
                            className="rounded-lg border border-sky-400/35 bg-sky-500/20 px-2.5 py-1 text-[11px] font-medium text-sky-100 hover:bg-sky-500/30"
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {rs.confirmation && rs.confirmation.decision === undefined ? (
                    <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3">
                      <div className="mb-2 flex items-center gap-2 font-medium text-amber-200">
                        <ShieldAlert size={14} />
                        <span>{rs.confirmation.action}</span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => onConfirmAction(rs.commandId, true)}
                          className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                        >
                          {copy.approveBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => onConfirmAction(rs.commandId, false)}
                          className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                        >
                          {copy.rejectBtn}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {rs.describeResult ? (
                    <div className="rounded-xl border border-white/10 bg-black/25 p-2.5">
                      <p className="text-slate-200">{rs.describeResult.text}</p>
                      {rs.describeResult.thumbnailDataUrl ? (
                        <img
                          src={rs.describeResult.thumbnailDataUrl}
                          alt="Screen capture"
                          className="mt-2 max-h-48 rounded-lg border border-white/10 object-contain"
                        />
                      ) : null}
                    </div>
                  ) : null}

                  {rs.result ? (
                    <div
                      className={cn(
                        'rounded-xl border px-3 py-2 text-xs',
                        rs.result.ok
                          ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                          : 'border-rose-400/30 bg-rose-500/10 text-rose-200',
                      )}
                    >
                      {rs.result.summary}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onCancelCommand(rs.commandId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25"
                    >
                      <Square size={10} />
                      <span>{copy.stopBtn}</span>
                    </button>
                  )}
                </div>
              ) : null}

              {!msg.isPlaceholder && msg.content ? (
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
