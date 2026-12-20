'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Activity,
  AlertTriangle,
  Bot,
  FolderGit2,
  GitPullRequest,
  Home,
  Plug,
  Search,
  Settings,
} from 'lucide-react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'

interface CommandItem {
  id: string
  href: string
  label: string
  hint: string
  keywords: string
  icon: typeof Home
}

export function DaveCommandPalette({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const { lang } = useBiznizLang()
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const items = useMemo<CommandItem[]>(
    () => [
      {
        id: 'overview',
        href: '/dashboard',
        label: lang === 'ar' ? 'النظرة العامة' : 'Overview',
        hint: '/dashboard',
        keywords: 'home overview status summary',
        icon: Home,
      },
      {
        id: 'incidents',
        href: '/dashboard/incidents',
        label: lang === 'ar' ? 'الحوادث والأخطاء' : 'Incidents',
        hint: '/dashboard/incidents',
        keywords: 'errors sentry crashes alerts bugs',
        icon: AlertTriangle,
      },
      {
        id: 'approvals',
        href: '/dashboard/approvals',
        label: lang === 'ar' ? 'موافقات الـ PRs' : 'PR Approvals',
        hint: '/dashboard/approvals',
        keywords: 'pull request diff review merge code fix',
        icon: GitPullRequest,
      },
      {
        id: 'monitoring',
        href: '/dashboard/monitoring',
        label: lang === 'ar' ? 'اللوجات الحية' : 'Live Logs',
        hint: '/dashboard/monitoring',
        keywords: 'logs railway monitoring stream output',
        icon: Activity,
      },
      {
        id: 'devuse',
        href: '/dashboard/devuse',
        label: 'Devuse',
        hint: '/dashboard/devuse',
        keywords: 'devuse chat agent ai assistant',
        icon: Bot,
      },
      {
        id: 'projects',
        href: '/dashboard/projects',
        label: lang === 'ar' ? 'المستودعات (Repos)' : 'Repositories',
        hint: '/dashboard/projects',
        keywords: 'github repos codebases projects sync',
        icon: FolderGit2,
      },
      {
        id: 'integrations',
        href: '/dashboard/integrations',
        label: lang === 'ar' ? 'الربط والتكاملات' : 'Integrations',
        hint: '/dashboard/integrations',
        keywords: 'connect github railway sentry oauth webhook',
        icon: Plug,
      },
      {
        id: 'settings',
        href: '/dashboard/preferences',
        label: lang === 'ar' ? 'الإعدادات' : 'Settings',
        hint: '/dashboard/preferences',
        keywords: 'account preferences language theme',
        icon: Settings,
      },
    ],
    [lang],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.hint.toLowerCase().includes(q) ||
        i.keywords.includes(q),
    )
  }, [items, query])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setSelectedIndex(0)
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0))
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault()
        router.push(filtered[selectedIndex]!.href)
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtered, onClose, open, router, selectedIndex])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-start justify-center bg-black/65 px-4 pt-[14vh] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="desktop-popover-in w-full max-w-lg overflow-hidden rounded-2xl border border-white/12 bg-[#0c0e15] shadow-2xl shadow-black/80">
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3">
          <Search size={16} className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'انتقل إلى صفحة أو أداة…' : 'Jump to Incidents, PRs, Live Logs, Repos…'}
            className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        <ul className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">
              {lang === 'ar' ? 'لا توجد نتائج مطابقة' : 'No matching commands'}
            </li>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon
              const active = idx === selectedIndex
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      router.push(item.href)
                      onClose()
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                      active ? 'bg-sky-500/15 text-white' : 'text-slate-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon size={15} className={active ? 'text-sky-400' : 'text-slate-400'} />
                      <span className="font-medium">{item.label}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{item.hint}</span>
                  </button>
                </li>
              )
            })
          )}
        </ul>
      </div>
    </div>
  )
}
