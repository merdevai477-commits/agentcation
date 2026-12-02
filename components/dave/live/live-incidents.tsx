'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, Meter, MissingRecord, Panel, severityTone, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import { daveApi, useDaveQuery, type LiveIncident, type LiveIncidentDetail } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { DiffView } from './diff-view'

const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const

export function liveSeverityTone(severity: string) {
  return severityTone((SEVERITIES as readonly string[]).includes(severity) ? (severity as (typeof SEVERITIES)[number]) : 'low')
}

export function liveStatusTone(status: string) {
  if (status === 'resolved' || status === 'fix_prepared') return 'ok' as const
  if (status === 'awaiting_approval') return 'violet' as const
  if (status === 'needs_human') return 'warn' as const
  if (status === 'investigating') return 'info' as const
  return 'neutral' as const
}

const isBusy = (i: Pick<LiveIncident, 'status'> | null) => i?.status === 'investigating' || i?.status === 'detected'

export function LiveIncidentsPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const { data, loading, error } = useDaveQuery(daveApi.incidents, [], (rows) =>
    rows?.some((r) => isBusy(r)) ? 5000 : 30_000,
  )

  return (
    <DoctorPage title={t.incidents.title} subtitle={t.incidents.sub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : !data?.length ? (
        <StateBlock
          title={t.incidents.empty}
          body={t.incidents.emptyBody}
          action={
            <Link href="/dashboard/integrations" className="dv-btn dv-btn--ghost">
              {t.connections.title}
            </Link>
          }
        />
      ) : (
        <div className="dv-table-wrap">
          <table className="dv-table">
            <thead>
              <tr>
                <th>{t.incidents.cols.incident}</th>
                <th>{t.incidents.cols.severity}</th>
                <th>{t.incidents.cols.repo}</th>
                <th>{t.incidents.cols.status}</th>
                <th>{t.incidents.cols.events}</th>
                <th>{t.incidents.cols.when}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((incident) => (
                <tr key={incident.id}>
                  <td data-label={t.incidents.cols.incident}>
                    <Link href={`/dashboard/incidents/${incident.id}`}>{incident.title}</Link>
                    {incident.culprit ? <div className="dv-mono text-xs text-slate-500">{incident.culprit}</div> : null}
                  </td>
                  <td data-label={t.incidents.cols.severity}>
                    <Badge tone={liveSeverityTone(incident.severity)}>{incident.severity}</Badge>
                  </td>
                  <td data-label={t.incidents.cols.repo} className="dv-mono">
                    {incident.repo?.fullName ?? <span className="text-slate-500">{t.incidents.unmapped}</span>}
                  </td>
                  <td data-label={t.incidents.cols.status}>
                    <Badge tone={liveStatusTone(incident.status)}>{t.status[incident.status] ?? incident.status}</Badge>
                  </td>
                  <td data-label={t.incidents.cols.events}>
                    {incident.eventCount} / {incident.userCount}
                  </td>
                  <td data-label={t.incidents.cols.when}>{formatStamp(incident.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DoctorPage>
  )
}

export function LiveIncidentDetailPage({ incidentId }: { incidentId: string }) {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const { pushToast } = useDoctorWorkspace()
  const [busy, setBusy] = useState(false)
  const { data: incident, loading, error, refresh } = useDaveQuery<LiveIncidentDetail>(
    () => daveApi.incident(incidentId),
    [incidentId],
    (d) => (isBusy(d) ? 4000 : null),
  )

  if (loading && !incident) {
    return (
      <DoctorPage title={t.incidents.title} subtitle="">
        <LoadingState />
      </DoctorPage>
    )
  }
  if (!incident) {
    return (
      <DoctorPage title={t.incidents.title} subtitle={error ?? ''}>
        <MissingRecord href="/dashboard/incidents" label={t.detail.back} />
      </DoctorPage>
    )
  }

  const proposal = incident.proposals[0]
  const frames = incident.evidence.frames ?? []
  const canRerun = !isBusy(incident) && incident.status !== 'fix_prepared'

  async function rerun() {
    setBusy(true)
    try {
      await daveApi.investigate(incidentId)
      pushToast(t.detail.rerunStarted)
      await refresh()
    } catch (err) {
      pushToast((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <DoctorPage title={incident.title} subtitle={[incident.repo?.fullName, incident.environment].filter(Boolean).join(' · ')}>
      <div className="dv-actions">
        <Link href="/dashboard/incidents" className="dv-btn dv-btn--ghost">
          {t.detail.back}
        </Link>
        {incident.permalink ? (
          <a href={incident.permalink} target="_blank" rel="noreferrer" className="dv-btn dv-btn--ghost">
            {t.detail.openSentry}
          </a>
        ) : null}
        {canRerun ? (
          <button type="button" className="dv-btn dv-btn--ghost" disabled={busy} onClick={() => void rerun()}>
            {t.detail.rerun}
          </button>
        ) : null}
        <Badge tone={liveSeverityTone(incident.severity)}>{incident.severity}</Badge>
        <Badge tone={liveStatusTone(incident.status)}>{t.status[incident.status] ?? incident.status}</Badge>
      </div>

      <Panel title={t.detail.rootCause}>
        <p className="dv-prose">{incident.rootCause || t.detail.noRootCause}</p>
        {incident.confidence != null ? <Meter label={t.detail.confidence} value={incident.confidence} max={100} /> : null}
      </Panel>

      <Panel title={t.detail.fix}>
        {proposal ? (
          <>
            <p className="dv-prose">{proposal.summary}</p>
            <p className="dv-form-hint">
              {t.detail.risk}: {proposal.risk} · {t.proposal[proposal.status] ?? proposal.status}
            </p>
            <DiffView files={proposal.files} />
            {proposal.tests.length ? (
              <>
                <h3 className="mt-3 text-sm font-semibold text-white">{t.detail.tests}</h3>
                <ul className="dv-prose list-disc ps-5">
                  {proposal.tests.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {proposal.risks.length ? (
              <>
                <h3 className="mt-3 text-sm font-semibold text-white">{t.detail.risks}</h3>
                <ul className="dv-prose list-disc ps-5">
                  {proposal.risks.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {proposal.error ? <p className="dv-form-error">{proposal.error}</p> : null}
            <div className="dv-actions mt-3">
              {proposal.status === 'proposed' ? (
                <Link href="/dashboard/approvals" className="dv-btn dv-btn--primary">
                  {t.detail.goApprove}
                </Link>
              ) : null}
              {proposal.prUrl ? (
                <a href={proposal.prUrl} target="_blank" rel="noreferrer" className="dv-btn dv-btn--primary">
                  {t.detail.viewPr} #{proposal.prNumber}
                </a>
              ) : null}
            </div>
          </>
        ) : (
          <p className="dv-prose">{t.detail.noFix}</p>
        )}
      </Panel>

      <Panel title={t.detail.stack}>
        {incident.evidence.exceptionType ? (
          <p className="dv-prose dv-mono" dir="ltr">
            {incident.evidence.exceptionType}: {incident.evidence.exceptionValue}
          </p>
        ) : null}
        {frames.length ? (
          <ul className="dv-stack mt-2" dir="ltr">
            {frames.slice(0, 15).map((f, i) => (
              <li key={i} className={f.inApp ? 'is-app' : undefined}>
                <code>
                  {f.filename}:{f.lineNo ?? '?'}
                </code>
                <span>{f.function}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dv-prose">{t.detail.noStack}</p>
        )}
      </Panel>

      <Panel title={t.detail.timeline}>
        <ol className="dv-timeline">
          {incident.steps.map((s) => (
            <li key={s.id}>
              <strong>{s.title}</strong>
              {s.detail ? <p className="whitespace-pre-wrap">{s.detail}</p> : null}
              <time dateTime={s.createdAt}>{formatStamp(s.createdAt)}</time>
            </li>
          ))}
        </ol>
      </Panel>
    </DoctorPage>
  )
}
