'use client'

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
  const [project, setProject] = useState(repo.sentryProject ?? '')
  const [busy, setBusy] = useState(false)
  const dirty = enabled !== repo.enabled || project.trim() !== (repo.sentryProject ?? '')

  async function save(next: { enabled?: boolean; sentryProject?: string | null }) {
    setBusy(true)
    try {
      await daveApi.updateRepo(repo.id, next)
      onSaved(t.saved)
    } catch (err) {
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
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => {
            setEnabled(e.target.checked)
            void save({ enabled: e.target.checked })
          }}
        />
        {t.enabled}
      </label>
      <input
        className="dv-field"
        dir="ltr"
        value={project}
        placeholder={t.sentryProject}
        aria-label={`${t.sentryProject} — ${repo.fullName}`}
        onChange={(e) => setProject(e.target.value)}
      />
      <button
        type="button"
        className="dv-btn dv-btn--ghost"
        disabled={busy || !dirty}
        onClick={() => void save({ sentryProject: project.trim() || null })}
      >
        {t.save}
      </button>
    </li>
  )
}

export function LiveConnections({ status, refresh }: { status: DaveStatus; refresh: () => Promise<unknown> }) {
  const { lang } = useBiznizLang()
  const t = liveCopy(lang).connections
  const { pushToast } = useDoctorWorkspace()
  const [busy, setBusy] = useState<string | null>(null)
  const [sentryForm, setSentryForm] = useState({ orgSlug: '', authToken: '', clientSecret: '', baseUrl: '' })
  const [sentryError, setSentryError] = useState('')
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get('github')
    if (!result) return
    const key = result === 'connected' ? 'connected' : params.get('reason') || 'failed'
    setNotice({ ok: result === 'connected', text: t.githubResult[key] || t.githubResult.failed })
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

  async function connectSentry() {
    setSentryError('')
    setBusy('sentry')
    try {
      await daveApi.saveSentry({ ...sentryForm, baseUrl: sentryForm.baseUrl.trim() || undefined })
      setSentryForm({ orgSlug: '', authToken: '', clientSecret: '', baseUrl: '' })
      pushToast(t.sentryConnected)
      await refresh()
    } catch (err) {
      setSentryError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const gh = status.github
  const se = status.sentry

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
            <PlatformLogo name="sentry" size={18} title="Sentry" />
          </span>
          <div className="dv-int-copy">
            <strong>
              Sentry{se ? <span>{se.account || se.orgSlug}</span> : null}
            </strong>
            <span>{t.sentryDesc}</span>
            {se?.lastError ? <span className="dv-form-error">{se.lastError}</span> : null}
          </div>
          <StateChip state={se ? (se.status === 'error' ? 'error' : 'connected') : 'off'} t={t} />
          <div className="dv-actions">
            {se ? (
              <button
                type="button"
                className="dv-btn dv-btn--ghost"
                disabled={busy !== null}
                onClick={() => window.confirm(t.confirmDisconnect) && void run('se-off', () => daveApi.disconnect('sentry'))}
              >
                {t.disconnect}
              </button>
            ) : null}
          </div>
        </li>

        <li className="py-2">
          {se ? (
            <>
              <p className="dv-form-hint">{t.webhookUrl}</p>
              <div className="dv-copyline" dir="ltr">
                <code>{se.webhookUrl}</code>
                <button
                  type="button"
                  className="dv-btn dv-btn--ghost"
                  onClick={() => void navigator.clipboard.writeText(se.webhookUrl).then(() => pushToast(t.copied))}
                >
                  {t.copy}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="dv-form-hint">{t.sentryHowTo}</p>
              <form
                className="dv-mcp-form mt-2"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  void connectSentry()
                }}
              >
                <label>
                  {t.orgSlug}
                  <input className="dv-field" dir="ltr" required value={sentryForm.orgSlug} onChange={(e) => setSentryForm((f) => ({ ...f, orgSlug: e.target.value }))} placeholder="my-org" />
                </label>
                <label>
                  {t.authToken}
                  <input className="dv-field" dir="ltr" required type="password" value={sentryForm.authToken} onChange={(e) => setSentryForm((f) => ({ ...f, authToken: e.target.value }))} />
                </label>
                <label>
                  {t.clientSecret}
                  <input className="dv-field" dir="ltr" required type="password" value={sentryForm.clientSecret} onChange={(e) => setSentryForm((f) => ({ ...f, clientSecret: e.target.value }))} />
                </label>
                <label>
                  {t.baseUrl}
                  <input className="dv-field" dir="ltr" value={sentryForm.baseUrl} onChange={(e) => setSentryForm((f) => ({ ...f, baseUrl: e.target.value }))} placeholder="https://sentry.io" />
                </label>
                <button type="submit" className="dv-btn dv-btn--primary" disabled={busy !== null || !status.encryptionConfigured}>
                  {t.connectSentry}
                </button>
              </form>
              {sentryError ? <p className="dv-form-error">{sentryError}</p> : null}
            </>
          )}
        </li>
      </ul>
    </Panel>
  )
}
