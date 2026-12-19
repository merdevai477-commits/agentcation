'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BiznizLangProvider, useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { DoctorWorkspaceProvider } from '@/components/dave/workspace-context'
import {
  claimWatchReportNotification,
  claimWatchSummaryNotification,
  daveApi,
  markWatchReportSeen,
  markWatchSummarySeen,
  useDaveStatus,
} from '@/lib/dave/live-api'
import { isDesktopApp, sendDesktopNotification } from '@/lib/desktop-bridge'
import { DaveCommandPalette } from './command-palette'
import { DaveSidebar } from './sidebar'

type Props = {
  userName: string
  companyName?: string
  children: ReactNode
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { lang, isRtl } = useBiznizLang()
  const { data: status, refresh } = useDaveStatus()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const prevCounts = useRef<{ incidents: number; approvals: number } | null>(null)
  const watchInitialized = useRef(false)

  // Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Background status refresh every 60s so badges & desktop alerts stay live
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 60_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  // Poll watch reports every 30s for rich desktop error notifications (deduplicated with LiveMonitoringPage)
  useEffect(() => {
    let cancelled = false
    const checkWatch = async () => {
      try {
        const res = await daveApi.getWatch()
        if (cancelled) return
        const latest = res.session?.reports[0]
        const summary = res.session?.finalSummary
        if (!watchInitialized.current) {
          watchInitialized.current = true
          markWatchReportSeen(latest?.id)
          markWatchSummarySeen(summary?.id)
          return
        }
        if (latest && latest.hasError && isDesktopApp()) {
          const payload = claimWatchReportNotification(latest)
          if (payload) {
            void sendDesktopNotification(payload.title, payload.body, payload.route)
            void refresh()
          }
        }
        if (summary && isDesktopApp()) {
          const summaryPayload = claimWatchSummaryNotification(summary)
          if (summaryPayload) {
            void sendDesktopNotification(summaryPayload.title, summaryPayload.body, summaryPayload.route)
          }
        }
      } catch {
        /* ignore background polling errors */
      }
    }
    void checkWatch()
    const timer = window.setInterval(() => void checkWatch(), 30_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [refresh])

  // Native Windows notifications when a new Incident or PR Proposal arrives
  useEffect(() => {
    if (!status) return
    const next = {
      incidents: status.counts.openIncidents,
      approvals: status.counts.pendingApprovals,
    }
    const prev = prevCounts.current
    prevCounts.current = next
    if (!prev || !isDesktopApp()) return

    if (next.approvals > prev.approvals) {
      void sendDesktopNotification(
        lang === 'ar' ? 'مقترح PR جديد جاهز للمراجعة' : 'New PR fix ready for review',
        lang === 'ar'
          ? 'Dev Doctor جهّز تعديل كود جديد — اضغط لمراجعة الـ Diff.'
          : 'Dev Doctor prepared a code fix — click to review the diff.',
        '/dashboard/approvals',
      )
    } else if (next.incidents > prev.incidents) {
      void sendDesktopNotification(
        lang === 'ar' ? 'تم رصد خطأ جديد في الإنتاج' : 'New production incident detected',
        lang === 'ar'
          ? 'وصل تنبيه جديد من Sentry — اضغط لفتح الحوادث.'
          : 'A new Sentry incident arrived — click to investigate.',
        '/dashboard/incidents',
      )
    }
  }, [lang, status])

  return (
    <div className="dv-shell dark" data-theme="dark" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="dv-ambiance" aria-hidden>
        <span className="dv-ambiance__orb dv-ambiance__orb--cyan" />
        <span className="dv-ambiance__orb dv-ambiance__orb--violet" />
        <span className="dv-ambiance__orb dv-ambiance__orb--deep" />
        <span className="dv-ambiance__grid" />
      </div>
      <DaveSidebar status={status} onOpenCommandPalette={() => setPaletteOpen(true)} />
      <div className="dv-main">
        <div className="dv-main__inner">{children}</div>
      </div>
      <DaveCommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}

export function DaveAppShell({ userName, companyName, children }: Props) {
  return (
    <BiznizLangProvider>
      <DoctorWorkspaceProvider userName={userName} companyName={companyName}>
        <ShellFrame>{children}</ShellFrame>
      </DoctorWorkspaceProvider>
    </BiznizLangProvider>
  )
}
