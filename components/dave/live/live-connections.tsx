'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Alert, Chip } from '@heroui/react'
import { PlatformLogo } from '@/components/brands/platform-logo'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { Panel } from '@/components/dave/ui/kit'
import { daveApi, type DaveRepoLive, type DaveStatus } from '@/lib/dave/live-api'
import { liveCopy } from '@/lib/dave/live-copy'

function StateChip({ state, t }: { state: 'connected' | 'error' | 'off'; t: ReturnType<typeof liveCopy>['connections'] }) {
  return (
    <Chip size="sm" variant="soft" color={state === 'connected' ? 'success' : state === 'error' ? 'warning' : 'danger'}>
      {state === 'connected' ? t.connected : state === 'error' ? t.error : t.notConnected}
    </Chip>
  )
}

function RepoRow({ repo, t, onSaved }: { repo: DaveRepoLive; t: ReturnType<typeof liveCopy>['connections']; onSaved: (msg: string) => void }) {
  const [enabled, setEnabled] = useState(repo.enabled)
  const [busy, setBusy] = useState(false)

  async function save(next: boolean) {
    setEnabled(next)
    setBusy(true)
    try {
      await daveApi.updateRepo(repo.id, { enabled: next })
      onSaved(t.saved)
    } catch (err) {
      setEnabled(!next)
      onSaved((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="dv-repo-row">
      <span className="dv-mono" title={repo.fullName}>
        {repo.fullName} <span className="text-slate-500">· {repo.defaultBranch}</span>
      </span>
      <label>
        <input type="checkbox" checked={enabled} disabled={busy} onChange={(e) => void save(e.target.checked)} />
        {t.enabled}
      </label>
    </li>
  )
}

export function LiveConnections({ status, refresh }: { status: DaveStatus; refresh: () => Promise<unknown> }) {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang).connections
  const { pushToast } = useDoctorWorkspace()
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const github = params.get('github')
    const railway = params.get('railway')
    if (!github && !railway) return
    if (railway) {
      const key = railway === 'connected' ? 'connected' : params.get('reason') || 'failed'
      setNotice({ ok: railway === 'connected', text: t.railwayResult[key] || t.railwayResult.failed })
    } else if (github) {
      const key = github === 'connected' ? 'connected' : params.get('reason') || 'failed'
      setNotice({ ok: github === 'connected', text: t.githubResult[key] || t.githubResult.failed })
    }
    window.history.replaceState(null, '', window.location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function run(key: string, fn: () => Promise<unknown>, success?: string) {
    setBusy(key)
    try {
      await fn()
      if (success) pushToast(success)
      await refresh()
    } catch (err) {
      pushToast((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const gh = status.github
  const rw = status.railway

  return (
    <Panel title={t.title} action={<Chip size="sm" variant="soft" color="success">{liveCopy(lang).liveTag}</Chip>}>
      <p className="dv-form-hint">{t.body}</p>

      {notice ? (
        <Alert status={notice.ok ? 'success' : 'danger'} className="mt-3">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{notice.text}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
      {!status.encryptionConfigured ? (
        <Alert status="warning" className="mt-3">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.encryptionMissing}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <ul className="dv-int-list">
        <li className="dv-int-row">
          <span className="dv-int-mark" aria-hidden>
            <PlatformLogo name="github" size={18} title="GitHub" />
          </span>
          <div className="dv-int-copy">
            <strong>
              GitHub{gh?.account ? <span>@{gh.account}</span> : null}
            </strong>
            <span>{status.githubAppConfigured ? t.githubDesc : t.githubSetup}</span>
            {gh?.lastError ? <span className="dv-form-error">{gh.lastError}</span> : null}
          </div>
          {status.githubAppConfigured ? (
            <StateChip state={gh ? (gh.status === 'error' ? 'error' : 'connected') : 'off'} t={t} />
          ) : (
            <Chip size="sm" variant="soft">{t.notConfigured}</Chip>
          )}
          <div className="dv-actions">
            {gh ? (
              <>
                <button type="button" className="dv-btn dv-btn--ghost" disabled={busy !== null} onClick={() => void run('sync', daveApi.syncRepos, t.synced)}>
                  {t.sync}
                </button>
                <button
                  type="button"
                  className="dv-btn dv-btn--ghost"
                  disabled={busy !== null}
                  onClick={() => window.confirm(t.confirmDisconnect) && void run('gh-off', () => daveApi.disconnect('github'))}
                >
                  {t.disconnect}
                </button>
              </>
            ) : status.githubAppConfigured ? (
              <a className="dv-btn dv-btn--primary" href="/api/dave/github/install">
                {t.connect}
              </a>
            ) : null}
          </div>
        </li>

        {gh ? (
          <li className="py-2">
            <p className="dv-form-hint">{t.reposHint}</p>
            {status.repos.length === 0 ? (
              <p className="dv-form-hint">{t.noRepos}</p>
            ) : (
              <ul className="dv-int-list">
                {status.repos.map((repo) => (
                  <RepoRow key={`${repo.id}:${repo.enabled}:${repo.sentryProject}`} repo={repo} t={t} onSaved={(msg) => { pushToast(msg); void refresh() }} />
                ))}
              </ul>
            )}
          </li>
        ) : null}

        <li className="dv-int-row">
          <span className="dv-int-mark" aria-hidden>
            <PlatformLogo name="railway" size={18} title="Railway" />
          </span>
          <div className="dv-int-copy">
            <strong>
              Railway{rw?.account ? <span>{rw.account}</span> : null}
            </strong>
            <span>{status.railwayAppConfigured ? t.railwayDesc : t.railwaySetup}</span>
            {rw?.lastError ? <span className="dv-form-error">{rw.lastError}</span> : null}
          </div>
          {status.railwayAppConfigured ? (
            <StateChip state={rw ? (rw.status === 'error' ? 'error' : 'connected') : 'off'} t={t} />
          ) : (
            <Chip size="sm" variant="soft">{t.notConfigured}</Chip>
          )}
          <div className="dv-actions">
            {rw ? (
              <button
                type="button"
                className="dv-btn dv-btn--ghost"
                disabled={busy !== null}
                onClick={() => window.confirm(t.confirmDisconnect) && void run('rw-off', () => daveApi.disconnect('railway'))}
              >
                {t.disconnect}
              </button>
            ) : status.railwayAppConfigured && status.encryptionConfigured ? (
              <a className="dv-btn dv-btn--primary" href="/api/dave/railway/start">
                {t.connect}
              </a>
            ) : null}
          </div>
        </li>

        {rw ? (
          <li className="py-2">
            {rw.projects.length === 0 ? (
              <p className="dv-form-hint">{t.railwayEmpty}</p>
            ) : (
              <ul className="dv-int-list">
                {rw.projects.map((project) => (
                  <li key={project.id} className="dv-int-row">
                    <div className="dv-int-copy">
                      <strong>{project.name}</strong>
                      <span>{project.workspaceName} · {project.services.length}</span>
                    </div>
                    <Link className="dv-btn dv-btn--ghost" href={`/dashboard/projects/${project.id}`}>
                      {liveCopy(lang).board.open}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ) : null}
      </ul>
    </Panel>
  )
}
