'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@clerk/nextjs'
import { Link2, Link2Off, Loader2 } from 'lucide-react'
import { PlatformIcon } from '@/components/bizniz/platform-icon'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'

type Connection = {
  connected: boolean
  pageName?: string
  instagramUsername?: string | null
}

type PageChoice = { id: string; name: string; instagramUsername: string | null }

async function authed(path: string, token: string | null, init?: RequestInit) {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Request failed')
  return data
}

export function MetaConnectCard() {
  const { getToken, isSignedIn } = useAuth()
  const { lang } = useBizCopy()
  const ar = lang === 'ar'
  const [connection, setConnection] = useState<Connection | null>(null)
  const [pages, setPages] = useState<PageChoice[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!isSignedIn) return
    const token = await getToken()
    const data = (await authed('/api/meta/connection', token)) as Connection
    setConnection(data)
    const params = new URLSearchParams(window.location.search)
    const meta = params.get('meta') || ''
    setNotice(meta)
    if (meta === 'error') setError(params.get('reason') || (ar ? 'الربط فشل' : 'Connect failed'))
    if (meta === 'choose') {
      const pending = (await authed('/api/meta/pages', token)) as { pages: PageChoice[] }
      setPages(pending.pages || [])
    }
  }, [ar, getToken, isSignedIn])

  useEffect(() => {
    void load().catch((err) => setError((err as Error).message))
  }, [load])

  async function choose(pageId: string) {
    setBusy(pageId)
    setError('')
    try {
      const token = await getToken()
      await authed('/api/meta/pages', token, { method: 'POST', body: JSON.stringify({ pageId }) })
      window.location.href = '/dashboard/authenticate?meta=connected'
    } catch (err) {
      setError((err as Error).message)
      setBusy('')
    }
  }

  async function disconnect() {
    setBusy('off')
    setError('')
    try {
      const token = await getToken()
      await authed('/api/meta/connection', token, { method: 'DELETE' })
      setConnection({ connected: false })
      setNotice('')
      setPages([])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('')
    }
  }

  const linked = connection?.connected

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="bz-platform-card__icon">
          <PlatformIcon id="instagram" size={18} />
        </span>
        <span className="bz-platform-card__icon">
          <PlatformIcon id="messenger" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-medium text-white">{ar ? 'إنستجرام وماسنجر' : 'Instagram & Messenger'}</h2>
          <p className="text-xs text-slate-400">
            {linked
              ? connection?.pageName || (ar ? 'صفحة مربوطة' : 'Page connected')
              : ar
                ? 'اربط صفحة فيسبوك عشان الأيجنت يشوف الرسائل ويرد.'
                : 'Connect a Facebook Page so the agent can read and reply.'}
          </p>
        </div>
        {linked ? (
          <button type="button" className="bz-btn bz-btn--ghost" disabled={busy === 'off'} onClick={() => void disconnect()}>
            {busy === 'off' ? <Loader2 size={14} className="animate-spin" /> : <Link2Off size={14} />}
            {ar ? 'فصل' : 'Disconnect'}
          </button>
        ) : (
          <a className="bz-btn bz-btn--primary" href="/api/meta/oauth/start">
            <Link2 size={14} />
            {ar ? 'ربط الصفحة' : 'Connect page'}
          </a>
        )}
      </div>

      {linked ? (
        <p className="text-xs text-slate-400" dir="ltr">
          {connection?.pageName}
          {connection?.instagramUsername ? ` · @${connection.instagramUsername}` : ''}
        </p>
      ) : null}

      {notice === 'connected' ? (
        <p className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
          {ar ? 'الصفحة اتربطت. ابعت رسالة تجريبية من حساب تيستر.' : 'Page connected. Send a test message from a tester account.'}
        </p>
      ) : null}

      {pages.length > 0 ? (
        <ul className="space-y-2">
          {pages.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                className="bz-btn bz-btn--ghost w-full justify-between"
                disabled={Boolean(busy)}
                onClick={() => void choose(page.id)}
              >
                <span>
                  {page.name}
                  {page.instagramUsername ? ` · @${page.instagramUsername}` : ''}
                </span>
                {busy === page.id ? <Loader2 size={14} className="animate-spin" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">{error}</p>
      ) : null}
    </div>
  )
}
