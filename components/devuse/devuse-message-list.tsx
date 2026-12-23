'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  ShieldAlert,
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

function LiquidRibbon({ className, flip = false, idSuffix }: { className?: string; flip?: boolean; idSuffix: string }) {
  return (
    <svg
      viewBox="0 0 800 260"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden
      className={cn('pointer-events-none select-none', flip && 'scale-y-[-1]', className)}
    >
      <defs>
        <filter id={`lg-blur-${idSuffix}`} x="-15%" y="-30%" width="130%" height="160%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        <linearGradient id={`lg-fill-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.04" />
          <stop offset="22%" stopColor="#38bdf8" stopOpacity="0.28" />
          <stop offset="50%" stopColor="#c084fc" stopOpacity="0.24" />
          <stop offset="76%" stopColor="#22d3ee" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#818cf8" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id={`lg-fill-inner-${idSuffix}`} x1="100%" y1="0%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.02" />
          <stop offset="35%" stopColor="#e0f2fe" stopOpacity="0.16" />
          <stop offset="65%" stopColor="#ddd6fe" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id={`lg-rim-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.05" />
          <stop offset="25%" stopColor="#f0f9ff" stopOpacity="0.72" />
          <stop offset="52%" stopColor="#e9d5ff" stopOpacity="0.62" />
          <stop offset="78%" stopColor="#67e8f9" stopOpacity="0.68" />
          <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.05" />
        </linearGradient>
      </defs>

      {/* Soft ambient glass aura behind the ribbon */}
      <path
        d="M-60 135 C 95 225, 200 18, 355 44 C 500 68, 590 212, 745 118 C 795 88, 835 76, 865 92 L 865 162 C 800 144, 755 166, 692 188 C 538 242, 462 114, 328 108 C 190 102, 90 245, -60 175 Z"
        fill={`url(#lg-fill-${idSuffix})`}
        filter={`url(#lg-blur-${idSuffix})`}
      />
      {/* Main translucent liquid-glass ribbon */}
      <path
        d="M-50 132 C 95 215, 205 24, 355 48 C 498 70, 588 205, 740 116 C 790 88, 830 78, 860 94 L 860 152 C 798 136, 752 158, 690 178 C 538 228, 460 108, 330 102 C 194 96, 92 232, -50 166 Z"
        fill={`url(#lg-fill-${idSuffix})`}
      />
      {/* Secondary overlapping fold for 3D silk-glass depth */}
      <path
        d="M-50 154 C 110 202, 235 66, 375 76 C 515 86, 605 184, 750 132 C 795 116, 830 108, 860 118 L 860 142 C 798 132, 752 146, 695 162 C 555 202, 472 116, 345 112 C 215 108, 105 216, -50 172 Z"
        fill={`url(#lg-fill-inner-${idSuffix})`}
      />
      {/* Crisp specular white/cyan glass edges */}
      <path
        d="M-50 132 C 95 215, 205 24, 355 48 C 498 70, 588 205, 740 116 C 790 88, 830 78, 860 94"
        stroke={`url(#lg-rim-${idSuffix})`}
        strokeWidth="2.2"
      />
      <path
        d="M-50 166 C 92 232, 194 96, 330 102 C 460 108, 538 228, 690 178 C 752 158, 798 136, 860 152"
        stroke={`url(#lg-rim-${idSuffix})`}
        strokeOpacity="0.65"
        strokeWidth="1.4"
      />
      {/* Soft bokeh light orbs */}
      <circle cx="655" cy="76" r="24" fill="#a78bfa" fillOpacity="0.16" filter={`url(#lg-blur-${idSuffix})`} />
      <circle cx="215" cy="162" r="18" fill="#38bdf8" fillOpacity="0.15" filter={`url(#lg-blur-${idSuffix})`} />
    </svg>
  )
}

export function DevuseMessageList({
  lang,
  variant,
  messages,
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

  if (messages.length === 0) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 py-8">
        {/* Top flowing liquid-glass wave */}
        <LiquidRibbon idSuffix="top" className="absolute inset-x-0 top-[6%] h-44 w-full opacity-95 sm:h-52" />

        {/* Bottom flowing liquid-glass wave */}
        <LiquidRibbon idSuffix="bottom" flip className="absolute inset-x-0 bottom-[1%] h-40 w-full opacity-90 sm:h-48" />

        {/* Center Hero — Glowing Liquid-Glass Logo + Title + Subtitle (NO suggestion cards) */}
        <div className="relative z-10 flex max-w-sm flex-col items-center text-center">
          <div className="relative mb-6 flex h-24 w-24 items-center justify-center">
            <div
              aria-hidden
              className="absolute inset-0 rounded-full bg-gradient-to-br from-cyan-400/30 via-sky-500/20 to-violet-500/35 blur-2xl"
            />
            <img
              src="/logo-mark.svg"
              alt="Devuse"
              width={78}
              height={78}
              className="relative z-10 drop-shadow-[0_0_28px_rgba(56,189,248,0.65)]"
            />
          </div>

          <h2 className="text-[28px] font-bold tracking-tight text-white sm:text-3xl">
            {lang === 'ar' ? 'نبدأ بإيه النهاردة؟' : 'Where should we start?'}
          </h2>

          <p className="mt-2.5 max-w-[290px] text-[14px] leading-relaxed text-slate-400">
            {lang === 'ar'
              ? 'اطلب من Devuse أي مهمة، اتحكم في جهازك، أو ابدأ شغلك'
              : 'Ask Devuse anything, control your PC, or start a workflow'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 lg:py-6">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {messages.map((msg) => {
          const isUser = msg.role === 'user'
          const rs = msg.runState
          if (isUser) {
            return (
              <div key={msg.id} className="flex justify-end">
                <div
                  className={cn(
                    'max-w-[84%] rounded-[22px] rounded-ee-md px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-[0_8px_24px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl',
                    isDave
                      ? 'border border-cyan-400/25 bg-white/[0.08]'
                      : 'border border-sky-400/25 bg-white/[0.09]',
                  )}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
              </div>
            )
          }

          return (
            <div key={msg.id} className="group flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/12 ring-1 ring-cyan-400/30">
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
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 backdrop-blur-md">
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
                      <div className="rounded-2xl border border-white/[0.1] bg-white/[0.04] p-3 backdrop-blur-md">
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {lang === 'ar' ? 'خطة التنفيذ' : 'Plan'}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {rs.plan.map((t, idx) => (
                            <span
                              key={t.id}
                              className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-slate-200"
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
                              className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.09] bg-white/[0.04] px-3.5 py-2.5 text-xs backdrop-blur-md"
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
                      <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-3.5 text-xs backdrop-blur-md">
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
                      <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs backdrop-blur-md">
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
                      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs backdrop-blur-md">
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
                          'rounded-2xl border px-3.5 py-2.5 text-xs backdrop-blur-md',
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
