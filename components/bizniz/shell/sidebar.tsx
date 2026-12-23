'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import {
  Bot,
  ChevronRight,
  Home,
  Menu,
  MessageSquare,
  Plug,
  Settings,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { BIZNIZ_NAV } from '@/lib/bizniz/customize-copy'
import { isDesktopApp } from '@/lib/desktop-bridge'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { cn } from '@/lib/utils'

type Props = {
  userName: string
  companyName?: string
  unreadCount?: number
}

export function BiznizSidebar({ userName, companyName, unreadCount = 0 }: Props) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [inDesktop, setInDesktop] = useState(false)
  const { lang } = useBiznizLang()
  const { user } = useUser()
  const nav = BIZNIZ_NAV[lang]

  useEffect(() => {
    setInDesktop(isDesktopApp())
  }, [])

  const stored = user?.unsafeMetadata?.fullName
  const displayName =
    (typeof stored === 'string' && stored.trim()) || user?.fullName?.trim() || userName
  const initial = displayName.trim().charAt(0).toUpperCase() || 'U'
  const photo = user?.hasImage ? user.imageUrl : null
  const NAV = [
    { href: '/dashboard', label: nav.home, icon: Home, exact: true },
    { href: '/dashboard/messages', label: nav.messages, icon: MessageSquare, badge: unreadCount },
    { href: '/dashboard/clients', label: nav.clients, icon: Users },
    { href: '/dashboard/customize', label: nav.customize, icon: SlidersHorizontal },
    { href: '/dashboard/devuse', label: nav.devuse, icon: Bot },
    { href: '/dashboard/authenticate', label: nav.authenticate, icon: Plug },
    { href: '/dashboard/settings', label: nav.settings, icon: Settings },
  ]

  const Nav = (
    <>
      <Link href="/dashboard" className="bz-sidebar__brand" onClick={() => setOpen(false)}>
        <span className="bz-sidebar__mark bz-sidebar__mark--logo">
          <img src="/logo-mark.svg" alt="" width={28} height={28} />
        </span>
        <div>
          <p className="bz-sidebar__title">{nav.brandTitle}</p>
          <p className="bz-sidebar__sub">{nav.brandSub}</p>
        </div>
      </Link>

      <nav className="bz-sidebar__nav" aria-label={nav.brandTitle} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        {NAV.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn('bz-nav-link', active && 'is-active')}
              onClick={() => setOpen(false)}
            >
              <span className="bz-nav-link__icon">
                <Icon size={16} strokeWidth={active ? 2.25 : 1.85} />
              </span>
              <span className="flex-1 truncate">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
              {active ? <span className="bz-nav-link__glow" aria-hidden /> : null}
            </Link>
          )
        })}
      </nav>

      <div className="bz-sidebar__footer">
        <Link href="/dashboard/settings" className="bz-user-chip bz-glass" onClick={() => setOpen(false)}>
          <span className="bz-avatar">
            {photo ? <img src={photo} alt="" /> : initial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{displayName}</p>
            <p className="truncate text-[11px] text-slate-500">
              {companyName ? `${companyName} · ${nav.owner}` : nav.owner}
            </p>
          </div>
          <ChevronRight size={14} className="text-slate-500 rtl:rotate-180" />
        </Link>
        {!inDesktop ? (
          <Link href="/" className="bz-back-site" onClick={() => setOpen(false)}>
            {nav.backSite}
          </Link>
        ) : null}
      </div>
    </>
  )

  const tabs = [
    { href: '/dashboard', label: nav.home, icon: Home, exact: true },
    { href: '/dashboard/messages', label: nav.messages, icon: MessageSquare },
    { href: '/dashboard/clients', label: nav.clients, icon: Users },
    { href: '/dashboard/authenticate', label: nav.authenticate, icon: Plug },
  ]

  const isDevuseRoute = pathname.startsWith('/dashboard/devuse')

  return (
    <>
      {!isDevuseRoute ? (
        <header className="bz-mobile-bar">
          <button
            type="button"
            className="bz-mobile-toggle bz-glass"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
          <span className="bz-mobile-bar__title">{nav.brandTitle}</span>
        </header>
      ) : null}
      {open ? (
        <button type="button" className="bz-backdrop" aria-label="Close" onClick={() => setOpen(false)} />
      ) : null}
      <aside className={cn('bz-sidebar bz-glass-side', open && 'is-open')}>{Nav}</aside>
      {!isDevuseRoute ? (
        <nav className="bz-tabbar" aria-label={nav.brandTitle}>
          {tabs.map((item) => {
            const active = 'exact' in item && item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)
            const Icon = item.icon
            return (
              <Link key={item.href} href={item.href} className={cn(active && 'is-active')} onClick={() => setOpen(false)}>
                <Icon size={18} strokeWidth={active ? 2.25 : 1.75} />
                <span>{item.label}</span>
              </Link>
            )
          })}
          <button type="button" onClick={() => setOpen(true)}>
            <Menu size={18} />
            <span>{lang === 'ar' ? 'المزيد' : 'More'}</span>
          </button>
        </nav>
      ) : null}
    </>
  )
}
