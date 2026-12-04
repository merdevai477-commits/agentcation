'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { useAuth } from '@clerk/nextjs'
import { ArrowUpRight, Check, ChevronRight, Loader2, PauseCircle, TrendingUp, Users } from 'lucide-react'
import { setAutoReplyPaused } from '@/lib/bizniz/api'
import { formatDuration } from '@/lib/bizniz/dashboard-copy'
import { PLATFORMS, platformLabel } from '@/lib/bizniz/platforms'
import { useLiveOverview } from '@/lib/bizniz/use-live-overview'
import type { ConnectedApp } from '@/lib/bizniz/types'
import { AppDetailModal } from './app-detail-modal'
import { MotionIn } from './motion-in'
import { PlatformIcon } from './platform-icon'
import { StatusDot } from './status-dot'
import { BiznizTopbar } from './shell/topbar'
import { useBizCopy } from './use-biz-copy'
import { cn } from '@/lib/utils'

type Props = {
  userName: string
}

const noop = () => undefined

export function HomeDashboard({ userName }: Props) {
  const { getToken } = useAuth()
  const { t, lang, ago } = useBizCopy()
  const { data: live, loading, refresh } = useLiveOverview()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [resuming, setResuming] = useState(false)

  const wa = live?.whatsapp
  const linking =
    wa?.session.status === 'connecting' || wa?.session.status === 'reconnecting' || wa?.session.status === 'qr'

  const whatsappApp: ConnectedApp = {
    id: 'whatsapp',
    platformId: 'whatsapp',
    status: wa?.status || 'disconnected',
    accountLabel: wa?.accountLabel,
    automationPaused: wa?.autoReplyPaused ?? false,
    messagesThisMonth: wa?.messagesThisMonth ?? 0,
    messageDeltaPct: wa?.messageDeltaPct,
  }

  const chart = useMemo(() => {
    if (live?.chart?.length) return live.chart
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date()
      d.setUTCDate(d.getUTCDate() - (13 - i))
      return {
        date: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        value: 0,
      }
    })
  }, [live])

  const max = Math.max(...chart.map((c) => c.value), 1)
  const recentLogs = live?.recentLogs || []
  const clients = live?.clients || []
  const metrics = live?.metrics
  const setup = live?.setup
  const setupSteps = setup
    ? [
        { done: setup.whatsappLinked, label: t.setupLink, href: '/dashboard/authenticate' },
        { done: setup.storyReady, label: t.setupStory, href: '/dashboard/customize' },
        { done: setup.hasConversations, label: t.setupFirst, href: '/dashboard/messages' },
      ]
    : []
  const setupComplete = setupSteps.every((s) => s.done)

  async function resumeAgent() {
    setResuming(true)
    try {
      await setAutoReplyPaused(() => getToken(), false)
      await refresh()
    } finally {
      setResuming(false)
    }
  }

  return (
    <>
      <MotionIn>
        <BiznizTopbar title={t.welcome(userName.split(' ')[0] || userName)} subtitle={t.homeSub} />
      </MotionIn>

      {wa?.linked && wa.autoReplyPaused ? (
        <MotionIn delay={20}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
            <span className="inline-flex items-center gap-2">
              <PauseCircle size={14} /> {t.agentPausedBanner}
            </span>
            <button
              type="button"
              className="bz-btn bz-btn--ghost"
              disabled={resuming}
              onClick={() => void resumeAgent()}
            >
              {resuming ? <Loader2 size={13} className="animate-spin" /> : null}
              {t.resumeNow}
            </button>
          </div>
        </MotionIn>
      ) : null}

      {setup && !setupComplete ? (
        <MotionIn as="section" className="bz-card bz-glass mb-4" delay={30}>
          <div className="bz-card__head">
            <h2>{t.setupTitle}</h2>
            <span className="bz-chip">
              {setupSteps.filter((s) => s.done).length}/{setupSteps.length}
            </span>
          </div>
          <ol className="grid gap-2 sm:grid-cols-3">
            {setupSteps.map((step, i) => (
              <li key={step.href}>
                <Link
                  href={step.href}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition',
                    step.done
                      ? 'border-emerald-400/20 bg-emerald-500/5 text-slate-400'
                      : 'border-white/10 bg-white/[0.02] text-white hover:border-violet-400/40',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold',
                      step.done ? 'bg-emerald-500/20 text-emerald-300' : 'bg-violet-500/20 text-violet-200',
                    )}
                  >
                    {step.done ? <Check size={12} /> : i + 1}
                  </span>
                  <span className="flex-1">{step.label}</span>
                  <span className="text-[11px] text-slate-500">{step.done ? t.setupDone : t.setupGo}</span>
                </Link>
              </li>
            ))}
          </ol>
        </MotionIn>
      ) : null}

      <div className="bz-home-grid">
        <MotionIn as="section" className="bz-card bz-glass bz-span-8" delay={40}>
          <div className="bz-card__head">
            <div>
              <h2>{t.autoTitle}</h2>
              <p className="bz-card__meta">{t.autoMeta}</p>
            </div>
            <span className="bz-chip">{t.thisMonth}</span>
          </div>
          {!loading && !wa?.linked && !wa?.messagesThisMonth ? (
            <Empty text={t.connectWaEmpty} cta={t.goAuthenticate} href="/dashboard/authenticate" />
          ) : (
            <div className="bz-platform-grid">
              <Link href="/dashboard/messages" className="group bz-platform-card">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="bz-platform-card__icon">
                      <PlatformIcon id="whatsapp" size={18} />
                    </span>
                    <span className="text-sm font-medium text-white">{platformLabel('whatsapp')}</span>
                  </div>
                  <ArrowUpRight size={14} className="text-slate-500 transition group-hover:text-violet-300" />
                </div>
                <p className="bz-platform-card__value">
                  {loading ? (
                    <Loader2 size={18} className="animate-spin text-slate-400" />
                  ) : (
                    (wa?.messagesThisMonth ?? 0).toLocaleString()
                  )}
                </p>
                <div className="mt-1 flex items-center justify-between text-xs">
                  {wa && wa.messagesThisMonth > 0 ? (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 font-medium',
                        wa.messageDeltaPct >= 0 ? 'text-emerald-400' : 'text-rose-300',
                      )}
                    >
                      <TrendingUp size={11} className={wa.messageDeltaPct < 0 ? 'rotate-180' : ''} />
                      {Math.abs(wa.messageDeltaPct)}%
                    </span>
                  ) : (
                    <StatusDot status={whatsappApp.status} />
                  )}
                  <span className="text-slate-500">{t.messagesWord}</span>
                </div>
              </Link>
            </div>
          )}
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass bz-span-4" delay={80}>
          <div className="bz-card__head">
            <h2>{t.connectedApps}</h2>
          </div>
          <ul className="space-y-1">
            {PLATFORMS.map((p) =>
              p.connectorAvailable ? (
                <li key={p.id}>
                  <button type="button" className="bz-row" onClick={() => setDetailsOpen(true)}>
                    <span className="bz-platform-card__icon bz-platform-card__icon--sm">
                      <PlatformIcon id={p.id} size={15} />
                    </span>
                    <span className="flex-1 text-start text-sm text-slate-200">
                      {p.name}
                      {wa?.accountLabel ? (
                        <span className="mt-0.5 block truncate text-[10px] text-slate-500" dir="ltr">
                          {wa.accountLabel}
                        </span>
                      ) : null}
                    </span>
                    {linking ? (
                      <Loader2 size={14} className="animate-spin text-amber-300" />
                    ) : (
                      <StatusDot status={whatsappApp.status} />
                    )}
                    <ChevronRight size={14} className="text-slate-600 rtl:rotate-180" />
                  </button>
                </li>
              ) : p.connectPath ? (
                <li key={p.id}>
                  <Link href={p.connectPath} className="bz-row">
                    <span className="bz-platform-card__icon bz-platform-card__icon--sm">
                      <PlatformIcon id={p.id} size={15} />
                    </span>
                    <span className="flex-1 text-start text-sm text-slate-200">{p.name}</span>
                    <span className="text-[10px] text-slate-400">{t.connect}</span>
                    <ChevronRight size={14} className="text-slate-600 rtl:rotate-180" />
                  </Link>
                </li>
              ) : (
                <li key={p.id} className="bz-row cursor-default opacity-60">
                  <span className="bz-platform-card__icon bz-platform-card__icon--sm">
                    <PlatformIcon id={p.id} size={15} />
                  </span>
                  <span className="flex-1 text-start text-sm text-slate-400">{p.name}</span>
                  <span className="text-[10px] text-slate-500">{t.comingSoon}</span>
                </li>
              ),
            )}
          </ul>
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass bz-span-8" delay={120}>
          <div className="bz-card__head">
            <div>
              <h2>{t.totalMessages}</h2>
              <p className="bz-card__meta">{t.totalMeta}</p>
            </div>
            <span className="bz-chip">{t.last14}</span>
          </div>
          <div className="bz-chart" role="img" aria-label={t.chartLabel}>
            {chart.map((point, i) => (
              <div key={point.date} className="bz-chart__col">
                <div
                  className="bz-chart__bar"
                  style={
                    {
                      '--bar-h': `${Math.max(10, (point.value / max) * 100)}%`,
                      transitionDelay: `${i * 40}ms`,
                    } as CSSProperties
                  }
                  title={`${point.label}: ${point.value}`}
                />
                <span>{point.label.replace(/^[A-Za-z]+ /, '')}</span>
              </div>
            ))}
          </div>
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass bz-span-4" delay={160}>
          <div className="bz-card__head">
            <div>
              <h2>{t.metricsTitle}</h2>
              <p className="bz-card__meta">{t.metricsMeta}</p>
            </div>
          </div>
          <dl className="space-y-2 text-sm">
            <Metric label={t.avgResponse} value={formatDuration(lang, metrics?.avgResponseSec ?? null)} />
            <Metric label={t.aiReplies} value={(metrics?.aiReplies ?? 0).toLocaleString()} />
            <Metric label={t.ownerReplies} value={(metrics?.ownerReplies ?? 0).toLocaleString()} />
            <Metric
              label={t.fallbackReplies}
              value={(metrics?.fallbackReplies ?? 0).toLocaleString()}
              hint={t.fallbackHint}
              warn={(metrics?.fallbackReplies ?? 0) > 0}
            />
            <Metric label={t.quietChats} value={(metrics?.quietChats ?? 0).toLocaleString()} />
          </dl>
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass bz-span-8" delay={200}>
          <div className="bz-card__head">
            <h2>{t.recentLogs}</h2>
            <Link href="/dashboard/messages" className="bz-link">
              {t.viewAll}
            </Link>
          </div>
          {recentLogs.length === 0 ? (
            <p className="px-1 py-8 text-center text-xs text-slate-500">{loading ? t.loading : t.logsEmpty}</p>
          ) : (
            <ul className="space-y-1.5">
              {recentLogs.slice(0, 6).map((log) => (
                <li key={log.id}>
                  <Link href={`/dashboard/messages?c=${log.conversationId}`} className="bz-log-row">
                    <span className="bz-avatar">{log.initials}</span>
                    <span className="w-28 truncate text-sm text-white">{log.clientName}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-400" dir="auto">
                      “{log.customerMessage}”
                    </span>
                    <span className="hidden text-violet-400/70 sm:inline rtl:rotate-180">→</span>
                    <span
                      className={cn(
                        'hidden min-w-0 flex-1 truncate text-xs sm:block',
                        log.responder === 'owner' ? 'text-emerald-200/85' : 'text-violet-200/85',
                      )}
                      dir="auto"
                    >
                      {log.responder === 'owner' ? `${t.you}: ` : ''}
                      {log.aiResponse || '—'}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-500">{ago(log.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass bz-span-4" delay={240}>
          <div className="bz-card__head">
            <h2>{t.clients}</h2>
            <Link href="/dashboard/clients" className="bz-icon-btn bz-icon-btn--sm" aria-label={t.clients}>
              <ChevronRight size={14} className="rtl:rotate-180" />
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <div className="bz-clients-orb">
              <Users size={22} />
            </div>
            <div>
              <div className="bz-avatar-stack mb-2">
                {(clients.length ? clients : [{ initials: '?' }]).slice(0, 4).map((c, i) => (
                  <span key={`${c.initials}-${i}`} className="bz-avatar bz-avatar--sm">
                    {c.initials}
                  </span>
                ))}
              </div>
              <p className="text-3xl font-semibold tracking-tight text-white">
                {(wa?.clientCount ?? 0).toLocaleString()}
              </p>
              <p className="text-xs font-medium text-emerald-400">{t.waContacts}</p>
              <p className="mt-1 text-[10px] text-slate-500">{t.fromSession}</p>
            </div>
          </div>
        </MotionIn>
      </div>

      <AppDetailModal
        app={detailsOpen ? whatsappApp : null}
        onClose={() => setDetailsOpen(false)}
        onPause={noop}
        onResume={noop}
        onDisconnect={noop}
      />
    </>
  )
}

function Metric({ label, value, hint, warn }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/5 pb-2" title={hint}>
      <dt className="text-slate-400">{label}</dt>
      <dd className={cn('font-semibold', warn ? 'text-rose-300' : 'text-white')}>{value}</dd>
    </div>
  )
}

function Empty({ text, cta, href }: { text: string; cta: string; href: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-4 py-10 text-center text-sm text-slate-400">
      <p>{text}</p>
      <Link href={href} className="bz-link mt-3 inline-flex items-center gap-1">
        {cta} <ArrowUpRight size={12} />
      </Link>
    </div>
  )
}
