'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  Loader2,
  Monitor,
  ShieldAlert,
  Sparkles,
  Terminal,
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

const PROMPT_ICONS = [Monitor, Layers, Terminal]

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
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-8">
        <div className="w-full max-w-md text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center">
            <img
              src="/logo-mark.svg"
              alt="Devuse"
              width={40}
              height={40}
              className="drop-shadow-[0_0_24px_rgba(34,211,238,0.55)]"
            />
          </div>

          <h2 className="text-[26px] font-medium tracking-tight text-white sm:text-3xl">
            {lang === 'ar' ? 'نبدأ بإيه النهاردة؟' : 'Where should we start?'}
          </h2>

          <div className="mt-8 space-y-1.5 text-start">
            {starterPrompts.map((prompt, idx) => {
              const Icon = mode === 'computer' ? PROMPT_ICONS[idx % PROMPT_ICONS.length]! : Sparkles
              return (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onPickPrompt(prompt)}
                  className="group flex w-full items-center gap-3.5 rounded-2xl px-3.5 py-3 text-[14px] leading-snug text-slate-200 transition active:scale-[0.99] hover:bg-white/[0.06] hover:text-white"
                >
                  <Icon
                    size={17}
                    className="shrink-0 text-cyan-400/85 transition group-hover:text-cyan-300"
                  />
                  <span className="min-w-0 flex-1">{prompt}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 space-y-5 overflow-y-auto px-4 pt-14 pb-4 sm:px-6 lg:py-6">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {messages.map((msg) => {
          const isUser = msg.role === 'user'
          const rs = msg.runState
          if (isUser) {
            return (
              <div key={msg.id} className="flex justify-end">
                <div
                  className={cn(
                    'max-w-[84%] rounded-[22px] rounded-ee-md px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-[0_4px_20px_rgba(0,0,0,0.25)]',
                    isDave
                      ? 'border border-cyan-400/25 bg-[#0e1b2d]'
                      : 'border border-sky-400/25 bg-[#101c33]',
                  )}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
              </div>
            )
          }

          return (
            <div key={msg.id} className="group flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 ring-1 ring-cyan-400/25">
                <img src="/logo-mark.svg" alt="Devuse" width={16} height={16} />
              </div>

              <div className="min-w-0 flex-1 text-[14px] leading-relaxed text-slate-100">
                {msg.content ? (
                  <p
                    className={cn(
                      'whitespace-pre-wrap break-words',
                      msg.isPlaceholder && 'text-slate-400',
                    )}
                  >
                    {msg.content}
                  </p>
                ) : null}

                {rs ? (
                  <div className="mt-1 space-y-2.5">
                    {typeof rs.armingRemainingMs === 'number' && rs.armingRemainingMs > 0 && !rs.result ? (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                        <span className="font-medium">
                          {lang === 'ar'
                            ? `سيبدأ التنفيذ خلال ${Math.ceil(rs.armingRemainingMs / 1000)}…`
                            : `Starting in ${Math.ceil(rs.armingRemainingMs / 1000)}…`}
                        </span>
                        <button
                          type="button"
                          onClick={() => onCancelCommand(rs.commandId)}
                          className="rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                        >
                          {copy.cancelBtn}
                        </button>
                      </div>
                    ) : null}

                    {rs.plan && rs.plan.length > 0 ? (
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {lang === 'ar' ? 'خطة التنفيذ' : 'Plan'}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {rs.plan.map((t, idx) => (
                            <span
                              key={t.id}
                              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-slate-300"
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
                              className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex min-w-0 items-start gap-2.5">
                                {step.status === 'running' ? (
                                  <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin text-cyan-400" />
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
                              <div className="shrink-0 text-end font-mono text-[10px] text-slate-500">
                                <div>{step.elapsedMs}ms</div>
                                {step.strategy ? <div>{step.strategy}</div> : null}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : null}

                    {rs.question && !rs.question.answered ? (
                      <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-3.5 text-xs">
                        <p className="mb-2.5 font-medium text-cyan-100">{rs.question.text}</p>
                        <div className="flex flex-wrap gap-2">
                          {rs.question.options.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => onAnswerQuestion(rs.commandId, opt)}
                              className="rounded-full border border-cyan-400/35 bg-cyan-500/20 px-3 py-1.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/30"
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {rs.confirmation && rs.confirmation.decision === undefined ? (
                      <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs">
                        <div className="mb-2.5 flex items-center gap-2 font-medium text-amber-200">
                          <ShieldAlert size={14} />
                          <span>{rs.confirmation.action}</span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onConfirmAction(rs.commandId, true)}
                            className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                          >
                            {copy.approveBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => onConfirmAction(rs.commandId, false)}
                            className="rounded-full border border-rose-400/40 bg-rose-500/20 px-3.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30"
                          >
                            {copy.rejectBtn}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {rs.describeResult ? (
                      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                        <p className="text-slate-200">{rs.describeResult.text}</p>
                        {rs.describeResult.thumbnailDataUrl ? (
                          <img
                            src={rs.describeResult.thumbnailDataUrl}
                            alt="Screen capture"
                            className="mt-2.5 max-h-60 w-full rounded-xl border border-white/10 bg-black/40 object-contain"
                          />
                        ) : null}
                      </div>
                    ) : null}

                    {rs.result ? (
                      <div
                        className={cn(
                          'rounded-2xl border px-3.5 py-2.5 text-xs',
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
                        title={copy.stopBtn}
                        aria-label={copy.stopBtn}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-400/45 bg-rose-500/20 shadow-[0_0_12px_rgba(244,63,94,0.3)] transition hover:bg-rose-500/35"
                      >
                        <span className="block h-3 w-3 rounded-[3px] bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
                      </button>
                    )}
                  </div>
                ) : null}

                {!msg.isPlaceholder && msg.content ? (
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.id, msg.content)}
                    aria-label={copy.copy}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-slate-500 opacity-0 transition hover:bg-white/[0.06] hover:text-slate-200 group-hover:opacity-100"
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
    </div>
  )
}
