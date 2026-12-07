'use client'

import Link from 'next/link'
import { AccountCard } from '@/components/account/account-card'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import { daveApi, useDaveQuery, useDaveStatus } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { liveStatusTone } from './live-incidents'

const OPEN = new Set(['detected', 'investigating', 'awaiting_approval', 'needs_human'])

export function LiveTasksPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveQuery(daveApi.incidents, [])
  const rows = (data ?? []).filter((incident) => OPEN.has(incident.status))

  return (
    <DoctorPage title={b.tasksTitle} subtitle={b.tasksSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : rows.length === 0 ? (
        <StateBlock title={b.tasksEmpty} body={t.incidents.emptyBody} />
      ) : (
        <ul className="dv-int-list">
          {rows.map((incident) => (
            <li key={incident.id} className="dv-int-row">
              <div className="dv-int-copy">
                <strong>
                  <Link href={`/dashboard/incidents/${incident.id}`}>{incident.title}</Link>
                </strong>
                <span>{formatStamp(incident.updatedAt)}</span>
              </div>
              <Badge tone={liveStatusTone(incident.status)}>{t.status[incident.status] || incident.status}</Badge>
            </li>
          ))}
        </ul>
      )}
    </DoctorPage>
  )
}

export function LiveCodePage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveQuery(daveApi.proposals, [])
  const rows = (data ?? []).filter((proposal) => proposal.prUrl || proposal.status === 'pr_opened' || proposal.status === 'failed')

  return (
    <DoctorPage title={b.codeTitle} subtitle={b.codeSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : rows.length === 0 ? (
        <StateBlock
          title={b.codeEmpty}
          body={t.approvals.sub}
          action={
            <Link href="/dashboard/approvals" className="dv-btn dv-btn--ghost">
              {t.approvals.title}
            </Link>
          }
        />
      ) : (
        <ul className="dv-int-list">
          {rows.map((proposal) => (
            <li key={proposal.id} className="dv-int-row">
              <div className="dv-int-copy">
                <strong>{proposal.summary}</strong>
                <span>{proposal.incident.title}</span>
              </div>
              <Badge tone={proposal.status === 'failed' ? 'bad' : 'ok'}>{t.proposal[proposal.status] || proposal.status}</Badge>
              {proposal.prUrl ? (
                <a className="dv-btn dv-btn--ghost" href={proposal.prUrl} target="_blank" rel="noreferrer">
                  {t.detail.viewPr}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </DoctorPage>
  )
}

export function LiveReportsPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveQuery(daveApi.incidents, [])
  const rows = (data ?? []).filter((incident) => incident.confidence != null || incident.status === 'resolved' || incident.status === 'fix_prepared' || incident.status === 'awaiting_approval')

  return (
    <DoctorPage title={b.reportsTitle} subtitle={b.reportsSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : rows.length === 0 ? (
        <StateBlock title={b.reportsEmpty} body={t.incidents.emptyBody} />
      ) : (
        <ul className="dv-int-list">
          {rows.map((incident) => (
            <li key={incident.id} className="dv-int-row">
              <div className="dv-int-copy">
                <strong>
                  <Link href={`/dashboard/incidents/${incident.id}`}>{incident.title}</Link>
                </strong>
                <span>{incident.confidence != null ? `${t.detail.confidence} ${incident.confidence}%` : t.detail.noRootCause}</span>
              </div>
              <Badge tone={liveStatusTone(incident.status)}>{t.status[incident.status] || incident.status}</Badge>
            </li>
          ))}
        </ul>
      )}
    </DoctorPage>
  )
}

export function LiveKnowledgePage() {
  const { lang } = useBiznizLang()
  const b = liveCopy(lang).board
  return (
    <DoctorPage title={b.knowledgeTitle} subtitle="">
      <StateBlock
        title={b.knowledgeTitle}
        body={b.knowledgeBody}
        action={
          <Link href="/dashboard/reports" className="dv-btn dv-btn--ghost">
            {b.reportsTitle}
          </Link>
        }
      />
    </DoctorPage>
  )
}

export function LiveAutomationPage() {
  const { lang } = useBiznizLang()
  const b = liveCopy(lang).board
  return (
    <DoctorPage title={b.automationTitle} subtitle={b.automationSub}>
      <ul className="dv-int-list">
        {[b.rule1, b.rule2, b.rule3].map((rule) => (
          <li key={rule} className="dv-int-row">
            <div className="dv-int-copy">
              <strong>{rule}</strong>
            </div>
          </li>
        ))}
      </ul>
    </DoctorPage>
  )
}

export function LiveUsagePage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveStatus()
  const services = (data?.railway?.projects ?? []).reduce((sum, project) => sum + project.services.length, 0)

  return (
    <DoctorPage title={b.usageTitle} subtitle={b.usageSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : (
        <section className="dv-ops-kpis" aria-label={b.usageTitle}>
          <div className="dv-ops-kpi is-neutral">
            <span className="dv-ops-kpi__n">{data?.counts.openIncidents ?? 0}</span>
            <span className="dv-ops-kpi__l">{b.active}</span>
          </div>
          <div className="dv-ops-kpi is-neutral">
            <span className="dv-ops-kpi__n">{data?.counts.pendingApprovals ?? 0}</span>
            <span className="dv-ops-kpi__l">{b.approvals}</span>
          </div>
          <div className="dv-ops-kpi is-neutral">
            <span className="dv-ops-kpi__n">{data?.repos.length ?? 0}</span>
            <span className="dv-ops-kpi__l">{b.repos}</span>
          </div>
          <div className="dv-ops-kpi is-neutral">
            <span className="dv-ops-kpi__n">{services}</span>
            <span className="dv-ops-kpi__l">{b.services}</span>
          </div>
        </section>
      )}
    </DoctorPage>
  )
}

export function LiveSettingsPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data } = useDaveStatus()
  const rows = [
    ['GitHub', data?.github?.account || b.noAccount],
    ['Sentry', data?.sentry?.account || data?.sentry?.orgSlug || b.noAccount],
    ['Railway', data?.railway?.account || b.noAccount],
  ] as const

  return (
    <DoctorPage title={b.settingsTitle} subtitle={b.settingsSub}>
      <div className="dv-stack">
        <AccountCard />
        <ul className="dv-int-list">
          {rows.map(([name, account]) => (
            <li key={name} className="dv-int-row">
              <div className="dv-int-copy">
                <strong>{name}</strong>
                <span>{account}</span>
              </div>
            </li>
          ))}
        </ul>
        <Link href="/dashboard/integrations" className="dv-btn dv-btn--ghost">
          {b.connect}
        </Link>
      </div>
    </DoctorPage>
  )
}

export function LiveInvestigatePage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveQuery(daveApi.incidents, [])

  return (
    <DoctorPage title={b.investigateTitle} subtitle={b.investigateSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : !data?.length ? (
        <StateBlock title={t.incidents.empty} body={t.incidents.emptyBody} />
      ) : (
        <ul className="dv-int-list">
          {data.map((incident) => (
            <li key={incident.id} className="dv-int-row">
              <div className="dv-int-copy">
                <strong>{incident.title}</strong>
                <span>{t.status[incident.status] || incident.status}</span>
              </div>
              <Link className="dv-btn dv-btn--primary" href={`/dashboard/incidents/${incident.id}`}>
                {b.open}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DoctorPage>
  )
}

export function RemovedSample({ back }: { back: string }) {
  const { lang } = useBiznizLang()
  const b = liveCopy(lang).board
  return (
    <DoctorPage title={b.removedTitle} subtitle="">
      <StateBlock
        title={b.removedTitle}
        body={b.removedBody}
        action={
          <Link href={back} className="dv-btn dv-btn--ghost">
            {b.back}
          </Link>
        }
      />
    </DoctorPage>
  )
}
