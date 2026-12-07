'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, Panel, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import { daveApi, useDaveStatus, type RailwayServiceLive } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { deployLabel, deployTone } from './live-overview'

type Row = RailwayServiceLive & { project: { id: string; name: string } }

function LogReview({ row, model }: { row: Row; model: string }) {
  const { lang } = useBiznizLang()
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
        {b.model}: {model}
      </p>
      <div className="dv-actions">
        <button type="button" className="dv-btn dv-btn--ghost" disabled={!row.deploymentId || busy !== null} onClick={() => void readLogs()}>
          {busy === 'logs' ? b.asking : b.readLogs}
        </button>
        <button type="button" className="dv-btn dv-btn--primary" disabled={!row.deploymentId || busy !== null} onClick={() => void ask()}>
          {busy === 'agent' ? b.asking : b.askAgent}
        </button>
      </div>
      {!row.deploymentId ? <p className="dv-form-hint">{b.noDeployment}</p> : null}
      {error ? <p className="dv-form-error">{error}</p> : null}
      {summary ? <p className="dv-prose">{summary}</p> : null}
      {lines && lines.length === 0 ? <p className="dv-form-hint">{b.logsEmpty}</p> : null}
      {lines && lines.length > 0 ? (
        <pre className="dv-mono" dir="ltr">
          {lines.map((line) => line.message).join('\n')}
        </pre>
      ) : null}
    </Panel>
  )
}

export function LiveMonitoringPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const b = t.board
  const { projectId } = useDoctorWorkspace()
  const { data, loading, error } = useDaveStatus()
  const [picked, setPicked] = useState<string | null>(null)
  const rows = (data?.railway?.projects ?? [])
    .filter((project) => projectId === 'all' || project.id === projectId)
    .flatMap((project) => project.services.map((service) => ({ ...service, project })))
  const selected = rows.find((row) => `${row.project.id}:${row.id}` === picked) ?? rows.find((row) => row.deploymentId) ?? rows[0]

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
        <div className="dv-stack">
          <ul className="dv-int-list">
            {rows.map((row) => {
              const key = `${row.project.id}:${row.id}`
              return (
                <li key={key} className="dv-int-row">
                  <div className="dv-int-copy">
                    <strong>{row.name}</strong>
                    <span>
                      {row.project.name}
                      {row.environment ? ` · ${row.environment}` : ''}
                      {row.deploymentAt ? ` · ${formatStamp(row.deploymentAt)}` : ''}
                    </span>
                  </div>
                  <Badge tone={deployTone(row.deploymentStatus)}>{deployLabel(row.deploymentStatus, b)}</Badge>
                  <button type="button" className="dv-btn dv-btn--ghost" onClick={() => setPicked(key)}>
                    {b.logs}
                  </button>
                </li>
              )
            })}
          </ul>
          {selected ? <LogReview key={`${selected.project.id}:${selected.id}`} row={selected} model={data?.daveModel || 'amazon/ergo-1.0'} /> : null}
        </div>
      )}
    </DoctorPage>
  )
}
