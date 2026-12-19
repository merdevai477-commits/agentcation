'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DAVE_DISPLAY_MODEL } from '@/lib/dave/constants'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileCode2,
  FileText,
  FolderGit2,
  GitPullRequest,
  Loader2,
  MessageSquare,
  Play,
  Radar,
  RefreshCw,
  Rocket,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
} from 'lucide-react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, Panel, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import {
  claimWatchReportNotification,
  claimWatchSummaryNotification,
  daveApi,
  useDaveStatus,
  type DaveRepoLive,
  type RailwayServiceLive,
  type WatchReport,
  type WatchSessionConfig,
  type WatchSessionSummary,
  type WatchSeverity,
} from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { isDesktopApp, sendDesktopNotification } from '@/lib/desktop-bridge'
import { deployLabel, deployTone } from './live-overview'

type Row = RailwayServiceLive & { project: { id: string; name: string } }
type MentorMessage = { role: 'user' | 'assistant'; content: string; inspectedFiles?: string[] }

const DURATION_OPTIONS = [1, 2, 4, 8, 12, 24] as const
const INTERVAL_OPTIONS = [2, 5, 15, 30] as const
const INFRA_SERVICE_RE =
  /\b(postgres|postgresql|pg|redis|valkey|mysql|mariadb|mongo|mongodb|memcached|clickhouse|minio|rabbitmq|kafka)\b/i

function isInfraService(name: string): boolean {
  return INFRA_SERVICE_RE.test(name)
}

function rowKey(row: Row): string {
  return `${row.project.id}:${row.id}`
}

function severityTone(severity: WatchSeverity, hasError: boolean): 'ok' | 'warn' | 'bad' | 'info' {
  if (!hasError) return 'ok'
  if (severity === 'critical' || severity === 'high') return 'bad'
  if (severity === 'medium') return 'warn'
  return 'info'
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

function formatHms(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`
}

function formatMsShort(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${pad2(m)}:${pad2(s)}`
}

function notifyIfError(report: WatchReport | null | undefined) {
  if (!isDesktopApp()) return
  const payload = claimWatchReportNotification(report)
  if (payload) void sendDesktopNotification(payload.title, payload.body, payload.route)
}

function notifyIfSummary(summary: WatchSessionSummary | null | undefined) {
  if (!isDesktopApp()) return
  const payload = claimWatchSummaryNotification(summary)
  if (payload) void sendDesktopNotification(payload.title, payload.body, payload.route)
}

function EditorPromptBox({ prompt, ar }: { prompt: string; ar: boolean }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* ignore clipboard denial */
    }
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-indigo-400/25 bg-[#090c16]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-indigo-500/[0.08] px-3 py-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-indigo-200">
          <Terminal size={12} className="text-indigo-400" />
          {ar ? 'برومبت جاهز لمحرر الكود · Cursor / Antigravity / Copilot' : 'AI Code Editor Prompt · Cursor / Antigravity / Copilot'}
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex items-center gap-1 rounded-md border border-indigo-400/30 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-100 transition hover:bg-indigo-500/30 active:scale-[0.98]"
        >
          {copied ? <Check size={12} className="text-emerald-300" /> : <Copy size={12} />}
          <span>{copied ? (ar ? 'تم النسخ ✓' : 'Copied ✓') : ar ? 'نسخ البرومبت' : 'Copy Prompt'}</span>
        </button>
      </div>
      <pre
        className="dv-mono max-h-56 max-w-full overflow-x-auto overflow-y-auto whitespace-pre-wrap break-words p-3 text-[11px] leading-relaxed text-slate-200"
        dir="ltr"
      >
        {prompt}
      </pre>
    </div>
  )
}

function MentorChatPanel({
  latestReportId,
  ar,
}: {
  latestReportId?: string
  ar: boolean
}) {
  const [messages, setMessages] = useState<MentorMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const quickPrompts = ar
    ? [
        'اشرح لي آخر تقرير ببساطة',
        'فين الملف اللي محتاج أعدّله في الريبو؟',
        'اكتب لي برومبت احترافي لـ Cursor لإصلاح المشكلة',
      ]
    : [
        'Explain the latest report clearly',
        'Which file in the repo should I check first?',
        'Write a concise Cursor prompt to fix or improve this',
      ]

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    const nextHistory = messages.map((m) => ({ role: m.role, content: m.content }))
    setMessages((prev) => [...prev, { role: 'user', content: q }])
    setDraft('')
    setBusy(true)
    setError('')
    try {
      const res = await daveApi.chatWatch({
        question: q,
        reportId: latestReportId,
        history: nextHistory,
      })
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply, inspectedFiles: res.inspectedFiles },
      ])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-w-0 space-y-3 border-t border-white/[0.08] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
          <MessageSquare size={13} className="text-sky-400" />
          {ar ? 'اسأل Dev Doctor (الـ Mentor الذكي)' : 'Ask Dev Doctor (Engineering Mentor)'}
        </h3>
        <span className="text-[11px] text-slate-500">
          {ar ? 'بيفهم التقرير وملفات الريبو' : 'Grounded in reports & repo code'}
        </span>
      </div>

      {/* Quick prompt chips */}
      <div className="flex flex-wrap gap-1.5">
        {quickPrompts.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={busy}
            onClick={() => void send(chip)}
            className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-slate-300 transition hover:border-sky-400/40 hover:bg-sky-500/10 hover:text-sky-100 active:scale-[0.98]"
          >
            {chip}
          </button>
        ))}
      </div>

      {messages.length > 0 ? (
        <div className="max-h-80 space-y-2.5 overflow-y-auto rounded-xl border border-white/[0.07] bg-black/30 p-3">
          {messages.map((m, i) => (
            <div
              key={`${i}-${m.role}`}
              className={`dv-card-in rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'ms-auto max-w-[85%] border border-sky-400/25 bg-sky-500/15 text-sky-100'
                  : 'me-auto max-w-[95%] border border-white/[0.08] bg-white/[0.03] text-slate-200'
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{m.content}</p>
              {m.inspectedFiles && m.inspectedFiles.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.inspectedFiles.map((f) => (
                    <code
                      key={f}
                      className="rounded border border-sky-400/20 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-200"
                    >
                      {f}
                    </code>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {busy ? (
            <div className="inline-flex items-center gap-2 text-xs text-slate-400">
              <Loader2 size={13} className="animate-spin text-sky-400" />
              <span>{ar ? 'جاري التفكير وفحص الكود…' : 'Thinking & checking repo…'}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? <p className="dv-form-error break-words">{error}</p> : null}

      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void send(draft)
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={busy}
          placeholder={
            ar
              ? 'اسأل أي سؤال عن اللوجات، السبب، أو اطلب برومبت لـ Cursor…'
              : 'Ask about the logs, root cause, file path, or request an editor prompt…'
          }
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="dv-btn dv-btn--primary inline-flex shrink-0 items-center gap-1.5 active:scale-[0.98]"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
          <span>{ar ? 'إرسال' : 'Ask'}</span>
        </button>
      </form>
    </div>
  )
}

function LiveScanStepper({ busy, ar }: { busy: 'start' | 'scan'; ar: boolean }) {
  const [stage, setStage] = useState(0)
  const stages = ar
    ? ['1. قراءة لوجات Railway', '2. فحص ملفات GitHub', '3. تحليل الذكاء الاصطناعي']
    : ['1. Reading Railway logs', '2. Inspecting GitHub repo', '3. AI root-cause analysis']

  useEffect(() => {
    setStage(0)
    const t1 = window.setTimeout(() => setStage(1), 1600)
    const t2 = window.setTimeout(() => setStage(2), 3600)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [busy])

  return (
    <div className="dv-card-in space-y-2.5 overflow-hidden rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-2 font-medium text-sky-200">
          <Loader2 size={14} className="animate-spin text-sky-400" />
          {stages[stage]}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-wider text-sky-300/80">
          {ar ? 'جاري الفحص الحي' : 'Live scan running'}
        </span>
      </div>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
        <div className="dv-shimmer-bar h-full w-2/5 rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400" />
      </div>
      <div className="grid grid-cols-3 gap-2 text-[10px]">
        {stages.map((label, i) => (
          <div
            key={label}
            className={`flex items-center gap-1.5 truncate font-medium transition-colors ${
              i < stage ? 'text-emerald-300' : i === stage ? 'text-sky-200' : 'text-slate-500'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                i < stage ? 'bg-emerald-400' : i === stage ? 'bg-sky-400 animate-pulse' : 'bg-white/15'
              }`}
            />
            <span className="truncate">{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function LiveWatchDeck({
  session,
  scanning,
  ar,
  onExpired,
}: {
  session: WatchSessionConfig
  scanning: boolean
  ar: boolean
  onExpired: () => void
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const firedExpiry = useRef(false)

  useEffect(() => {
    firedExpiry.current = false
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [session.startedAt, session.expiresAt])

  const startMs = new Date(session.startedAt).getTime()
  const expiresMs = new Date(session.expiresAt).getTime()
  const totalDurationMs = Math.max(expiresMs - startMs, 1000)
  const remainingMs = Math.max(0, expiresMs - nowMs)
  const progress = Math.min(1, Math.max(0, (nowMs - startMs) / totalDurationMs))
  const elapsedPct = Math.round(progress * 100)

  useEffect(() => {
    if (session.active && remainingMs <= 0 && !firedExpiry.current) {
      firedExpiry.current = true
      onExpired()
    }
  }, [onExpired, remainingMs, session.active])

  const baseScanMs = new Date(session.lastRunAt || session.startedAt).getTime()
  const nextScanMs = baseScanMs + session.intervalMinutes * 60_000 - nowMs

  const currentReports = useMemo(
    () => session.reports.filter((r) => new Date(r.checkedAt).getTime() >= startMs - 5_000),
    [session.reports, startMs],
  )
  const totalScans = currentReports.length
  const errorScans = currentReports.filter((r) => r.hasError).length
  const healthyScans = totalScans - errorScans
  const healthPct = totalScans === 0 ? 100 : Math.round((healthyScans / totalScans) * 100)

  const radius = 47
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * progress

  return (
    <div className="dv-card-in relative overflow-hidden rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.08] via-[#0c1018] to-sky-500/[0.07] p-4 sm:p-5">
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <div className="relative flex h-[112px] w-[112px] shrink-0 items-center justify-center">
          <svg width="112" height="112" viewBox="0 0 112 112" className="-rotate-90">
            <defs>
              <linearGradient id="dvWatchGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#34d399" />
              </linearGradient>
            </defs>
            <circle cx="56" cy="56" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="url(#dvWatchGrad)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 600ms linear' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-[15px] font-bold tracking-tight text-white tabular-nums">
              {formatHms(remainingMs)}
            </span>
            <span className="mt-0.5 font-mono text-[10px] text-emerald-300/90 tabular-nums">
              {elapsedPct}% {ar ? 'منتهي' : 'elapsed'}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-3.5 text-center sm:text-start">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-between">
            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
              <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/10">
                <span className="dv-pulse-ring absolute inset-0 rounded-full bg-emerald-400/30" />
                <Radar size={14} className="dv-radar-sweep relative text-emerald-300" />
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {scanning ? (ar ? 'جاري الفحص الآن' : 'SCANNING NOW') : ar ? 'مراقبة حية' : 'WATCHING LIVE'}
              </span>
              {session.postDeployGuard !== false ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-200">
                  <Rocket size={10} />
                  Post-Deploy Guard
                </span>
              ) : null}
              <span className="truncate text-xs font-medium text-slate-200">
                {session.projectName} / {session.serviceName}
              </span>
              {session.repoFullName ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  <FolderGit2 size={10} />
                  {session.repoFullName}
                </span>
              ) : null}
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-sky-200 tabular-nums">
              <Clock size={12} className="text-sky-400" />
              {nextScanMs <= 0
                ? ar
                  ? 'موعد الفحص الآن…'
                  : 'Scan due now…'
                : ar
                  ? `الفحص التالي خلال ${formatMsShort(nextScanMs)}`
                  : `Next scan in ${formatMsShort(nextScanMs)}`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">{ar ? 'الفحوصات' : 'Total Scans'}</p>
              <p className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">{totalScans}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-emerald-300/70">{ar ? 'سليم' : 'Healthy'}</p>
              <p className="mt-0.5 font-mono text-base font-bold text-emerald-300 tabular-nums">{healthyScans}</p>
            </div>
            <div
              className={`rounded-xl border px-3 py-2 ${
                errorScans > 0 ? 'border-rose-500/30 bg-rose-500/[0.08]' : 'border-white/[0.08] bg-black/30'
              }`}
            >
              <p className={`text-[10px] uppercase tracking-wider ${errorScans > 0 ? 'text-rose-300/80' : 'text-slate-500'}`}>
                {ar ? 'أخطاء' : 'Errors'}
              </p>
              <p className={`mt-0.5 font-mono text-base font-bold tabular-nums ${errorScans > 0 ? 'text-rose-300' : 'text-slate-300'}`}>
                {errorScans}
              </p>
            </div>
            <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.05] px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-sky-300/70">{ar ? 'نسبة الاستقرار' : 'Health Score'}</p>
              <p className="mt-0.5 font-mono text-base font-bold text-sky-200 tabular-nums">{healthPct}%</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function FinalSummaryCard({ summary, ar }: { summary: WatchSessionSummary; ar: boolean }) {
  const accent =
    summary.overallStatus === 'healthy'
      ? 'from-emerald-400 via-teal-400 to-sky-400'
      : summary.overallStatus === 'critical'
        ? 'from-rose-500 via-red-400 to-amber-400'
        : 'from-amber-400 via-orange-400 to-yellow-300'

  const tone: 'ok' | 'warn' | 'bad' =
    summary.overallStatus === 'healthy' ? 'ok' : summary.overallStatus === 'critical' ? 'bad' : 'warn'

  return (
    <section className="dv-card-in relative min-w-0 overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-b from-[#131826] to-[#0b0e16]">
      <div className={`h-1 w-full bg-gradient-to-r ${accent}`} />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                <Sparkles size={11} />
                {summary.reason === 'completed'
                  ? ar
                    ? 'انتهت فترة المراقبة · التقرير النهائي'
                    : 'SESSION COMPLETE · FINAL REPORT'
                  : ar
                    ? 'تم الإيقاف · ملخص الجلسة'
                    : 'STOPPED EARLY · SESSION REPORT'}
              </span>
              <Badge tone={tone}>{summary.overallStatus.toUpperCase()}</Badge>
            </div>
            <h3 className="flex items-center gap-2 break-words text-base font-bold text-white">
              <FileText size={16} className="shrink-0 text-sky-400" />
              <span>{summary.headline}</span>
            </h3>
            <p className="font-mono text-[11px] text-slate-400">
              {summary.projectName} / {summary.serviceName}
              {summary.repoFullName ? ` · ${summary.repoFullName}` : ''} · {formatStamp(summary.startedAt)} →{' '}
              {formatStamp(summary.endedAt)}
            </p>
          </div>
        </div>

        <p className="min-w-0 break-words text-xs leading-relaxed text-slate-200">{summary.executiveSummary}</p>

        <div className="flex flex-wrap gap-2">
          <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-200 tabular-nums">
            {ar ? 'إجمالي الفحوصات:' : 'Total scans:'} <strong>{summary.totalScans}</strong>
          </span>
          <span className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-200 tabular-nums">
            {ar ? 'سليم:' : 'Healthy:'} <strong>{summary.healthyScans}</strong>
          </span>
          <span
            className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] tabular-nums ${
              summary.errorScans > 0
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300'
            }`}
          >
            {ar ? 'أخطاء:' : 'Errors:'} <strong>{summary.errorScans}</strong>
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {summary.highlights.length > 0 ? (
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-black/30 p-3.5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sky-300">
                {ar ? 'أبرز ما شاهده الوكيل' : 'Key Highlights'}
              </p>
              <ul className="space-y-1.5 text-xs text-slate-300">
                {summary.highlights.map((item, i) => (
                  <li key={`${i}-${item.slice(0, 20)}`} className="flex items-start gap-2 break-words">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                    <span className="min-w-0">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {summary.recommendations.length > 0 ? (
            <div className="min-w-0 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                <ShieldCheck size={13} />
                {ar ? 'التوصيات والخطوات القادمة' : 'Recommendations'}
              </p>
              <ul className="space-y-1.5 text-xs text-emerald-100/90">
                {summary.recommendations.map((item, i) => (
                  <li key={`${i}-${item.slice(0, 20)}`} className="flex items-start gap-2 break-words">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    <span className="min-w-0">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {summary.editorPrompt ? <EditorPromptBox prompt={summary.editorPrompt} ar={ar} /> : null}
      </div>
    </section>
  )
}

function WatchReportCard({ report, ar }: { report: WatchReport; ar: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [drafted, setDrafted] = useState(false)
  const [draftError, setDraftError] = useState('')
  const canToggle = report.quotedLogs.length > 2

  async function draftPr() {
    if (!report.incidentId || drafting) return
    setDrafting(true)
    setDraftError('')
    try {
      await daveApi.investigate(report.incidentId)
      setDrafted(true)
    } catch (err) {
      setDraftError((err as Error).message)
    } finally {
      setDrafting(false)
    }
  }

  return (
    <article className="dv-card-in min-w-0 max-w-full space-y-3 overflow-hidden rounded-xl border border-white/[0.08] bg-black/30 p-4 transition-colors hover:border-white/[0.15]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={severityTone(report.severity, report.hasError)}>
              {report.hasError ? `${report.severity.toUpperCase()} · ${report.errorType}` : ar ? 'سليم · Healthy' : 'Healthy'}
            </Badge>
            {report.trigger === 'post_deploy' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                <Rocket size={10} />
                Post-Deploy
              </span>
            ) : null}
            <span className="min-w-0 break-words text-[11px] text-slate-400">
              {report.projectName} / {report.serviceName}
            </span>
            {report.repoFullName ? (
              <span className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                <FolderGit2 size={10} className="shrink-0" />
                <span className="truncate">{report.repoFullName}</span>
              </span>
            ) : null}
          </div>
          <h4 className="flex min-w-0 items-start gap-1.5 break-words text-sm font-semibold text-white">
            {report.hasError ? (
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
            ) : (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" />
            )}
            <span className="min-w-0 break-words">{report.title}</span>
          </h4>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-slate-500">{formatStamp(report.checkedAt)}</span>
      </div>

      {report.hasError && report.rootCause ? (
        <div className="min-w-0 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-3">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
            {ar ? 'السبب الجذري للخطأ' : 'Root cause'}
          </p>
          <p className="min-w-0 break-words text-xs leading-relaxed text-amber-100/90">{report.rootCause}</p>
        </div>
      ) : null}

      {report.summary ? (
        <p className="min-w-0 break-words text-xs leading-relaxed text-slate-300">{report.summary}</p>
      ) : null}

      {report.inspectedFiles.length > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <FileCode2 size={12} />
            {ar ? 'ملفات تم فحصها:' : 'Inspected:'}
          </span>
          {report.inspectedFiles.map((file) => (
            <code
              key={file}
              className="max-w-full break-all rounded border border-sky-400/20 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-200"
            >
              {file}
            </code>
          ))}
        </div>
      ) : null}

      {report.quotedLogs.length > 0 ? (
        <div className="space-y-1.5">
          <pre
            className={`dv-mono max-w-full overflow-x-auto overflow-y-auto whitespace-pre-wrap break-words text-[11px] ${
              expanded ? 'max-h-72' : 'max-h-24'
            }`}
            dir="ltr"
          >
            {(expanded ? report.quotedLogs : report.quotedLogs.slice(0, 2)).join('\n')}
          </pre>
          {canToggle ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 transition hover:text-sky-200 active:scale-[0.98]"
            >
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              <span>
                {expanded
                  ? ar
                    ? 'إخفاء باقي السطور'
                    : 'Show less'
                  : ar
                    ? `عرض كل السطور (${report.quotedLogs.length})`
                    : `Show all ${report.quotedLogs.length} lines`}
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {report.suggestedFix ? (
        <div className="min-w-0 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
            {ar ? 'الحل المقترح' : 'Suggested fix'}
          </p>
          <p className="min-w-0 break-words whitespace-pre-wrap text-xs leading-relaxed text-emerald-100/90">
            {report.suggestedFix}
          </p>
        </div>
      ) : null}

      {report.hasError && report.editorPrompt ? <EditorPromptBox prompt={report.editorPrompt} ar={ar} /> : null}

      {draftError ? <p className="dv-form-error break-words">{draftError}</p> : null}

      {report.hasError && report.incidentId ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {drafted ? (
            <Link
              href="/dashboard/approvals"
              className="dv-btn dv-btn--primary inline-flex items-center gap-1.5 text-xs active:scale-[0.98]"
            >
              <GitPullRequest size={13} />
              <span>
                {ar ? 'بدأ التحليل — افتح موافقات الـ PRs ←' : 'PR investigation started — check PR Approvals →'}
              </span>
            </Link>
          ) : (
            <button
              type="button"
              disabled={drafting}
              onClick={() => void draftPr()}
              className="dv-btn dv-btn--primary inline-flex items-center gap-1.5 text-xs active:scale-[0.98]"
            >
              {drafting ? <Loader2 size={13} className="animate-spin" /> : <GitPullRequest size={13} />}
              <span>{ar ? 'تحقيق وتجهيز PR تلقائي' : 'Investigate & Draft PR'}</span>
            </button>
          )}
          <Link href={`/dashboard/incidents/${report.incidentId}`} className="dv-btn dv-btn--ghost text-xs active:scale-[0.98]">
            {ar ? 'فتح التقرير والحادث ←' : 'Open incident & report →'}
          </Link>
        </div>
      ) : null}
    </article>
  )
}

function WatchAgentPanel({
  row,
  rows,
  selectedKey,
  onSelectRow,
  repos,
  model,
}: {
  row: Row
  rows: Row[]
  selectedKey: string
  onSelectRow: (key: string) => void
  repos: DaveRepoLive[]
  model: string
}) {
  const { lang } = useBiznizLang()
  const ar = lang === 'ar'
  const [session, setSession] = useState<WatchSessionConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [durationHours, setDurationHours] = useState<number>(4)
  const [intervalMinutes, setIntervalMinutes] = useState<number>(5)
  const [postDeployGuard, setPostDeployGuard] = useState<boolean>(true)
  const [repoId, setRepoId] = useState<string>(() => repos.find((r) => r.enabled)?.id ?? repos[0]?.id ?? '')
  const [busy, setBusy] = useState<'start' | 'scan' | 'stop' | null>(null)
  const [error, setError] = useState('')

  const fetchWatchState = async () => {
    try {
      const res = await daveApi.getWatch()
      setSession(res.session)
      if (res.session?.finalSummary) notifyIfSummary(res.session.finalSummary)
      return res.session
    } catch {
      return null
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await daveApi.getWatch()
        if (!cancelled) {
          setSession(res.session)
          if (res.session) {
            setDurationHours(res.session.durationHours)
            setIntervalMinutes(res.session.intervalMinutes)
            setPostDeployGuard(res.session.postDeployGuard !== false)
            if (res.session.repoId) setRepoId(res.session.repoId)
          }
        }
      } catch {
        /* ignore on initial load */
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    const timer = window.setInterval(() => void fetchWatchState(), 30_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!repoId && repos.length > 0) {
      setRepoId(repos.find((r) => r.enabled)?.id ?? repos[0]!.id)
    }
  }, [repoId, repos])

  async function handleStart() {
    if (!row.deploymentId) return
    setBusy('start')
    setError('')
    try {
      const res = await daveApi.startWatch({
        durationHours,
        intervalMinutes,
        postDeployGuard,
        deploymentId: row.deploymentId,
        serviceName: row.name,
        projectName: row.project.name,
        repoId: repoId || null,
      })
      setSession(res.session)
      notifyIfError(res.latestReport)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function handleScan() {
    setBusy('scan')
    setError('')
    try {
      const res = await daveApi.scanWatch()
      setSession(res.session)
      notifyIfError(res.latestReport)
      if (res.session.finalSummary) notifyIfSummary(res.session.finalSummary)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function handleStop() {
    setBusy('stop')
    setError('')
    try {
      const res = await daveApi.stopWatch()
      setSession(res.session)
      if (res.session?.finalSummary) notifyIfSummary(res.session.finalSummary)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const active = Boolean(session?.active)
  const targetMismatch = Boolean(active && session && session.deploymentId !== row.deploymentId)

  return (
    <Panel title={ar ? 'المراقبة التلقائية وتقارير الأخطاء (Dev Doctor Watch)' : 'Autonomous Watch & Error Reports'}>
      <div className="min-w-0 space-y-4">
        <p className="dv-form-hint min-w-0 break-words">
          {ar
            ? `حدّد السيرفس والريبو ومدة عمل الوكيل؛ هيراقب اللوجات، يكتب تقرير لكل خطأ مع السبب الجذري وبرومبت جاهز لمحرر الكود، ويجهّز PR أو يناقشك في الشات. الوكيل: ${model}`
            : `Pick the Railway service, repo, duration, and interval. Dev Doctor monitors logs + repo files, writes error reports with root cause and copy-paste AI code editor prompts, drafts PRs, and chats with you as a mentor. Agent: ${model}`}
        </p>

        {active && session ? (
          <LiveWatchDeck
            session={session}
            scanning={busy === 'start' || busy === 'scan'}
            ar={ar}
            onExpired={() => void fetchWatchState()}
          />
        ) : null}

        {busy === 'start' || busy === 'scan' ? <LiveScanStepper busy={busy} ar={ar} /> : null}

        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <label htmlFor="watch-service-select" className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">
              {ar ? 'السيرفس المستهدفة (Railway)' : 'Service to watch (Railway)'}
            </label>
            <select
              id="watch-service-select"
              value={selectedKey}
              disabled={busy !== null || rows.length === 0}
              onChange={(e) => onSelectRow(e.target.value)}
              className="w-full min-w-0 truncate rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-slate-200 focus:border-sky-400/50 focus:outline-none"
            >
              {rows.map((item) => {
                const kind = isInfraService(item.name) ? (ar ? 'قاعدة بيانات/كاش' : 'DB / Cache') : ar ? 'تطبيق' : 'App'
                return (
                  <option key={rowKey(item)} value={rowKey(item)}>
                    {item.name} ({kind}) — {item.project.name}
                  </option>
                )
              })}
            </select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <label htmlFor="watch-repo-select" className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">
              {ar ? 'ريبو GitHub للفحص' : 'Repository to inspect'}
            </label>
            <select
              id="watch-repo-select"
              value={repoId}
              disabled={busy !== null || repos.length === 0}
              onChange={(e) => setRepoId(e.target.value)}
              className="w-full min-w-0 truncate rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-slate-200 focus:border-sky-400/50 focus:outline-none"
            >
              {repos.length === 0 ? (
                <option value="">{ar ? 'لا يوجد ريبو مربوط' : 'No repository connected'}</option>
              ) : (
                repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName} ({r.defaultBranch})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">
              {ar ? 'مدة التشغيل (ساعات)' : 'Duration (hours)'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_OPTIONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setDurationHours(h)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition active:scale-[0.98] ${
                    durationHours === h
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">
              {ar ? 'الفحص كل' : 'Check interval'}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {INTERVAL_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setIntervalMinutes(m)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition active:scale-[0.98] ${
                    intervalMinutes === m
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {m}m
                </button>
              ))}
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setPostDeployGuard((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-[0.98] ${
                  postDeployGuard
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                }`}
              >
                <Rocket size={12} />
                <span>{ar ? 'فحص بعد Deploy' : 'Post-Deploy Guard'}</span>
              </button>
            </div>
          </div>
        </div>

        {targetMismatch && session ? (
          <p className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
            {ar
              ? `الوكيل حاليًا يراقب ${session.serviceName}. اضغط "التبديل ومراقبة ${row.name}" لنقل المراقبة إليه.`
              : `Currently watching ${session.serviceName}. Click "Switch & watch ${row.name}" to monitor the selected service instead.`}
          </p>
        ) : null}

        <div className="dv-actions flex-wrap">
          <button
            type="button"
            className="dv-btn dv-btn--primary inline-flex items-center gap-1.5 active:scale-[0.98]"
            disabled={!row.deploymentId || busy !== null}
            onClick={() => void handleStart()}
          >
            {busy === 'start' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            <span>
              {busy === 'start'
                ? ar
                  ? 'جاري التشغيل والفحص…'
                  : 'Starting & scanning…'
                : targetMismatch
                  ? ar
                    ? `التبديل ومراقبة ${row.name} (${durationHours}h)`
                    : `Switch & watch ${row.name} (${durationHours}h)`
                  : active
                    ? ar
                      ? 'إعادة تشغيل بالمدة الجديدة'
                      : 'Restart watch'
                    : ar
                      ? `تشغيل الوكيل على ${row.name} (${durationHours}h)`
                      : `Start Agent on ${row.name} (${durationHours}h)`}
            </span>
          </button>

          {session ? (
            <button
              type="button"
              className="dv-btn dv-btn--ghost inline-flex items-center gap-1.5 active:scale-[0.98]"
              disabled={busy !== null}
              onClick={() => void handleScan()}
            >
              {busy === 'scan' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>{busy === 'scan' ? (ar ? 'جاري الفحص…' : 'Scanning…') : ar ? 'فحص الآن' : 'Scan now'}</span>
            </button>
          ) : null}

          {active ? (
            <button
              type="button"
              className="dv-btn dv-btn--ghost inline-flex items-center gap-1.5 text-rose-300 active:scale-[0.98]"
              disabled={busy !== null}
              onClick={() => void handleStop()}
            >
              {busy === 'stop' ? <Loader2 size={14} className="animate-spin" /> : <Square size={12} />}
              <span>{ar ? 'إيقاف وكتابة الملخص' : 'Stop & summarize'}</span>
            </button>
          ) : null}
        </div>

        {error ? <p className="dv-form-error break-words">{error}</p> : null}
        {session?.lastError && !error ? <p className="dv-form-error break-words">{session.lastError}</p> : null}

        {session?.finalSummary ? <FinalSummaryCard summary={session.finalSummary} ar={ar} /> : null}

        <div className="min-w-0 space-y-3 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
              <Radar size={13} className="text-sky-400" />
              {ar ? 'التقارير المكتوبة' : 'Watch reports'}
            </h3>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">{session?.reports.length ?? 0}</span>
          </div>

          {loading ? (
            <p className="dv-form-hint">{ar ? 'جاري تحميل التقارير…' : 'Loading reports…'}</p>
          ) : !session?.reports.length ? (
            <p className="dv-form-hint">
              {ar
                ? 'لا توجد تقارير بعد. اضغط تشغيل الوكيل ليبدأ فحص اللوجات والريبو وكتابة التقارير.'
                : 'No reports yet. Click Start Agent to run the first log + repo analysis.'}
            </p>
          ) : (
            <div className="min-w-0 space-y-3">
              {session.reports.map((report) => (
                <WatchReportCard key={report.id} report={report} ar={ar} />
              ))}
            </div>
          )}
        </div>

        <MentorChatPanel latestReportId={session?.reports[0]?.id} ar={ar} />
      </div>
    </Panel>
  )
}

function LogReview({ row, model }: { row: Row; model: string }) {
  const { lang } = useBiznizLang()
  const ar = lang === 'ar'
  const b = liveCopy(lang).board
  const [lines, setLines] = useState<{ message: string }[] | null>(null)
  const [summary, setSummary] = useState('')
  const [busy, setBusy] = useState<'logs' | 'agent' | null>(null)
  const [error, setError] = useState('')

  async function readLogs() {
    if (!row.deploymentId) return
    setBusy('logs')
    setError('')
    try {
      const data = await daveApi.railwayLogs(row.deploymentId)
      setLines(data.lines)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function ask() {
    if (!row.deploymentId) return
    setBusy('agent')
    setError('')
    try {
      const data = await daveApi.askLogs({
        deploymentId: row.deploymentId,
        serviceName: row.name,
        projectName: row.project.name,
      })
      setSummary(data.summary)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel title={`${b.logs} · ${row.project.name} / ${row.name}`}>
      <p className="dv-form-hint">
        {b.model}: {model} · {isInfraService(row.name) ? (ar ? 'قاعدة بيانات/كاش' : 'DB / Cache') : ar ? 'تطبيق' : 'App'}
      </p>
      <div className="dv-actions flex-wrap">
        <button type="button" className="dv-btn dv-btn--ghost active:scale-[0.98]" disabled={!row.deploymentId || busy !== null} onClick={() => void readLogs()}>
          {busy === 'logs' ? b.asking : b.readLogs}
        </button>
        <button type="button" className="dv-btn dv-btn--primary active:scale-[0.98]" disabled={!row.deploymentId || busy !== null} onClick={() => void ask()}>
          {busy === 'agent' ? b.asking : b.askAgent}
        </button>
      </div>
      {!row.deploymentId ? <p className="dv-form-hint">{b.noDeployment}</p> : null}
      {error ? <p className="dv-form-error break-words">{error}</p> : null}
      {summary ? <p className="dv-prose whitespace-pre-wrap break-words">{summary}</p> : null}
      {lines && lines.length === 0 ? <p className="dv-form-hint">{b.logsEmpty}</p> : null}
      {lines && lines.length > 0 ? (
        <pre className="dv-mono max-h-96 max-w-full overflow-x-auto overflow-y-auto whitespace-pre-wrap break-words text-[11px]" dir="ltr">
          {lines.map((line) => line.message).join('\n')}
        </pre>
      ) : null}
    </Panel>
  )
}

export function LiveMonitoringPage() {
  const { lang } = useBiznizLang()
  const ar = lang === 'ar'
  const t = liveCopy(lang)
  const b = t.board
  const { projectId } = useDoctorWorkspace()
  const { data, loading, error } = useDaveStatus()
  const [picked, setPicked] = useState<string | null>(null)

  const rows = useMemo(() => {
    const all = (data?.railway?.projects ?? [])
      .filter((project) => projectId === 'all' || project.id === projectId)
      .flatMap((project) => project.services.map((service) => ({ ...service, project })))
    const apps = all.filter((r) => !isInfraService(r.name))
    const infra = all.filter((r) => isInfraService(r.name))
    return [...apps, ...infra]
  }, [data, projectId])

  const defaultRow =
    rows.find((row) => row.deploymentId && !isInfraService(row.name)) ??
    rows.find((row) => row.deploymentId) ??
    rows[0]
  const selected = rows.find((row) => rowKey(row) === picked) ?? defaultRow
  const selectedKey = selected ? rowKey(selected) : ''

  return (
    <DoctorPage title={b.monitoringTitle} subtitle={b.monitoringSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : rows.length === 0 ? (
        <StateBlock
          title={b.monitoringTitle}
          body={b.noDeploys}
          action={
            <Link href="/dashboard/integrations" className="dv-btn dv-btn--ghost">
              {b.connect}
            </Link>
          }
        />
      ) : (
        <div className="dv-stack min-w-0">
          <ul className="dv-int-list min-w-0">
            {rows.map((row) => {
              const key = rowKey(row)
              const isSelected = key === selectedKey
              const infra = isInfraService(row.name)
              return (
                <li
                  key={key}
                  className={`dv-int-row min-w-0 flex-wrap ${isSelected ? 'border-sky-400/50 bg-sky-500/[0.08]' : ''}`}
                >
                  <div className="dv-int-copy min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="truncate">{row.name}</strong>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                          infra
                            ? 'border-white/10 bg-white/[0.04] text-slate-400'
                            : 'border-sky-400/30 bg-sky-500/15 text-sky-200'
                        }`}
                      >
                        {infra ? 'DB / Cache' : ar ? 'تطبيق · App' : 'App'}
                      </span>
                    </div>
                    <span className="truncate">
                      {row.project.name}
                      {row.environment ? ` · ${row.environment}` : ''}
                      {row.deploymentAt ? ` · ${formatStamp(row.deploymentAt)}` : ''}
                    </span>
                  </div>
                  <Badge tone={deployTone(row.deploymentStatus)}>{deployLabel(row.deploymentStatus, b)}</Badge>
                  <button
                    type="button"
                    className={`dv-btn active:scale-[0.98] ${isSelected ? 'dv-btn--primary' : 'dv-btn--ghost'}`}
                    onClick={() => setPicked(key)}
                  >
                    {isSelected ? (ar ? 'مُختار' : 'Selected') : ar ? 'اختيار' : 'Select'}
                  </button>
                </li>
              )
            })}
          </ul>
          {selected ? (
            <>
              <WatchAgentPanel
                row={selected}
                rows={rows}
                selectedKey={selectedKey}
                onSelectRow={(k) => setPicked(k)}
                repos={data?.repos ?? []}
                model={data?.daveModel || DAVE_DISPLAY_MODEL}
              />
              <LogReview
                key={selectedKey}
                row={selected}
                model={data?.daveModel || DAVE_DISPLAY_MODEL}
              />
            </>
          ) : null}
        </div>
      )}
    </DoctorPage>
  )
}
