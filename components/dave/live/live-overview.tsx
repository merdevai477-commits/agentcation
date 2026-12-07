'use client'

import Link from 'next/link'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import { daveApi, useDaveQuery, useDaveStatus, type RailwayServiceLive } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { liveSeverityTone, liveStatusTone } from './live-incidents'

export function deployLabel(status: string | null, t: ReturnType<typeof liveCopy>['board']) {
  if (!status) return t.unknown
  if (status === 'SUCCESS') return t.running
  if (status === 'FAILED' || status === 'CRASHED') return t.failed
  if (status === 'SLEEPING') return t.sleeping
  if (status === 'BUILDING' || status === 'DEPLOYING' || status === 'QUEUED' || status === 'WAITING') return t.deploying
  return status
}

export function deployTone(status: string | null) {
  if (status === 'SUCCESS') return 'ok' as const
  if (status === 'FAILED' || status === 'CRASHED') return 'bad' as const
  if (status === 'SLEEPING') return 'neutral' as const
  if (!status) return 'neutral' as const
  return 'warn' as const
}

export function LiveOverview() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { projectId } = useDoctorWorkspace()
  const { data: status, loading: statusLoading, error: statusError } = useDaveStatus()
  const { data: incidents, loading: incidentsLoading } = useDaveQuery(daveApi.incidents, [])

  const projects = (status?.railway?.projects ?? []).filter((project) => projectId === 'all' || project.id === projectId)
  const services = projects.flatMap((project) => project.services.map((service) => ({ ...service, project: project.name })))
  const connected = Boolean(status?.github || status?.sentry || status?.railway)
  const loading = (statusLoading || incidentsLoading) && !status && !incidents

  const kpis = [
    { n: status?.counts.openIncidents ?? 0, label: b.active, href: '/dashboard/incidents', tone: status?.counts.openIncidents ? 'bad' : 'ok' },
    { n: status?.counts.pendingApprovals ?? 0, label: b.approvals, href: '/dashboard/approvals', tone: status?.counts.pendingApprovals ? 'warn' : 'ok' },
    { n: status?.repos.length ?? 0, label: b.repos, href: '/dashboard/projects', tone: 'neutral' },
    { n: projects.length, label: b.railwayProjects, href: '/dashboard/projects', tone: 'neutral' },
    { n: services.length, label: b.services, href: '/dashboard/monitoring', tone: 'neutral' },
  ] as const

  return (
    <DoctorPage title={b.overviewTitle} subtitle={b.overviewSub}>
      {loading ? (
        <LoadingState />
      ) : statusError && !status ? (
        <StateBlock title={t.connections.error} body={statusError} />
      ) : !connected ? (
        <StateBlock
          title={b.noConnections}
          body={b.noConnectionsBody}
          action={
            <Link href="/dashboard/integrations" className="dv-btn dv-btn--primary">
              {b.connect}
            </Link>
          }
        />
      ) : (
        <div className="dv-ops">
          <section className="dv-ops-kpis" aria-label={b.overviewTitle}>
            {kpis.map((kpi) => (
              <Link key={kpi.label} href={kpi.href} className={`dv-ops-kpi is-${kpi.tone}`}>
                <span className="dv-ops-kpi__n">{kpi.n}</span>
                <span className="dv-ops-kpi__l">{kpi.label}</span>
              </Link>
            ))}
          </section>
          <div className="dv-ops-grid">
            <section className="dv-card dv-glass">
              <div className="dv-card__head">
                <h2>{b.health}</h2>
              </div>
              {services.length === 0 ? (
                <p className="dv-form-hint">{b.noDeploys}</p>
              ) : (
                <ul className="dv-ops-health">
                  {services.slice(0, 8).map((service) => (
                    <ServiceRow key={`${service.project}:${service.id}`} service={service} />
                  ))}
                </ul>
              )}
            </section>
            <section className="dv-card dv-glass">
              <div className="dv-card__head">
                <h2>{b.recent}</h2>
                <Link href="/dashboard/incidents">{t.connections.title}</Link>
              </div>
              {!incidents?.length ? (
                <p className="dv-form-hint">{t.incidents.emptyBody}</p>
              ) : (
                <ul className="dv-int-list">
                  {incidents.slice(0, 6).map((incident) => (
                    <li key={incident.id} className="dv-int-row">
                      <div className="dv-int-copy">
                        <strong>
                          <Link href={`/dashboard/incidents/${incident.id}`}>{incident.title}</Link>
                        </strong>
                        <span>{incident.repo?.fullName || incident.sentryProject || t.incidents.unmapped}</span>
                      </div>
                      <Badge tone={liveSeverityTone(incident.severity)}>{incident.severity}</Badge>
                      <Badge tone={liveStatusTone(incident.status)}>{t.status[incident.status] || incident.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </DoctorPage>
  )
}

function ServiceRow({ service }: { service: RailwayServiceLive & { project: string } }) {
  const { lang } = useBiznizLang()
  const b = liveCopy(lang).board
  return (
    <li className={deployTone(service.deploymentStatus) === 'bad' ? 'is-warn' : deployTone(service.deploymentStatus) === 'ok' ? 'is-ok' : 'is-neutral'}>
      <span>
        {service.project} · {service.name}
        {service.deploymentAt ? <small> · {formatStamp(service.deploymentAt)}</small> : null}
      </span>
      <strong>{deployLabel(service.deploymentStatus, b)}</strong>
    </li>
  )
}
