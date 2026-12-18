'use client'

import Link from 'next/link'
import { Languages, Plug, Sparkles } from 'lucide-react'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'

type Props = {
  title: string
  subtitle?: string
  eyebrow?: string
  showNewAutomation?: boolean
}

export function BiznizTopbar({ title, subtitle, eyebrow, showNewAutomation = true }: Props) {
  const { t, lang, toggle } = useBizCopy()
  return (
    <header className="bz-topbar bz-glass">
      <div className="min-w-0">
        <div className="bz-topbar__eyebrow">
          <Sparkles size={11} />
          {eyebrow || t.eyebrow}
        </div>
        <h1 className="bz-topbar__title">{title}</h1>
        {subtitle ? <p className="bz-topbar__sub">{subtitle}</p> : null}
      </div>
      <div className="bz-topbar__actions">
        <button type="button" className="bz-btn bz-btn--ghost" onClick={toggle}>
          <Languages size={14} />
          {t.langToggle}
        </button>
        {showNewAutomation ? (
          <Link href="/dashboard/authenticate" className="bz-btn bz-btn--primary bz-btn--glow">
            <Plug size={15} />
            {lang === 'ar' ? 'ربط قناة' : 'Connect channel'}
          </Link>
        ) : null}
      </div>
    </header>
  )
}
