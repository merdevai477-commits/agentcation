'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@clerk/nextjs'
import { Loader2, Pause, Play, Plus } from 'lucide-react'
import { setAutoReplyPaused } from '@/lib/bizniz/api'
import { platformLabel } from '@/lib/bizniz/platforms'
import { useLiveOverview } from '@/lib/bizniz/use-live-overview'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { MotionIn } from '@/components/bizniz/motion-in'
import { PlatformIcon } from '@/components/bizniz/platform-icon'
import { StatusDot } from '@/components/bizniz/status-dot'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'

function AutomationsInner() {
  const params = useSearchParams()
  const { getToken } = useAuth()
  const { t, ago } = useBizCopy()
  const { data: live, loading, refresh } = useLiveOverview()
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(params.get('new') === '1' ? t.newAutoNotice : '')
  const [error, setError] = useState('')

  const wa = live?.whatsapp
  const linking =
    wa?.session.status === 'connecting' || wa?.session.status === 'reconnecting' || wa?.session.status === 'qr'
  const paused = wa?.autoReplyPaused ?? false
  const status = !wa?.linked ? 'disconnected' : paused ? 'paused' : 'active'

  async function toggle(nextPaused: boolean) {
    if (!nextPaused && !wa?.linked) {
      setNotice(t.linkFirst)
      return
    }
    setSaving(true)
    setError('')
    try {
      await setAutoReplyPaused(() => getToken(), nextPaused)
      await refresh()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <MotionIn>
        <BiznizTopbar title={t.autoTitle} subtitle={t.autoPageSub} showNewAutomation={false} />
      </MotionIn>

      {notice ? (
        <MotionIn delay={40}>
          <p className="mb-4 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-2 text-xs text-violet-100">
            {notice}{' '}
            <button type="button" className="underline" onClick={() => setNotice('')}>
              {t.dismiss}
            </button>
          </p>
        </MotionIn>
      ) : null}
      {error ? (
        <p className="mb-4 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          {error}
        </p>
      ) : null}

      <MotionIn as="section" className="bz-card bz-glass overflow-x-auto" delay={80}>
        <table className="bz-table">
          <thead>
            <tr>
              <th>{t.colAutomation}</th>
              <th>{t.colPlatform}</th>
              <th>{t.colStatus}</th>
              <th>{t.colMessages}</th>
              <th>{t.colLastActivity}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-label={t.colAutomation} className="font-medium text-white">
                {t.waAgent}
                {wa?.accountLabel ? (
                  <span className="mt-0.5 block text-[11px] font-normal text-slate-500">{wa.accountLabel}</span>
                ) : null}
              </td>
              <td data-label={t.colPlatform}>
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <PlatformIcon id="whatsapp" size={14} />
                  {platformLabel('whatsapp')}
                </span>
              </td>
              <td data-label={t.colStatus}>
                {loading || linking ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-amber-200">
                    <Loader2 size={13} className="animate-spin" />
                    {linking ? t.linking : t.loading}
                  </span>
                ) : (
                  <StatusDot status={status} />
                )}
              </td>
              <td data-label={t.colMessages} className="text-slate-300">
                {loading ? '—' : (wa?.messagesThisMonth ?? 0).toLocaleString()}
              </td>
              <td data-label={t.colLastActivity} className="text-slate-500">
                {wa?.lastActivityAt ? ago(wa.lastActivityAt) : '—'}
              </td>
              <td data-label="">
                {status === 'active' ? (
                  <button
                    type="button"
                    className="bz-btn bz-btn--ghost"
                    disabled={saving}
                    onClick={() => void toggle(true)}
                  >
                    {saving ? <Loader2 size={13} className="animate-spin" /> : <Pause size={13} />} {t.pause}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="bz-btn bz-btn--ghost"
                    disabled={saving || loading}
                    onClick={() => void toggle(false)}
                  >
                    {saving ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} {t.resume}
                  </button>
                )}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">{t.pausedExplainer}</p>
      </MotionIn>

      <MotionIn delay={120} className="mt-4 flex flex-wrap gap-2">
        {!wa?.linked ? (
          <Link href="/dashboard/authenticate" className="bz-btn bz-btn--primary bz-btn--glow">
            <Plus size={15} /> {t.linkWhatsApp}
          </Link>
        ) : null}
        <button type="button" className="bz-btn bz-btn--ghost" onClick={() => setNotice(t.otherSoon)}>
          {t.newAutomation} · {t.comingSoon}
        </button>
      </MotionIn>
    </>
  )
}

export default function AutomationsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">…</p>}>
      <AutomationsInner />
    </Suspense>
  )
}
