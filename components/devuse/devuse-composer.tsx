'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
  ArrowUp,
  Loader2,
  Mic,
  Monitor,
  Plus,
  ScanEye,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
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
  isWaitingForAnswer?: boolean
  onDraftChange: (value: string) => void
  onModeChange: (mode: DevuseModeId) => void
  onSend: () => void
  onStop: () => void
  onDescribeScreen: () => void
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Failed to read audio'))
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(blob)
  })
}

export function DevuseComposer({
  lang,
  variant,
  draft,
  mode,
  isComputerAvailable,
  computerUnavailableReason,
  isRunningCommand,
  isWaitingForAnswer = false,
  onDraftChange,
  onModeChange,
  onSend,
  onStop,
  onDescribeScreen,
}: DevuseComposerProps) {
  const copy = devuseCopy(lang)
  const isAr = lang === 'ar'
  const isDave = variant === 'dave'
  const isComputer = mode === 'computer'
  const blocked = isComputer && !isComputerAvailable
  const canSend = !blocked && (!isRunningCommand || isWaitingForAnswer) && draft.trim().length > 0

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])

  const [actionsOpen, setActionsOpen] = useState(false)
  const [voiceState, setVoiceState] = useState<'idle' | 'recording' | 'transcribing'>('idle')
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [voiceError, setVoiceError] = useState<string | null>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [draft])

  useEffect(() => {
    if (voiceState !== 'recording') {
      setRecordSeconds(0)
      return
    }
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [voiceState])

  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop()
        streamRef.current?.getTracks().forEach((t) => t.stop())
      } catch {
        /* ignore cleanup */
      }
    }
  }, [])

  function stopMediaTracks() {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    recorderRef.current = null
  }

  async function startVoiceRecording() {
    setVoiceError(null)
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError(
        isAr
          ? 'التسجيل الصوتي غير مدعوم في هذا المتصفح.'
          : 'Voice recording is not supported in this browser.',
      )
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : ''
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream)

      chunksRef.current = []
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }
      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm'
        const chunks = chunksRef.current
        chunksRef.current = []
        stopMediaTracks()

        if (chunks.length === 0) {
          setVoiceState('idle')
          return
        }

        setVoiceState('transcribing')
        try {
          const blob = new Blob(chunks, { type: mimeType })
          const audioBase64 = await blobToBase64(blob)
          const res = await fetch('/api/devuse/voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType,
              locale: isAr ? 'ar-EG' : 'en-US',
            }),
          })
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            text?: string
            error?: string
          }
          if (!res.ok || !data.ok) {
            if (data.error === 'voice_unconfigured') {
              setVoiceError(
                isAr
                  ? 'أضف مفتاح GEMINI_API_KEY على السيرفر لتفعيل الأوامر الصوتية.'
                  : 'Add GEMINI_API_KEY on the server to enable voice commands.',
              )
            } else if (data.error === 'rate_limited') {
              setVoiceError(isAr ? 'تم تجاوز الحد المؤقت للصوت، جرّب بعد لحظة.' : 'Rate limit reached, try again shortly.')
            } else {
              setVoiceError(isAr ? 'تعذر تحويل الصوت إلى نص، جرّب تاني.' : 'Could not transcribe audio, please retry.')
            }
            setVoiceState('idle')
            return
          }

          const transcript = (data.text ?? '').trim()
          if (transcript) {
            onDraftChange(draft.trim() ? `${draft.trim()} ${transcript}` : transcript)
            window.setTimeout(() => textareaRef.current?.focus(), 40)
          } else {
            setVoiceError(isAr ? 'لم يتم سماع كلام واضح.' : 'No clear speech detected.')
          }
        } catch {
          setVoiceError(isAr ? 'فشل الاتصال بخدمة الصوت.' : 'Failed to reach voice service.')
        } finally {
          setVoiceState('idle')
        }
      }

      recorderRef.current = recorder
      recorder.start()
      setVoiceState('recording')
    } catch {
      stopMediaTracks()
      setVoiceState('idle')
      setVoiceError(
        isAr
          ? 'يرجى السماح بصلاحية الميكروفون لاستخدام الأوامر الصوتية.'
          : 'Please allow microphone access to use voice commands.',
      )
    }
  }

  function finishVoiceRecording() {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop()
    }
  }

  function cancelVoiceRecording() {
    chunksRef.current = []
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.onstop = () => {
        stopMediaTracks()
        setVoiceState('idle')
      }
      recorderRef.current.stop()
    } else {
      stopMediaTracks()
      setVoiceState('idle')
    }
  }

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

  const formattedTimer = `${Math.floor(recordSeconds / 60)}:${String(recordSeconds % 60).padStart(2, '0')}`

  return (
    <form
      onSubmit={handleSubmit}
      className="relative z-20 px-3.5 pt-2 pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5"
    >
      <div className="mx-auto w-full max-w-2xl">
        {/* Gemini-style centered segmented pill above composer */}
        <div className="mb-3 flex items-center justify-center gap-1.5">
          <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#0b1322]/90 p-1 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => onModeChange('assistant')}
              className={cn(
                'rounded-full px-4 py-1.5 text-[12px] font-medium transition',
                !isComputer
                  ? 'bg-white/[0.14] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200',
              )}
            >
              {isAr ? 'شات' : 'Chat'}
            </button>
            <button
              type="button"
              onClick={() => onModeChange('computer')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium transition',
                isComputer
                  ? 'bg-gradient-to-r from-cyan-500/25 to-blue-500/25 text-cyan-100 ring-1 ring-cyan-400/40 shadow-[0_0_16px_rgba(34,211,238,0.2)]'
                  : 'text-slate-400 hover:text-slate-200',
              )}
            >
              <Monitor size={12} />
              <span>{isAr ? 'الكمبيوتر' : 'Computer'}</span>
            </button>
          </div>
        </div>

        {voiceError ? (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/12 px-3.5 py-2 text-xs text-rose-200">
            <span>{voiceError}</span>
            <button
              type="button"
              onClick={() => setVoiceError(null)}
              className="rounded-full p-1 text-rose-300 hover:bg-rose-500/20"
            >
              <X size={13} />
            </button>
          </div>
        ) : null}

        {blocked ? (
          <div className="rounded-[26px] border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-center text-xs leading-relaxed text-amber-200">
            {computerUnavailableReason || copy.desktopOnlyError}
          </div>
        ) : (
          <div className="relative">
            {/* Quick Actions Popover (+ button) */}
            {actionsOpen ? (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setActionsOpen(false)} />
                <div className="absolute bottom-full start-0 z-40 mb-2 w-60 rounded-2xl border border-white/12 bg-[#0b1220]/98 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
                  {isComputer && isComputerAvailable && !isRunningCommand ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false)
                        onDescribeScreen()
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-xs font-medium text-cyan-100 transition hover:bg-cyan-500/15"
                    >
                      <ScanEye size={15} className="text-cyan-300" />
                      <span>{copy.describeScreenBtn}</span>
                    </button>
                  ) : null}
                  <div className="my-1 border-t border-white/[0.06]" />
                  {(Object.keys(DEVUSE_MODES) as DevuseModeId[]).map((modeKey) => {
                    const active = mode === modeKey
                    const meta = DEVUSE_MODES[modeKey][lang]
                    const Icon = modeKey === 'computer' ? Monitor : Sparkles
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => {
                          onModeChange(modeKey)
                          setActionsOpen(false)
                        }}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs transition',
                          active
                            ? 'bg-white/[0.1] font-medium text-white'
                            : 'text-slate-300 hover:bg-white/[0.06]',
                        )}
                      >
                        <Icon size={14} className={active ? 'text-cyan-300' : 'text-slate-400'} />
                        <span>{meta.label}</span>
                      </button>
                    )
                  })}
                </div>
              </>
            ) : null}

            {/* Gemini-style floating pill composer */}
            <div className="flex items-center gap-1.5 rounded-[28px] border border-white/[0.1] bg-[#0e1624]/95 px-2.5 py-2 shadow-[0_10px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.07)] transition focus-within:border-cyan-400/45 focus-within:shadow-[0_10px_40px_rgba(0,0,0,0.6),0_0_0_1px_rgba(34,211,238,0.2)]">
              <button
                type="button"
                onClick={() => setActionsOpen((v) => !v)}
                aria-label={isAr ? 'خيارات سريعة' : 'Quick actions'}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              >
                <Plus size={20} className={cn('transition-transform', actionsOpen && 'rotate-45')} />
              </button>

              {voiceState === 'recording' ? (
                <div className="flex flex-1 items-center gap-2.5 px-2 py-2">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.9)]" />
                  <span className="text-[14px] font-medium text-white">
                    {isAr ? 'جاري التسجيل…' : 'Listening…'}
                  </span>
                  <span className="font-mono text-xs text-cyan-300">{formattedTimer}</span>
                </div>
              ) : voiceState === 'transcribing' ? (
                <div className="flex flex-1 items-center gap-2.5 px-2 py-2 text-slate-300">
                  <Loader2 size={16} className="animate-spin text-cyan-400" />
                  <span className="text-[14px]">
                    {isAr ? 'جاري فهم الصوت بـ Gemini…' : 'Transcribing with Gemini…'}
                  </span>
                </div>
              ) : (
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={draft}
                  onChange={(e) => onDraftChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    isWaitingForAnswer
                      ? isAr
                        ? 'اكتب ردك هنا…'
                        : 'Type your reply…'
                      : isAr
                        ? 'اطلب من Devuse…'
                        : 'Ask Devuse'
                  }
                  className="max-h-28 flex-1 resize-none bg-transparent px-1.5 py-2 text-[15px] leading-6 text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              )}

              {/* Right controls: Stop / Recording Finish+Cancel / Send / Voice Mic */}
              {isRunningCommand && !isWaitingForAnswer ? (
                <button
                  type="button"
                  onClick={onStop}
                  title={copy.stopBtn}
                  aria-label={copy.stopBtn}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-rose-400/45 bg-rose-500/20 shadow-[0_0_16px_rgba(244,63,94,0.35)] transition hover:bg-rose-500/35"
                >
                  <span className="block h-3.5 w-3.5 rounded-[3px] bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
                </button>
              ) : voiceState === 'recording' ? (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={cancelVoiceRecording}
                    aria-label={copy.cancelBtn}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-white/[0.08] hover:text-white"
                  >
                    <X size={17} />
                  </button>
                  <button
                    type="button"
                    onClick={finishVoiceRecording}
                    aria-label={isAr ? 'إنهاء التسجيل' : 'Finish recording'}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.45)] transition active:scale-95"
                  >
                    <Square size={14} fill="currentColor" />
                  </button>
                </div>
              ) : voiceState === 'transcribing' ? (
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-cyan-300">
                  <Loader2 size={17} className="animate-spin" />
                </div>
              ) : draft.trim().length > 0 ? (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label={copy.send}
                  className={cn(
                    'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40',
                    isComputer
                      ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.35)] hover:brightness-110'
                      : isDave
                        ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                        : 'bg-sky-400 text-slate-950 hover:bg-sky-300',
                  )}
                >
                  <ArrowUp size={18} strokeWidth={2.5} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startVoiceRecording()}
                  title={isAr ? 'أمر صوتي (Gemini)' : 'Voice command (Gemini)'}
                  aria-label={isAr ? 'أمر صوتي' : 'Voice command'}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-cyan-500/15 hover:text-cyan-300 active:scale-95"
                >
                  <Mic size={19} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </form>
  )
}
