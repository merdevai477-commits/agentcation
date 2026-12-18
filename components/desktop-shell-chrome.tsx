'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { ChevronLeft, ChevronRight, RefreshCw, RotateCw, SlidersHorizontal, Wifi, WifiOff } from 'lucide-react'
import { getDesktop } from '@/lib/desktop-bridge'

const ROUTE_LABELS: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/dashboard/messages': 'Messages',
  '/dashboard/integrations': 'Integrations',
  '/dashboard/incidents': 'Incidents',
  '/dashboard/investigate': 'Investigate',
  '/dashboard/repos': 'Repositories',
  '/dashboard/approvals': 'Approvals',
  '/dashboard/automation': 'Automation',
  '/dashboard/automations': 'Automations',
  '/dashboard/clients': 'Clients',
  '/dashboard/knowledge': 'Knowledge Base',
  '/dashboard/customize': 'Customize Agent',
  '/dashboard/monitoring': 'Monitoring',
  '/dashboard/settings': 'Settings',
  '/dashboard/preferences': 'Preferences',
  '/dashboard/usage': 'Usage',
  '/sign-in': 'Sign In',
  '/sign-up': 'Create Account',
  '/onboarding': 'Onboarding',
}

function labelForPath(pathname: string): string {
  if (ROUTE_LABELS[pathname]) return ROUTE_LABELS[pathname]!
  for (const [prefix, label] of Object.entries(ROUTE_LABELS)) {
    if (pathname.startsWith(`${prefix}/`)) return label
  }
  const seg = pathname.split('/').filter(Boolean).pop()
  if (!seg) return 'Workspace'
  return seg.replace(/-/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
}

/**
 * Integrated SaaS titlebar, route loading shimmer, smooth route transitions, and desktop settings popover.
 * Renders null on regular web browsers (zero overhead outside Electron).
 */
export function DesktopShellChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [isDesktop, setIsDesktop] = useState(false)
  const [version, setVersion] = useState('')
  const [serverHost, setServerHost] = useState('')
  const [online, setOnline] = useState(true)
  const [reloading, setReloading] = useState(false)
  const [transitioning, setTransitioning] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [autoLaunch, setAutoLaunch] = useState(false)
  const [savingAutoLaunch, setSavingAutoLaunch] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const desktop = getDesktop()
    if (!desktop) return
    setIsDesktop(true)
    document.body.classList.add('is-desktop-app')

    void desktop.getInfo().then((info) => {
      setVersion(info.version)
      try {
        setServerHost(new URL(info.serverUrl).host)
      } catch {
        setServerHost(info.serverUrl)
      }
    })
    void desktop.getAutoLaunch().then(setAutoLaunch).catch(() => {})

    setOnline(navigator.onLine)
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      document.body.classList.remove('is-desktop-app')
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // Trigger subtle progress shimmer + smooth entrance when route changes
  useEffect(() => {
    if (!isDesktop) return
    setTransitioning(true)
    const t = window.setTimeout(() => setTransitioning(false), 380)
    return () => window.clearTimeout(t)
  }, [pathname, isDesktop])

  // Close settings popover on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  if (!isDesktop) return <>{children}</>

  const toggleAutoLaunch = async () => {
    const desktop = getDesktop()
    if (!desktop || savingAutoLaunch) return
    const next = !autoLaunch
    setSavingAutoLaunch(true)
    setAutoLaunch(next)
    try {
      await desktop.setAutoLaunch(next)
    } catch {
      setAutoLaunch(!next)
    } finally {
      setSavingAutoLaunch(false)
    }
  }

  return (
    <>
      <header
        dir="ltr"
        className="desktop-titlebar-drag fixed inset-x-0 top-0 z-[9999] flex h-[38px] select-none items-center justify-between border-b border-white/[0.08] bg-[#09090b]/95 px-3 text-xs text-slate-300 backdrop-blur-md"
      >
        {/* Left: Brand + Nav controls */}
        <div className="desktop-titlebar-nodrag flex items-center gap-2">
          <a
            href="/dashboard"
            className="flex items-center gap-2 rounded-md px-1.5 py-1 transition hover:bg-white/[0.06]"
          >
            <img src="/logo.svg" alt="" className="h-4 w-4 object-contain" />
            <span className="font-semibold tracking-tight text-white">Agentication</span>
          </a>

          <div className="mx-1 h-3.5 w-px bg-white/10" />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="Back (Alt+Left)"
              onClick={() => window.history.back()}
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.08] hover:text-white active:scale-95"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              title="Forward (Alt+Right)"
              onClick={() => window.history.forward()}
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.08] hover:text-white active:scale-95"
            >
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              title="Reload (Ctrl+R)"
              onClick={() => {
                setReloading(true)
                window.location.reload()
              }}
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.08] hover:text-white active:scale-95"
            >
              <RotateCw size={12.5} className={reloading ? 'animate-spin text-sky-400' : ''} />
            </button>
          </div>
        </div>

        {/* Center: Route Pill */}
        <div className="pointer-events-none hidden items-center gap-2 sm:flex">
          <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-0.5 text-[11px] font-medium text-slate-300">
            {labelForPath(pathname)}
          </span>
        </div>

        {/* Right: Status + Desktop Settings (leaves 140px clear for native Windows titleBarOverlay buttons) */}
        <div className="desktop-titlebar-nodrag relative flex items-center gap-2 pr-[138px]" ref={menuRef}>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
              online
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
          >
            {online ? <Wifi size={10} /> : <WifiOff size={10} />}
            <span>{online ? 'Online' : 'Offline'}</span>
          </span>

          <button
            type="button"
            title="Desktop Preferences"
            onClick={() => setMenuOpen((o) => !o)}
            className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
              menuOpen ? 'bg-white/15 text-white' : 'text-slate-400 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <SlidersHorizontal size={13} />
          </button>

          {menuOpen && (
            <div className="desktop-popover-in absolute right-[138px] top-8 w-64 rounded-xl border border-white/12 bg-[#0e1017]/98 p-3.5 text-left shadow-2xl shadow-black/70 backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <span className="text-xs font-semibold text-white">Desktop App</span>
                {version && (
                  <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    v{version}
                  </span>
                )}
              </div>

              <div className="mt-3 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-200">Launch at startup</p>
                    <p className="text-[11px] text-slate-500">Start when Windows boots</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoLaunch}
                    disabled={savingAutoLaunch}
                    onClick={() => void toggleAutoLaunch()}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition ${
                      autoLaunch ? 'bg-sky-500' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                        autoLaunch ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    void getDesktop()?.checkForUpdates()
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1] hover:text-white"
                >
                  <RefreshCw size={12.5} />
                  <span>Check for updates</span>
                </button>
              </div>

              {serverHost && (
                <div className="mt-3 border-t border-white/[0.08] pt-2 text-[10px] text-slate-500">
                  Connected to <span className="font-mono text-slate-400">{serverHost}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Route transition progress shimmer */}
        {transitioning && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-transparent">
            <div className="desktop-progress-bar h-full w-1/2 bg-gradient-to-r from-transparent via-sky-400 to-indigo-400" />
          </div>
        )}
      </header>

      <div key={pathname} className="desktop-route-enter">
        {children}
      </div>
    </>
  )
}
