'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCode2,
  FolderGit2,
  Loader2,
  Play,
  Radar,
  RefreshCw,
  Square,
} from 'lucide-react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, Panel, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import {
  claimWatchReportNotification,
  daveApi,
  useDaveStatus,
  type DaveRepoLive,
  type RailwayServiceLive,
  type WatchReport,
  type WatchSessionConfig,
  type WatchSeverity,
} from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { isDesktopApp, sendDesktopNotification } from '@/lib/desktop-bridge'
import { deployLabel, deployTone } from './live-overview'

type Row = RailwayServiceLive & { project: { id: string; name: string } }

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

function formatRemaining(expiresAt: string, ar: boolean): string {
  const ms = new Date(expiresAt).getTime() - Date.now()
  if (ms <= 0) return ar ? 'منتهي' : 'Expired'
  const totalMin = Math.ceil(ms / 60_000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return ar ? `متبقي ${m} د` : `${m}m left`
  if (m === 0) return ar ? `متبقي ${h} س` : `${h}h left`
  return ar ? `متبقي ${h} س ${m} د` : `${h}h ${m}m left`
}

function notifyIfError(report: WatchReport | null | undefined) {
  if (!isDesktopApp()) return
  const payload = claimWatchReportNotification(report)
  if (payload) void sendDesktopNotification(payload.title, payload.body, payload.route)
}

function WatchReportCard({ report, ar }: { report: WatchReport; ar: boolean }) {
  return (
    <article className="min-w-0 max-w-full space-y-3 overflow-hidden rounded-xl border border-white/[0.08] bg-black/30 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={severityTone(report.severity, report.hasError)}>
              {report.hasError ? `${report.severity.toUpperCase()} · ${report.errorType}` : ar ? 'سليم · Healthy' : 'Healthy'}
            </Badge>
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
        <pre
          className="dv-mono max-h-40 max-w-full overflow-x-auto overflow-y-auto whitespace-pre-wrap break-words text-[11px]"
          dir="ltr"
        >
          {report.quotedLogs.join('\n')}
        </pre>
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

      {report.incidentId ? (
        <div className="flex items-center justify-end">
          <Link href={`/dashboard/incidents/${report.incidentId}`} className="dv-btn dv-btn--ghost text-xs">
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
  const [repoId, setRepoId] = useState<string>(() => repos.find((r) => r.enabled)?.id ?? repos[0]?.id ?? '')
  const [busy, setBusy] = useState<'start' | 'scan' | 'stop' | null>(null)
  const [error, setError] = useState('')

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
    const timer = window.setInterval(() => void load(), 30_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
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
            ? `حدّد السيرفس والريبو ومدة عمل الوكيل ومعدل الفحص؛ هيقرأ لوجات Railway وملفات الريبو على GitHub، يكتب تقرير لكل خطأ، ويبعتلك إشعار ديسكتوب فوري بنوع الخطأ وتفاصيله. الموديل: ${model}`
            : `Pick the Railway service, repo, run duration, and check interval. The agent reads runtime logs and inspects GitHub files, writes structured reports, and sends desktop alerts with error type and details. Model: ${model}`}
        </p>

        {/* Active session status banner */}
        {active && session ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
              <strong className="font-semibold">{ar ? 'الوكيل يعمل الآن' : 'Agent watching'}</strong>
              <span className="min-w-0 break-words text-emerald-200/80">
                {session.projectName} / {session.serviceName}
                {session.repoFullName ? ` · ${session.repoFullName}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-emerald-200">
              <span className="inline-flex items-center gap-1">
                <Clock size={12} />
                {formatRemaining(session.expiresAt, ar)}
              </span>
              <span>{ar ? `كل ${session.intervalMinutes} د` : `Every ${session.intervalMinutes}m`}</span>
              {session.lastRunAt ? (
                <span>
                  {ar ? 'آخر فحص:' : 'Last scan:'} {formatStamp(session.lastRunAt)}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Controls — responsive 2-col grid so nothing clips on laptop/Electron widths */}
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
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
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
            <div className="flex flex-wrap gap-1.5">
              {INTERVAL_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setIntervalMinutes(m)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                    intervalMinutes === m
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {m}m
                </button>
              ))}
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

        {/* Action Buttons */}
        <div className="dv-actions flex-wrap">
          <button
            type="button"
            className="dv-btn dv-btn--primary inline-flex items-center gap-1.5"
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
              className="dv-btn dv-btn--ghost inline-flex items-center gap-1.5"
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
              className="dv-btn dv-btn--ghost inline-flex items-center gap-1.5 text-rose-300"
              disabled={busy !== null}
              onClick={() => void handleStop()}
            >
              {busy === 'stop' ? <Loader2 size={14} className="animate-spin" /> : <Square size={12} />}
              <span>{ar ? 'إيقاف' : 'Stop'}</span>
            </button>
          ) : null}
        </div>

        {error ? <p className="dv-form-error break-words">{error}</p> : null}
        {session?.lastError && !error ? <p className="dv-form-error break-words">{session.lastError}</p> : null}

        {/* Reports feed */}
        <div className="min-w-0 space-y-3 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
              <Radar size={13} className="text-sky-400" />
              {ar ? 'التقارير المكتوبة' : 'Watch reports'}
            </h3>
            <span className="font-mono text-[11px] text-slate-500">{session?.reports.length ?? 0}</span>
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
        <button type="button" className="dv-btn dv-btn--ghost" disabled={!row.deploymentId || busy !== null} onClick={() => void readLogs()}>
          {busy === 'logs' ? b.asking : b.readLogs}
        </button>
        <button type="button" className="dv-btn dv-btn--primary" disabled={!row.deploymentId || busy !== null} onClick={() => void ask()}>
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

  // Put real app services (e.g. 90Plus-app) before databases/caches (Postgres, Redis)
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
                        {infra ? (ar ? 'DB / Cache' : 'DB / Cache') : ar ? 'تطبيق · App' : 'App'}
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
                    className={`dv-btn ${isSelected ? 'dv-btn--primary' : 'dv-btn--ghost'}`}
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
                model={data?.daveModel || 'amazon/ergo-1.0'}
              />
              <LogReview
                key={selectedKey}
                row={selected}
                model={data?.daveModel || 'amazon/ergo-1.0'}
              />
            </>
          ) : null}
        </div>
      )}
    </DoctorPage>
  )
}
