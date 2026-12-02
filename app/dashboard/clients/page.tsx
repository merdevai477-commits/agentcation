'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@clerk/nextjs'
import { Loader2 } from 'lucide-react'
import { fetchClients, type LiveClient } from '@/lib/bizniz/api'
import { useBizEvents } from '@/lib/bizniz/use-biz-events'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { MotionIn } from '@/components/bizniz/motion-in'
import { PlatformIcon } from '@/components/bizniz/platform-icon'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'
import { cn } from '@/lib/utils'

export default function ClientsPage() {
  const { getToken, isSignedIn } = useAuth()
  const { t, ago } = useBizCopy()
  const [clients, setClients] = useState<LiveClient[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')

  const load = useCallback(async () => {
    if (!isSignedIn) {
      setLoading(false)
      return
    }
    try {
      setClients(await fetchClients(() => getToken()))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [getToken, isSignedIn])

  useEffect(() => {
    void load()
  }, [load])
  useBizEvents((type) => {
    if (type === 'message') void load()
  })

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return clients
    return clients.filter((c) =>
      `${c.name} ${c.phone} ${c.lastPreview}`.toLowerCase().includes(needle),
    )
  }, [clients, q])

  return (
    <>
      <MotionIn>
        <BiznizTopbar title={t.clients} subtitle={t.clientsSub} showNewAutomation={false} />
      </MotionIn>

      <MotionIn delay={60} className="mb-4 flex flex-wrap items-center gap-2">
        <input
          className="bz-search"
          placeholder={t.searchClients}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {!loading ? (
          <span className="text-xs text-slate-500">
            {clients.length.toLocaleString()} {t.waContacts}
          </span>
        ) : null}
      </MotionIn>

      {error ? (
        <p className="mb-4 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          {error}
        </p>
      ) : null}

      <MotionIn as="section" className="bz-card bz-glass overflow-x-auto" delay={100}>
        <table className="bz-table">
          <thead>
            <tr>
              <th>{t.colClient}</th>
              <th>{t.colPhone}</th>
              <th>{t.colLastMessage}</th>
              <th>{t.colMessages}</th>
              <th>{t.colAi}</th>
              <th>{t.colWhen}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id}>
                <td data-label={t.colClient}>
                  <div className="flex items-center gap-2">
                    <span className="bz-avatar bz-avatar--sm">{c.initials}</span>
                    <span className="text-white">{c.name}</span>
                    {c.platforms.map((p) => (
                      <PlatformIcon key={p} id={p} size={13} />
                    ))}
                  </div>
                </td>
                <td data-label={t.colPhone} className="text-slate-400" dir="ltr">
                  {c.phone}
                </td>
                <td data-label={t.colLastMessage} className="max-w-[18rem] truncate text-slate-400">
                  {c.lastPreview}
                </td>
                <td data-label={t.colMessages} className="text-slate-300">
                  {c.messageCount.toLocaleString()}
                </td>
                <td data-label={t.colAi}>
                  <span
                    className={cn(
                      'text-xs',
                      c.aiState === 'on' ? 'text-emerald-400' : 'text-amber-300',
                    )}
                  >
                    {t.aiState[c.aiState]}
                  </span>
                </td>
                <td data-label={t.colWhen} className="text-slate-500">
                  {ago(c.lastMessageAt)}
                </td>
                <td data-label="">
                  <Link href={`/dashboard/messages?c=${c.conversationId}`} className="bz-link">
                    {t.open}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading ? (
          <p className="flex items-center justify-center gap-2 px-2 py-8 text-sm text-slate-500">
            <Loader2 size={14} className="animate-spin" /> {t.loading}
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-2 py-8 text-center text-sm text-slate-500">
            {clients.length ? t.noClientsMatch : t.noClients}
          </p>
        ) : null}
      </MotionIn>
    </>
  )
}
