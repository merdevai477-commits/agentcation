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
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 text-center sm:px-6 sm:py-12">
        <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/25 bg-[#0b1222]/90 shadow-[0_0_40px_rgba(34,211,238,0.24),inset_0_1px_0_rgba(255,255,255,0.14)] sm:mb-5 sm:h-16 sm:w-16">
          <img src="/logo-mark.svg" alt="Devuse" width={32} height={32} className="sm:h-9 sm:w-9" />
        </div>
        <h2 className="bg-gradient-to-r from-white via-cyan-100 to-sky-200 bg-clip-text text-lg font-semibold tracking-tight text-transparent sm:text-xl">
          {copy.welcomeTitle}
        </h2>
        <p className="mt-1.5 max-w-md text-[12px] leading-relaxed text-slate-400 sm:mt-2 sm:text-xs">
          {copy.welcomeBody}
        </p>

        <div className="mt-5 grid w-full max-w-xl gap-2 sm:mt-7 sm:grid-cols-3 sm:gap-2.5">
          {starterPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onPickPrompt(prompt)}
              className="group flex items-start gap-2.5 rounded-2xl border border-white/[0.1] bg-white/[0.035] px-3.5 py-3 text-start text-xs leading-relaxed text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition active:scale-[0.98] hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-white sm:block sm:p-3.5"
            >
              <Sparkles
                size={13}
                className="mt-0.5 shrink-0 text-cyan-400/80 transition group-hover:text-cyan-300 sm:mb-1.5 sm:mt-0"
              />
              <span className="min-w-0 flex-1">{prompt}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 space-y-3.5 overflow-y-auto px-3 py-4 sm:space-y-4 sm:px-6 sm:py-5">
      {messages.map((msg) => {
        const isUser = msg.role === 'user'
        const rs = msg.runState
        return (
          <div
            key={msg.id}
            className={cn('flex items-start gap-2 sm:gap-3', isUser ? 'flex-row-reverse' : 'flex-row')}
          >
            <div
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border sm:h-8 sm:w-8',
                isUser
                  ? 'border-white/15 bg-white/[0.08] text-slate-200'
                  : 'border-cyan-400/25 bg-[#0b1222] shadow-[0_0_14px_rgba(34,211,238,0.16)]',
              )}
            >
              {isUser ? (
                <UserRound size={14} />
              ) : (
                <img src="/logo-mark.svg" alt="Devuse" width={16} height={16} className="sm:h-[18px] sm:w-[18px]" />
              )}
            </div>

            <div
              className={cn(
                'group relative min-w-0 max-w-[88%] rounded-2xl border px-3 py-2.5 text-[13px] leading-relaxed shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:max-w-[78%] sm:px-3.5 sm:text-xs',
                isUser
                  ? isDave
                    ? 'border-cyan-400/30 bg-gradient-to-br from-cyan-500/18 to-blue-600/12 text-white'
                    : 'border-sky-400/35 bg-gradient-to-br from-sky-500/20 to-indigo-600/15 text-white'
                  : msg.isPlaceholder
                    ? 'border-dashed border-white/15 bg-white/[0.02] text-slate-300'
                    : 'border-white/[0.09] bg-white/[0.045] text-slate-100 backdrop-blur-md',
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
                          className="mt-2 max-h-56 w-full rounded-lg border border-white/10 bg-black/40 object-contain"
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
