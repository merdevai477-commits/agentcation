'use client'

import type { FormEvent, KeyboardEvent } from 'react'
import { Monitor, ScanEye, Send, Sparkles, Square } from 'lucide-react'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'
import { DEVUSE_MODES, devuseCopy, type DevuseModeId, type DevuseVariant } from './types'

interface DevuseComposerProps {
  lang: Lang
  variant: DevuseVariant
  draft: string
  mode: DevuseModeId
  isComputerAvailable: boolean
  computerUnavailableReason?: string
  isRunningCommand: boolean
  onDraftChange: (value: string) => void
  onModeChange: (mode: DevuseModeId) => void
  onSend: () => void
  onStop: () => void
  onDescribeScreen: () => void
}

export function DevuseComposer({
  lang,
  variant,
  draft,
  mode,
  isComputerAvailable,
  computerUnavailableReason,
  isRunningCommand,
  onDraftChange,
  onModeChange,
  onSend,
  onStop,
  onDescribeScreen,
}: DevuseComposerProps) {
  const copy = devuseCopy(lang)
  const isDave = variant === 'dave'
  const isComputer = mode === 'computer'
  const blocked = isComputer && !isComputerAvailable
  const canSend = !blocked && !isRunningCommand && draft.trim().length > 0

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSend) return
    onSend()
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (canSend) onSend()
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-white/[0.08] bg-black/20 p-3 sm:p-4"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(DEVUSE_MODES) as DevuseModeId[]).map((modeKey) => {
            const active = mode === modeKey
            const meta = DEVUSE_MODES[modeKey][lang]
            const Icon = modeKey === 'computer' ? Monitor : Sparkles
            return (
              <button
                key={modeKey}
                type="button"
                title={meta.hint}
                onClick={() => onModeChange(modeKey)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                  active
                    ? isDave
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-sky-400/35 bg-sky-500/15 text-sky-100'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-white/15 hover:text-slate-200',
                )}
              >
                <Icon size={11} />
                <span>{meta.label}</span>
              </button>
            )
          })}
        </div>

        {isComputer && isComputerAvailable ? (
          <div className="flex items-center gap-1.5">
            {isRunningCommand ? (
              <button
                type="button"
                onClick={onStop}
                title={copy.stopBtn}
                aria-label={copy.stopBtn}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-400/45 bg-rose-500/20 shadow-[0_0_14px_rgba(244,63,94,0.35)] transition hover:bg-rose-500/35"
              >
                <span className="block h-3 w-3 rounded-[3px] bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onDescribeScreen}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-white/25 hover:text-white"
              >
                <ScanEye size={11} />
                <span>{copy.describeScreenBtn}</span>
              </button>
            )}
          </div>
        ) : null}
      </div>

      {blocked ? (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200">
          {computerUnavailableReason || copy.desktopOnlyError}
        </div>
      ) : (
        <div className="flex items-end gap-2 rounded-2xl border border-white/[0.12] bg-white/[0.04] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition focus-within:border-cyan-400/45 focus-within:shadow-[0_0_0_2px_rgba(34,211,238,0.12)]">
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isComputer ? copy.computerPlaceholder : copy.placeholder}
            className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent px-2.5 py-1.5 text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!canSend}
            className={cn(
              'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
              isComputer
                ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.3)] hover:brightness-110'
                : isDave
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'bg-sky-500 text-slate-950 hover:bg-sky-400',
            )}
          >
            <Send size={13} />
            <span>{copy.send}</span>
          </button>
        </div>
      )}
    </form>
  )
}
