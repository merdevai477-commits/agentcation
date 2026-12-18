'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Bell, CheckCircle2, Download, Laptop, Monitor, RefreshCw, ShieldCheck, Terminal } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { I18nProvider, LangSwitch, useI18n } from '@/components/i18n'
import { isDesktopApp } from '@/lib/desktop-bridge'
import type { WindowsReleaseInfo } from '@/lib/server/desktop-release'

const COPY = {
  en: {
    eyebrow: 'AGENTICATION DESKTOP',
    title: 'Download Agentication',
    subtitle: 'The native desktop workspace for your AI agents — instant browser sign-in, System Tray background mode, native notifications, and automatic updates.',
    home: 'Home',
    docs: 'Docs',
    dashboard: 'Dashboard',
    windowsTitle: 'Windows',
    windowsMeta: 'Windows 10 & 11 (64-bit Installer)',
    downloadWin: 'Download for Windows (.exe)',
    comingSoonBtn: 'First release publishing soon',
    viewReleases: 'View GitHub Releases',
    macTitle: 'macOS',
    macMeta: 'Apple Silicon & Intel (.dmg)',
    linuxTitle: 'Linux',
    linuxMeta: 'AppImage & .deb (x64)',
    comingSoon: 'Coming soon',
    recommended: 'Available now',
    alreadyDesktop: 'You are currently running Agentication Desktop.',
    stepsTitle: 'Quick install',
    steps: [
      { title: 'Run the installer', desc: 'Open Agentication-Setup.exe and finish the quick setup wizard.' },
      { title: 'Sign in via browser', desc: 'Click “Continue in Browser” to sign in with Google, GitHub, or email and return automatically.' },
      { title: 'Always ready in Tray', desc: 'Agentication stays in your System Tray with native notifications and automatic updates.' },
    ],
    highlights: [
      { icon: ShieldCheck, text: 'Secure default-browser OAuth' },
      { icon: Bell, text: 'Native Windows notifications' },
      { icon: RefreshCw, text: 'Automatic background updates' },
    ],
    versionLabel: 'Version',
  },
  ar: {
    eyebrow: 'تطبيق AGENTCATION للكمبيوتر',
    title: 'حمّل Agentication للكمبيوتر',
    subtitle: 'تطبيق سطح المكتب الرسمي لإدارة وكلاء الذكاء الاصطناعي — تسجيل دخول سريع من المتصفح، تشغيل في الخلفية (System Tray)، إشعارات ويندوز، وتحديثات تلقائية.',
    home: 'الرئيسية',
    docs: 'التوثيق',
    dashboard: 'لوحة التحكم',
    windowsTitle: 'ويندوز (Windows)',
    windowsMeta: 'Windows 10 و 11 (ملف تثبيت 64-bit)',
    downloadWin: 'تحميل لويندوز (.exe)',
    comingSoonBtn: 'الإصدار الأول قيد النشر قريبًا',
    viewReleases: 'عرض الإصدارات على GitHub',
    macTitle: 'ماك (macOS)',
    macMeta: 'Apple Silicon و Intel (.dmg)',
    linuxTitle: 'لينكس (Linux)',
    linuxMeta: 'AppImage و .deb (x64)',
    comingSoon: 'قريبًا',
    recommended: 'متاح الآن',
    alreadyDesktop: 'أنت تستخدم تطبيق Agentication للكمبيوتر حاليًا.',
    stepsTitle: 'التثبيت في 3 خطوات',
    steps: [
      { title: 'شغّل ملف التثبيت', desc: 'افتح Agentication-Setup.exe واكمل خطوات التثبيت السريعة.' },
      { title: 'سجّل الدخول من المتصفح', desc: 'اضغط "Continue in Browser" لتسجيل الدخول بحساب Google أو البريد والرجوع تلقائيًا للتطبيق.' },
      { title: 'جاهز دايمًا في الخلفية', desc: 'التطبيق يفضل شغال في الـ System Tray مع إشعارات ويندوز وتحديثات تلقائية.' },
    ],
    highlights: [
      { icon: ShieldCheck, text: 'تسجيل دخول آمن عبر المتصفح' },
      { icon: Bell, text: 'إشعارات ويندوز الأصلية' },
      { icon: RefreshCw, text: 'تحديثات تلقائية في الخلفية' },
    ],
    versionLabel: 'الإصدار',
  },
} as const

function formatBytes(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(1)} MB`
}

function DownloadContent({
  release,
  releasesUrl,
}: {
  release: WindowsReleaseInfo | null
  releasesUrl: string
}) {
  const { lang } = useI18n()
  const c = COPY[lang]
  const [inDesktop, setInDesktop] = useState(false)

  useEffect(() => {
    setInDesktop(isDesktopApp())
  }, [])

  const sizeText = formatBytes(release?.sizeBytes ?? null)

  return (
    <div className="min-h-screen bg-black text-slate-200" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="sticky top-0 z-10 border-b border-white/10 bg-black/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <BrandLogo />
          <nav className="flex items-center gap-4 text-sm">
            <a href="/" className="text-slate-400 transition hover:text-white">
              {c.home}
            </a>
            <a href="/docs" className="text-slate-400 transition hover:text-white">
              {c.docs}
            </a>
            <a href="/dashboard" className="text-slate-400 transition hover:text-white">
              {c.dashboard}
            </a>
            <LangSwitch />
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-sky-400">{c.eyebrow}</p>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">{c.title}</h1>
          <p className="mt-4 text-base text-slate-400 sm:text-lg">{c.subtitle}</p>
          {inDesktop && (
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-medium text-emerald-300">
              <CheckCircle2 size={14} />
              <span>{c.alreadyDesktop}</span>
            </div>
          )}
        </div>

        {/* Platform cards */}
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {/* Windows — primary */}
          <div className="relative flex flex-col justify-between rounded-2xl border border-sky-500/40 bg-gradient-to-b from-sky-500/10 via-white/[0.03] to-white/[0.02] p-6 shadow-lg shadow-sky-950/30 md:col-span-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Monitor size={22} />
                </div>
                <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-xs font-medium text-sky-300">
                  {release ? `${c.versionLabel} v${release.version}` : c.recommended}
                </span>
              </div>

              <h2 className="mt-5 text-2xl font-semibold text-white">{c.windowsTitle}</h2>
              <p className="mt-1 text-sm text-slate-400">
                {c.windowsMeta}
                {sizeText ? ` · ${sizeText}` : ''}
              </p>

              <div className="mt-5 flex flex-wrap gap-3">
                {c.highlights.map(({ icon: Icon, text }) => (
                  <span
                    key={text}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-slate-300"
                  >
                    <Icon size={13} className="text-sky-400" />
                    {text}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {release ? (
                <a
                  href="/api/download/windows"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-slate-200"
                >
                  <Download size={16} />
                  <span>{c.downloadWin}</span>
                </a>
              ) : (
                <a
                  href={releasesUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                >
                  <Download size={16} />
                  <span>{c.comingSoonBtn}</span>
                </a>
              )}
              <a
                href={release?.releaseUrl ?? releasesUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-slate-400 transition hover:text-white"
              >
                <span>{c.viewReleases}</span>
                <ArrowRight size={13} />
              </a>
            </div>
          </div>

          {/* macOS & Linux */}
          <div className="flex flex-col gap-6">
            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-5 opacity-75">
              <div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-slate-300">
                    <Laptop size={20} />
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-400">
                    {c.comingSoon}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-white">{c.macTitle}</h3>
                <p className="mt-1 text-xs text-slate-400">{c.macMeta}</p>
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-5 opacity-75">
              <div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-slate-300">
                    <Terminal size={20} />
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-400">
                    {c.comingSoon}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-white">{c.linuxTitle}</h3>
                <p className="mt-1 text-xs text-slate-400">{c.linuxMeta}</p>
              </div>
            </div>
          </div>
        </div>

        {/* 3-step install guide */}
        <section className="mt-16 border-t border-white/10 pt-12">
          <h2 className="text-lg font-semibold text-white">{c.stepsTitle}</h2>
          <div className="mt-6 grid gap-5 sm:grid-cols-3">
            {c.steps.map((step, i) => (
              <div key={step.title} className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sky-500/15 text-xs font-bold text-sky-400">
                  {i + 1}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-white">{step.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}

export function DownloadPage({
  release,
  releasesUrl,
}: {
  release: WindowsReleaseInfo | null
  releasesUrl: string
}) {
  return (
    <I18nProvider>
      <DownloadContent release={release} releasesUrl={releasesUrl} />
    </I18nProvider>
  )
}
