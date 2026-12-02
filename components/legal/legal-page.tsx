'use client'

import { useEffect } from 'react'
import { BrandLogo } from '@/components/brand-logo'
import { I18nProvider, LangSwitch, useI18n } from '@/components/i18n'
import { CONTACT_EMAIL, LEGAL_UPDATED, legalDocs, type LegalDocKey } from '@/lib/legal-copy'

const LINKS = {
  en: { privacy: 'Privacy Policy', terms: 'Terms', deletion: 'Data Deletion', home: 'Home', updated: 'Last updated', contents: 'Contents' },
  ar: { privacy: 'سياسة الخصوصية', terms: 'الشروط', deletion: 'حذف البيانات', home: 'الرئيسية', updated: 'آخر تحديث', contents: 'المحتويات' },
}

function LegalBody({ doc }: { doc: LegalDocKey }) {
  const { lang, setLang } = useI18n()
  const content = legalDocs[doc][lang]
  const links = LINKS[lang]

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('lang')
    if (requested !== 'ar' && requested !== 'en') return
    // The provider restores the saved language on mount, so save the requested one first.
    window.localStorage.setItem('ag-lang', requested)
    setLang(requested)
  }, [setLang])

  useEffect(() => {
    document.title = `${content.title} — Agentication`
  }, [content.title])

  return (
    <div className="min-h-screen bg-black text-slate-300" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="sticky top-0 z-10 border-b border-white/8 bg-black/80 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <BrandLogo />
          <nav className="flex items-center gap-4 text-sm">
            <a href="/privacy" className={doc === 'privacy' ? 'text-white' : 'text-slate-400 hover:text-white'}>
              {links.privacy}
            </a>
            <a href="/terms" className={doc === 'terms' ? 'text-white' : 'text-slate-400 hover:text-white'}>
              {links.terms}
            </a>
            <a href="/data-deletion" className={doc === 'deletion' ? 'text-white' : 'text-slate-400 hover:text-white'}>
              {links.deletion}
            </a>
            <LangSwitch />
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{content.title}</h1>
        <p className="mt-2 text-xs text-slate-500">
          {links.updated}: {LEGAL_UPDATED[lang]}
        </p>
        <p className="mt-6 text-base leading-relaxed">{content.intro}</p>

        <nav aria-label={links.contents} className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{links.contents}</p>
          <ol className="grid gap-1.5 text-sm sm:grid-cols-2">
            {content.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-sky-300/90 hover:text-sky-200">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {content.sections.map((s) => (
          <section key={s.id} id={s.id} className="mt-10 scroll-mt-20">
            <h2 className="text-xl! leading-snug! font-semibold text-white">{s.title}</h2>
            {s.paragraphs?.map((p) => (
              <p key={p} className="mt-3 leading-relaxed">
                {p}
              </p>
            ))}
            {s.bullets ? (
              <ul className="mt-3 list-disc space-y-2 ps-5 leading-relaxed marker:text-sky-400/70">
                {s.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            ) : null}
            {s.notes?.map((p) => (
              <p key={p} className="mt-3 leading-relaxed text-slate-400">
                {p}
              </p>
            ))}
          </section>
        ))}

        <div className="mt-12 rounded-2xl border border-sky-400/20 bg-sky-500/5 p-5 text-sm">
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-sky-300 hover:text-sky-200" dir="ltr">
            {CONTACT_EMAIL}
          </a>
        </div>
      </main>

      <footer className="border-t border-white/8">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-slate-600 sm:px-6">
          <span>© 2026 Agentication</span>
          <a href="/" className="hover:text-slate-300">
            {links.home}
          </a>
        </div>
      </footer>
    </div>
  )
}

export function LegalPage({ doc }: { doc: LegalDocKey }) {
  return (
    <I18nProvider>
      <LegalBody doc={doc} />
    </I18nProvider>
  )
}
