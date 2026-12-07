'use client'

import Link from 'next/link'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, MissingRecord, Panel, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import { useDaveStatus } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { deployLabel, deployTone } from './live-overview'

export function LiveProjectsPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveStatus()
  const projects = data?.railway?.projects ?? []
  const repos = data?.repos ?? []

  return (
    <DoctorPage title={b.projectsTitle} subtitle={b.projectsSub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : (
        <div className="dv-stack">
          <Panel title="Railway">
            {projects.length === 0 ? (
              <p className="dv-form-hint">{data?.railway ? t.connections.railwayEmpty : b.noDeploys}</p>
            ) : (
              <ul className="dv-int-list">
                {projects.map((project) => (
                  <li key={project.id} className="dv-int-row">
                    <div className="dv-int-copy">
                      <strong>
                        <Link href={`/dashboard/projects/${project.id}`}>{project.name}</Link>
                      </strong>
                      <span>
                        {project.workspaceName} · {project.services.length} {b.services}
                      </span>
                    </div>
                    <Badge tone={project.services.some((service) => deployTone(service.deploymentStatus) === 'bad') ? 'warn' : 'ok'}>
                      {project.services.length ? deployLabel(project.services[0]?.deploymentStatus ?? null, b) : b.unknown}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="GitHub">
            {repos.length === 0 ? (
              <p className="dv-form-hint">{data?.github ? t.connections.noRepos : t.connections.githubSetup}</p>
            ) : (
              <ul className="dv-int-list">
                {repos.map((repo) => (
                  <li key={repo.id} className="dv-int-row">
                    <div className="dv-int-copy">
                      <strong>{repo.fullName}</strong>
                      <span>{repo.defaultBranch}</span>
                    </div>
                    <Badge tone={repo.enabled ? 'ok' : 'neutral'}>{repo.enabled ? t.connections.enabled : t.connections.notConnected}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </DoctorPage>
  )
}

export function LiveProjectDetail({ projectId }: { projectId: string }) {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { data, loading, error } = useDaveStatus()
  const project = data?.railway?.projects.find((item) => item.id === projectId)

  if (loading && !data) {
    return (
      <DoctorPage title={b.projectsTitle} subtitle="">
        <LoadingState />
      </DoctorPage>
    )
  }
  if (!project) {
    return (
      <DoctorPage title={b.projectsTitle} subtitle={error ?? ''}>
        <MissingRecord href="/dashboard/projects" label={b.back} />
      </DoctorPage>
    )
  }

  return (
    <DoctorPage title={project.name} subtitle={project.workspaceName}>
      {project.services.length === 0 ? (
        <StateBlock title={b.services} body={b.noDeploys} />
      ) : (
        <ul className="dv-int-list">
          {project.services.map((service) => (
            <li key={service.id} className="dv-int-row">
              <div className="dv-int-copy">
                <strong>{service.name}</strong>
                <span>
                  {service.environment || '—'}
                  {service.deploymentAt ? ` · ${formatStamp(service.deploymentAt)}` : ''}
                </span>
              </div>
              <Badge tone={deployTone(service.deploymentStatus)}>{deployLabel(service.deploymentStatus, b)}</Badge>
              {service.url ? (
                <a className="dv-btn dv-btn--ghost" href={service.url} target="_blank" rel="noreferrer">
                  {b.open}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </DoctorPage>
  )
}
