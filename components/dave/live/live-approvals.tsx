'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { Badge, LoadingState, Panel, StateBlock } from '@/components/dave/ui/kit'
import { formatStamp } from '@/lib/dave/format'
import { daveApi, useDaveQuery, type LiveApproval } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'
import { DiffView } from './diff-view'
import { liveSeverityTone } from './live-incidents'

function ApprovalCard({ item, onDone }: { item: LiveApproval; onDone: () => Promise<unknown> }) {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const { pushToast } = useDoctorWorkspace()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function decide(approve: boolean) {
    setBusy(true)
    try {
      const res = await daveApi.decide(item.id, approve, note)
      pushToast(approve ? t.approvals.approved : t.approvals.rejected)
      if (res.prUrl) window.open(res.prUrl, '_blank', 'noopener')
      await onDone()
    } catch (err) {
      pushToast((err as Error).message)
      await onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title={item.incident.title}
      action={<Badge tone={liveSeverityTone(item.incident.severity)}>{item.incident.severity}</Badge>}
    >
      <p className="dv-form-hint">
        {item.incident.repo?.fullName} · {t.detail.risk}: {item.risk} · {t.detail.confidence}:{' '}
        {item.incident.confidence ?? '?'}% · {formatStamp(item.createdAt)}
      </p>
      {item.incident.rootCause ? (
        <p className="dv-prose mt-2">
          <strong className="text-white">{t.detail.rootCause}: </strong>
          {item.incident.rootCause}
        </p>
      ) : null}
      <p className="dv-prose mt-2">{item.summary}</p>
      <h3 className="mt-3 text-sm font-semibold text-white">
        {t.approvals.files} ({item.files.length})
      </h3>
      <DiffView files={item.files} />
      {item.risks.length ? (
        <ul className="dv-prose mt-3 list-disc ps-5">
          {item.risks.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
      <label className="mt-3 grid gap-1 text-xs text-slate-400">
        {t.approvals.note}
        <input className="dv-field" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="dv-actions mt-3">
        <button type="button" className="dv-btn dv-btn--primary dv-btn--glow" disabled={busy} onClick={() => void decide(true)}>
          {t.approvals.approve}
        </button>
        <button type="button" className="dv-btn dv-btn--ghost" disabled={busy} onClick={() => void decide(false)}>
          {t.approvals.reject}
        </button>
        <Link href={`/dashboard/incidents/${item.incidentId}`} className="dv-btn dv-btn--ghost">
          {t.approvals.incident}
        </Link>
      </div>
    </Panel>
  )
}

export function LiveApprovalsPage() {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang)
  const { data, loading, error, refresh } = useDaveQuery(daveApi.proposals, [], 30_000)
  const pending = data?.filter((p) => p.status === 'proposed') ?? []
  const history = data?.filter((p) => p.status !== 'proposed') ?? []

  return (
    <DoctorPage title={t.approvals.title} subtitle={t.approvals.sub}>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <StateBlock title={t.connections.error} body={error} />
      ) : (
        <>
          {pending.length === 0 ? <StateBlock title={t.approvals.empty} body={t.incidents.emptyBody} /> : null}
          {pending.map((item) => (
            <ApprovalCard key={item.id} item={item} onDone={refresh} />
          ))}
          {history.length ? (
            <Panel title={t.approvals.history}>
              <ul className="dv-int-list">
                {history.map((p) => (
                  <li key={p.id} className="dv-repo-row">
                    <Link href={`/dashboard/incidents/${p.incidentId}`} className="dv-mono">
                      {p.incident.title}
                    </Link>
                    <Badge tone={p.status === 'pr_opened' ? 'ok' : p.status === 'failed' ? 'bad' : 'neutral'}>
                      {t.proposal[p.status] ?? p.status}
                    </Badge>
                    <span className="text-xs text-slate-500">{p.decidedAt ? formatStamp(p.decidedAt) : ''}</span>
                    {p.prUrl ? (
                      <a href={p.prUrl} target="_blank" rel="noreferrer" className="dv-btn dv-btn--ghost">
                        PR #{p.prNumber}
                      </a>
                    ) : (
                      <span />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </>
      )}
    </DoctorPage>
  )
}
