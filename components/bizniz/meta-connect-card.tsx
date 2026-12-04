'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@clerk/nextjs'
import { Link2, Link2Off, Loader2, X } from 'lucide-react'
import { PlatformIcon } from '@/components/bizniz/platform-icon'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'

type Platform = 'instagram' | 'messenger'

type Channel = {
  connected: boolean
  available: boolean
  accountName?: string
  instagramUsername?: string | null
}

type Channels = Record<Platform, Channel>

type PageChoice = { id: string; name: string; instagramUsername: string | null }

type PopupResult = {
  source?: string
  platform?: string
  meta?: string
  reason?: string
  warn?: string
}

const EMPTY: Channels = {
  instagram: { connected: false, available: false },
  messenger: { connected: false, available: false },
}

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

function openConnectPopup(platform: Platform) {
  const width = 600
  const height = 780
  const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2)
  const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2)
  return window.open(
    `/api/meta/oauth/start?platform=${platform}`,
    'meta-connect',
    `width=${width},height=${height},left=${left},top=${top}`,
  )
}

export function MetaConnectCard() {
  const { getToken, isSignedIn } = useAuth()
  const { lang } = useBizCopy()
  const ar = lang === 'ar'
  const [channels, setChannels] = useState<Channels>(EMPTY)
  const [pages, setPages] = useState<PageChoice[]>([])
  const [open, setOpen] = useState<Platform | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [connectedJust, setConnectedJust] = useState<Platform | null>(null)
  const popupRef = useRef<Window | null>(null)

  const load = useCallback(async () => {
    if (!isSignedIn) return
    const token = await getToken()
    const data = (await authed('/api/meta/connection', token)) as Channels
    setChannels({
      instagram: data.instagram || EMPTY.instagram,
      messenger: data.messenger || EMPTY.messenger,
    })
  }, [getToken, isSignedIn])

  useEffect(() => {
    void load().catch((err) => setError((err as Error).message))
  }, [load])

  const loadPages = useCallback(
    async (platform: Platform) => {
      const token = await getToken()
      const data = (await authed(`/api/meta/pages?platform=${platform}`, token)) as { pages: PageChoice[] }
      setPages(data.pages || [])
    },
    [getToken],
  )

  // The connect popup reports back here, then closes itself.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return
      const data = event.data as PopupResult
      if (!data || data.source !== 'meta-connect') return

      const platform: Platform = data.platform === 'instagram' ? 'instagram' : 'messenger'
      setBusy('')
      popupRef.current = null

      if (data.meta === 'error') {
        setError(data.reason || (ar ? 'الربط فشل' : 'Connect failed'))
        return
      }
      setError('')
      if (data.meta === 'choose') {
        setOpen(platform)
        void loadPages(platform).catch((err) => setError((err as Error).message))
        return
      }
      if (data.meta === 'connected') {
        setConnectedJust(platform)
        setPages([])
        void load().catch((err) => setError((err as Error).message))
      }
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [ar, load, loadPages])

  function connect(platform: Platform) {
    setError('')
    setConnectedJust(null)
    if (!channels[platform].available) {
      setError(
        ar
          ? 'القناة دي لسه ناقصة مفاتيح على السيرفر.'
          : 'This channel is still missing its server keys.',
      )
      return
    }
    setBusy(platform)
    const popup = openConnectPopup(platform)
    if (!popup) {
      setBusy('')
      setError(ar ? 'المتصفح منع النافذة. اسمح بالنوافذ المنبثقة وجرب تاني.' : 'Your browser blocked the window. Allow popups and try again.')
      return
    }
    popupRef.current = popup
    // Nothing comes back if the user just closes the window.
    const timer = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(timer)
        setBusy((current) => (current === platform ? '' : current))
      }
    }, 600)
  }

  async function choose(platform: Platform, pageId: string) {
    setBusy(pageId)
    setError('')
    try {
      const token = await getToken()
      await authed('/api/meta/pages', token, { method: 'POST', body: JSON.stringify({ pageId, platform }) })
      setPages([])
      setConnectedJust(platform)
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('')
    }
  }

  async function disconnect(platform: Platform) {
    setBusy(platform)
    setError('')
    try {
      const token = await getToken()
      await authed('/api/meta/connection', token, { method: 'DELETE', body: JSON.stringify({ platform }) })
      setChannels((prev) => ({ ...prev, [platform]: { ...prev[platform], connected: false } }))
      setConnectedJust(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('')
    }
  }

  const rows: { platform: Platform; name: string }[] = [
    { platform: 'instagram', name: 'Instagram' },
    { platform: 'messenger', name: 'Messenger' },
  ]

  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-medium text-white">{ar ? 'إنستجرام وماسنجر' : 'Instagram & Messenger'}</h2>
        <p className="text-xs text-slate-400">
          {ar
            ? 'كل قناة بتتربط لوحدها، والأيجنت بيرد على رسايلها.'
            : 'Each channel connects on its own, and the agent replies to its messages.'}
        </p>
      </div>

      <ul className="space-y-1">
        {rows.map(({ platform, name }) => {
          const channel = channels[platform]
          return (
            <li key={platform}>
              <button type="button" className="bz-row w-full" onClick={() => setOpen(platform)}>
                <span className="bz-platform-card__icon bz-platform-card__icon--sm">
                  <PlatformIcon id={platform} size={15} />
                </span>
                <span className="flex-1 text-start text-sm text-slate-200">
                  {name}
                  {channel.connected && channel.accountName ? (
                    <span className="mt-0.5 block truncate text-[10px] text-slate-500" dir="ltr">
                      {channel.accountName}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`text-[10px] ${
                    channel.connected ? 'text-emerald-300' : channel.available ? 'text-slate-400' : 'text-amber-300/80'
                  }`}
                >
                  {channel.connected
                    ? ar
                      ? 'مربوط'
                      : 'Connected'
                    : channel.available
                      ? ar
                        ? 'اربط'
                        : 'Connect'
                      : ar
                        ? 'محتاج إعداد'
                        : 'Needs setup'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {error ? (
        <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">{error}</p>
      ) : null}

      {open ? (
        <ChannelModal
          ar={ar}
          platform={open}
          channel={channels[open]}
          busy={busy}
          error={error}
          justConnected={connectedJust === open}
          pages={pages}
          onConnect={() => connect(open)}
          onDisconnect={() => void disconnect(open)}
          onChoose={(id) => void choose(open, id)}
          onClose={() => {
            setOpen(null)
            setError('')
            setConnectedJust(null)
          }}
        />
      ) : null}
    </div>
  )
}

function ChannelModal({
  ar,
  platform,
  channel,
  busy,
  error,
  justConnected,
  pages,
  onConnect,
  onDisconnect,
  onChoose,
  onClose,
}: {
  ar: boolean
  platform: Platform
  channel: Channel
  busy: string
  error: string
  justConnected: boolean
  pages: PageChoice[]
  onConnect: () => void
  onDisconnect: () => void
  onChoose: (pageId: string) => void
  onClose: () => void
}) {
  const name = platform === 'instagram' ? 'Instagram' : 'Messenger'
  const hint =
    platform === 'instagram'
      ? ar
        ? 'بتسجل دخول بإنستجرام أو فيسبوك وتختار حساب إنستجرام. مش محتاج صفحة فيسبوك.'
        : 'You log in with Instagram or Facebook and pick an Instagram account. No Facebook Page needed.'
      : ar
        ? 'بتسجل دخول بفيسبوك وتختار الصفحة اللي الأيجنت هيرد منها.'
        : 'You log in with Facebook and pick the Page the agent replies from.'

  return (
    <div className="bz-modal-root" role="dialog" aria-modal="true" aria-labelledby="meta-modal-title">
      <button type="button" className="bz-modal-backdrop" aria-label="Close" onClick={onClose} />
      <div className="bz-modal">
        <div className="bz-modal__head">
          <div className="flex items-center gap-3">
            <PlatformIcon id={platform} size={22} />
            <div>
              <h2 id="meta-modal-title" className="text-lg font-semibold tracking-tight text-white">
                {name}
              </h2>
              <p className="text-[11px] text-slate-500">
                {channel.connected ? (ar ? 'مربوط' : 'Connected') : ar ? 'غير مربوط' : 'Not connected'}
              </p>
            </div>
          </div>
          <button type="button" className="bz-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="bz-modal__body space-y-3 text-sm">
          <p className="text-xs text-slate-400">{hint}</p>

          {!channel.available ? (
            <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              {ar
                ? 'القناة دي لسه ناقصة مفاتيح على السيرفر، فالربط متقفل.'
                : 'This channel is missing its server keys, so connecting is off.'}
            </p>
          ) : null}

          {channel.connected ? (
            <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300" dir="ltr">
              {channel.accountName}
              {channel.instagramUsername ? ` · @${channel.instagramUsername}` : ''}
            </div>
          ) : null}

          {justConnected ? (
            <p className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
              {ar ? 'تم الربط. ابعت رسالة تجريبية من حساب تيستر.' : 'Connected. Send a test message from a tester account.'}
            </p>
          ) : null}

          {pages.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                {platform === 'instagram'
                  ? ar
                    ? 'اختار الحساب'
                    : 'Pick an account'
                  : ar
                    ? 'اختار الصفحة'
                    : 'Pick a Page'}
              </p>
              {pages.map((page) => (
                <button
                  key={page.id}
                  type="button"
                  className="bz-btn bz-btn--ghost w-full justify-between"
                  disabled={Boolean(busy)}
                  onClick={() => onChoose(page.id)}
                >
                  <span>
                    {page.name}
                    {page.instagramUsername ? ` · @${page.instagramUsername}` : ''}
                  </span>
                  {busy === page.id ? <Loader2 size={14} className="animate-spin" /> : null}
                </button>
              ))}
            </div>
          ) : null}

          {error ? (
            <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">{error}</p>
          ) : null}
        </div>

        <div className="bz-modal__actions">
          {channel.connected ? (
            <button
              type="button"
              className="bz-btn bz-btn--danger"
              disabled={busy === platform}
              onClick={onDisconnect}
            >
              {busy === platform ? <Loader2 size={14} className="animate-spin" /> : <Link2Off size={14} />}
              {ar ? 'فصل' : 'Disconnect'}
            </button>
          ) : (
            <button
              type="button"
              className="bz-btn bz-btn--primary"
              disabled={busy === platform || !channel.available}
              onClick={onConnect}
            >
              {busy === platform ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
              {busy === platform ? (ar ? 'في انتظار ميتا…' : 'Waiting for Meta…') : ar ? 'ربط' : 'Connect'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
