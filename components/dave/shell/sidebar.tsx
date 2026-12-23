'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Bot,
  FolderGit2,
  GitPullRequest,
  Home,
  Menu,
  Plug,
  Search,
  Settings,
  X,
} from 'lucide-react'
import { daveCopy } from '@/lib/dave/copy'
import { doctorCopy } from '@/lib/dave/doctor-copy'
import type { DaveStatus } from '@/lib/dave/live-api'
import { isDesktopApp } from '@/lib/desktop-bridge'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { useDoctorWorkspace } from '@/components/dave/workspace-context'
import { AccountMenu } from './menus'
import { cn } from '@/lib/utils'

type NavItem = {
  href: string
  label: string
  icon: typeof Home
  badge?: number
  badgeTone?: 'amber' | 'sky'
}

export function DaveSidebar({
  status,
  onOpenCommandPalette,
}: {
  status?: DaveStatus | null
  onOpenCommandPalette?: () => void
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [inDesktop, setInDesktop] = useState(false)
  const { lang } = useBiznizLang()
  const t = daveCopy(lang)
  const copy = doctorCopy(lang)
  const { companyName, userName } = useDoctorWorkspace()

  useEffect(() => {
    setInDesktop(isDesktopApp())
  }, [])

  const openIncidents = status?.counts.openIncidents ?? 0
  const pendingApprovals = status?.counts.pendingApprovals ?? 0
  const connectedCount =
    (status?.github?.status === 'connected' ? 1 : 0) +
    (status?.railway?.status === 'connected' ? 1 : 0) +
    (status?.sentry?.status === 'connected' ? 1 : 0)

  const GROUPS: { id: 'operate' | 'system'; title: string; items: NavItem[] }[] = [
    {
      id: 'operate',
      title: lang === 'ar' ? 'التشغيل' : 'Operate',
      items: [
        { href: '/dashboard', label: copy.nav.overview, icon: Home },
        {
          href: '/dashboard/incidents',
          label: copy.nav.incidents,
          icon: AlertTriangle,
          badge: openIncidents,
          badgeTone: 'amber',
        },
        {
          href: '/dashboard/approvals',
          label: lang === 'ar' ? 'موافقات الـ PRs' : 'PR Approvals',
          icon: GitPullRequest,
          badge: pendingApprovals,
          badgeTone: 'sky',
        },
        {
          href: '/dashboard/monitoring',
          label: lang === 'ar' ? 'اللوجات الحية' : 'Live Logs',
          icon: Activity,
        },
        {
          href: '/dashboard/devuse',
          label: 'Devuse',
          icon: Bot,
        },
      ],
    },
    {
      id: 'system',
      title: lang === 'ar' ? 'النظام' : 'Workspace',
      items: [
        {
          href: '/dashboard/projects',
          label: lang === 'ar' ? 'المستودعات' : 'Repositories',
          icon: FolderGit2,
        },
        {
          href: '/dashboard/integrations',
          label: copy.nav.integrations,
          icon: Plug,
        },
        {
          href: '/dashboard/preferences',
          label: copy.nav.settings,
          icon: Settings,
        },
      ],
    },
  ]

  const Nav = (
    <>
      <Link href="/dashboard" className="dv-sidebar__brand" onClick={() => setOpen(false)}>
        <span className="dv-sidebar__mark">
          <img src="/logo-mark.svg" alt="" width={28} height={28} />
        </span>
        <div>
          <p className="dv-sidebar__title">{t.brandTitle}</p>
          <p className="dv-sidebar__sub">{t.brandSub}</p>
        </div>
      </Link>

      <div className="dv-ws flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="dv-form-hint">{copy.workspace}</p>
          <strong className="block truncate">{companyName || userName}</strong>
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-300"
          title="Connected integrations (GitHub / Railway / Sentry)"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${connectedCount > 0 ? 'bg-emerald-400' : 'bg-slate-500'}`}
          />
          {connectedCount}/3
        </span>
      </div>

      {onOpenCommandPalette ? (
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            onOpenCommandPalette()
          }}
          className="mb-3 flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-white/15 hover:bg-white/[0.06] hover:text-slate-200"
        >
          <span className="flex items-center gap-2">
            <Search size={13} />
            <span>{lang === 'ar' ? 'انتقال سريع…' : 'Quick jump…'}</span>
          </span>
          <kbd className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            Ctrl K
          </kbd>
        </button>
      ) : null}

      <nav className="dv-sidebar__nav" aria-label={t.brandTitle}>
        {GROUPS.map((group) => (
          <div key={group.id} className="dv-nav-group">
            <p>{group.title}</p>
            {group.items.map((item) => {
              const active =
                item.href === '/dashboard'
                  ? pathname === '/dashboard'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`)
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn('dv-nav-link', active && 'is-active')}
                  aria-current={active ? 'page' : undefined}
                  title={item.label}
                  onClick={() => setOpen(false)}
                >
                  <span className="dv-nav-link__icon">
                    <Icon size={15} strokeWidth={active ? 2.25 : 1.75} />
                  </span>
                  <span className="dv-nav-link__label flex-1 truncate">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={cn(
                        'inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold',
                        item.badgeTone === 'amber'
                          ? 'bg-amber-400/20 text-amber-300'
                          : 'bg-sky-500 text-slate-950',
                      )}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="dv-sidebar__footer">
        <AccountMenu compact />
        {!inDesktop ? (
          <Link href="/" className="dv-back-site" onClick={() => setOpen(false)}>
            {t.backSite}
          </Link>
        ) : null}
      </div>
    </>
  )

  const isDevuseRoute = pathname.startsWith('/dashboard/devuse')

  return (
    <>
      {!isDevuseRoute ? (
        <header className="dv-mobile-bar">
          <button
            type="button"
            className="dv-mobile-toggle"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
          <Link href="/dashboard" className="dv-mobile-brand">
            <img src="/logo-mark.svg" alt="" width={20} height={20} />
            <span>{t.brandTitle}</span>
          </Link>
        </header>
      ) : null}

      <aside className="dv-sidebar dv-sidebar--desk">{Nav}</aside>

      {open ? (
        <div className="dv-drawer" onClick={() => setOpen(false)}>
          <aside className="dv-sidebar dv-drawer__panel is-open" onClick={(e) => e.stopPropagation()}>
            {Nav}
          </aside>
        </div>
      ) : null}
    </>
  )
}
