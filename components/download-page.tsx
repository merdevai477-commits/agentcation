'use client'

import { useEffect, useState } from 'react'
import { Bell, CheckCircle2, Cpu, Download, RefreshCw, ShieldCheck, Sparkles, Zap } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { I18nProvider, LangSwitch, useI18n } from '@/components/i18n'
import { isDesktopApp } from '@/lib/desktop-bridge'
import type { WindowsReleaseInfo } from '@/lib/server/desktop-release'

function WindowsLogo({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M2 3.5h9.2v8.2H2V3.5zm10.6 0H22v8.2h-9.2V3.5zM2 12.9h9.2v8.1H2v-8.1zm10.6 0H22v8.1h-9.2v-8.1z" />
    </svg>
  )
}

function AppleLogo({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.67-.81 1.12-1.94 1-3.07-.96.04-2.13.64-2.82 1.45-.61.7-.115 1.85-1 2.96 1.07.08 2.16-.54 2.82-1.34" />
    </svg>
  )
}

function LinuxLogo({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2C9.5 2 8.2 3.8 8.2 6.5c0 .9.2 1.8.4 2.6-.9 1.2-2.2 3-2.6 5.2-.3 1.5.2 2.9.9 3.9-.6.5-1.1 1.1-1.1 1.8 0 1 1.2 1.5 2.7 1.5 1.1 0 2-.3 2.6-.8.3.1.6.1.9.1s.6 0 .9-.1c.6.5 1.5.8 2.6.8 1.5 0 2.7-.5 2.7-1.5 0-.7-.5-1.3-1.1-1.8.7-1 1.2-2.4.9-3.9-.4-2.2-1.7-4-2.6-5.2.2-.8.4-1.7.4-2.6C15.8 3.8 14.5 2 12 2zm-1.4 3.7c.4 0 .7.4.7.9s-.3.9-.7.9-.7-.4-.7-.9.3-.9.7-.9zm2.8 0c.4 0 .7.4.7.9s-.3.9-.7.9-.7-.4-.7-.9.3-.9.7-.9zM12 8.1c.8 0 1.6.4 1.6.9 0 .4-.7.9-1.6.9s-1.6-.5-1.6-.9c0-.5.8-.9 1.6-.9zm0 3.2c1.9 0 3.3 2.2 3.3 4.6 0 1.7-.8 2.9-1.9 3.3-.4-.2-.9-.3-1.4-.3s-1 .1-1.4.3c-1.1-.4-1.9-1.6-1.9-3.3 0-2.4 1.4-4.6 3.3-4.6z" />
    </svg>
  )
}

const COPY = {
  en: {
    eyebrow: 'AGENTICATION FOR DESKTOP',
    title: 'Download Agentication',
    subtitle:
      'Run your AI agents from a fast, native desktop workspace — with default-browser sign-in, System Tray mode, native notifications, and automatic updates.',
    home: 'Home',
    docs: 'Docs',
    dashboard: 'Dashboard',
    heroCta: 'Download for Windows',
    heroBuilding: 'Preparing first release…',
    heroMetaPrefix: 'Windows 10 & 11 (64-bit)',
    alreadyDesktop: 'You are currently running Agentication Desktop',
    platformsHeading: 'Choose your platform',
    platformsSub: 'Built natively for speed, security, and zero-friction updates.',
    windows: {
      name: 'Windows',
      badge: 'Available',
      arch: 'Windows 10 / 11 · x64 Installer (.exe)',
      cta: 'Download .exe',
      note: 'Includes automatic updates & deep-link sign-in',
    },
    mac: {
      name: 'macOS',
      badge: 'Coming soon',
      arch: 'Apple Silicon (M1–M4) & Intel · .dmg',
      cta: 'Coming soon',
      note: 'Universal binary under development',
    },
    linux: {
      name: 'Linux',
      badge: 'Coming soon',
      arch: 'AppImage & .deb · x64',
      cta: 'Coming soon',
      note: 'Ubuntu, Fedora & Arch packages planned',
    },
    featuresHeading: 'Engineered for desktop workflows',
    features: [
      {
        icon: ShieldCheck,
        title: 'Browser-grade sign-in',
        desc: 'Sign in with Google, GitHub, or email in your default browser and return automatically via secure deep link.',
      },
      {
        icon: Zap,
        title: 'Always-on System Tray',
        desc: 'Close the window and keep Agentication quietly ready in your tray with optional launch at Windows startup.',
      },
      {
        icon: Bell,
        title: 'Native notifications',
        desc: 'Instant Windows toast alerts for incoming customer chats and engineering incidents—click to jump straight in.',
      },
      {
        icon: RefreshCw,
        title: 'Automatic updates',
        desc: 'New releases download quietly in the background and install only when you choose to restart.',
      },
    ],
    stepsHeading: 'Up and running in 60 seconds',
    steps: [
      { title: 'Run the installer', desc: 'Open Agentication-Setup.exe and complete the guided installation.' },
      { title: 'Continue in Browser', desc: 'Authenticate once in your default browser and get handed right back to the app.' },
      { title: 'Manage every agent', desc: 'Your WhatsApp, Messenger, Instagram, and Dev Doctor workspaces sync instantly.' },
    ],
    reqLabel: 'System requirements',
    reqValue: 'Windows 10 (1903+) or Windows 11 · 64-bit · ~180 MB disk space',
    versionPrefix: 'Latest release',
  },
  ar: {
    eyebrow: 'تطبيق AGENTCATION للكمبيوتر',
    title: 'حمّل Agentication',
    subtitle:
      'أدِر وكلاء الذكاء الاصطناعي من تطبيق سطح مكتب سريع واحترافي — تسجيل دخول من المتصفح، تشغيل في الخلفية (System Tray)، إشعارات ويندوز، وتحديثات تلقائية.',
    home: 'الرئيسية',
    docs: 'التوثيق',
    dashboard: 'لوحة التحكم',
    heroCta: 'تحميل لويندوز (.exe)',
    heroBuilding: 'جاري تجهيز الإصدار الأول…',
    heroMetaPrefix: 'Windows 10 و 11 (64-bit)',
    alreadyDesktop: 'أنت تستخدم تطبيق Agentication للكمبيوتر حاليًا',
    platformsHeading: 'اختر نظام التشغيل',
    platformsSub: 'مصمّم للسرعة والأمان والتحديث التلقائي بدون أي تعقيد.',
    windows: {
      name: 'ويندوز (Windows)',
      badge: 'متاح الآن',
      arch: 'Windows 10 / 11 · ملف تثبيت x64 (.exe)',
      cta: 'تحميل .exe',
      note: 'يدعم التحديث التلقائي وتسجيل الدخول عبر المتصفح',
    },
    mac: {
      name: 'ماك (macOS)',
      badge: 'قريبًا',
      arch: 'Apple Silicon (M1–M4) و Intel · .dmg',
      cta: 'قريبًا',
      note: 'جاري تجهيز النسخة الموحّدة لأجهزة Mac',
    },
    linux: {
      name: 'لينكس (Linux)',
      badge: 'قريبًا',
      arch: 'AppImage و .deb · x64',
      cta: 'قريبًا',
      note: 'دعم Ubuntu و Fedora و Arch قريبًا',
    },
    featuresHeading: 'مصمّم لتجربة ديسكتوب حقيقية',
    features: [
      {
        icon: ShieldCheck,
        title: 'تسجيل دخول آمن بالمتصفح',
        desc: 'سجّل بحساب Google أو GitHub أو البريد في متصفحك الافتراضي وارجع للتطبيق تلقائيًا.',
      },
      {
        icon: Zap,
        title: 'جاهز دايمًا في الـ System Tray',
        desc: 'اقفل النافذة ويفضل التطبيق شغال في الخلفية جنب الساعة مع خيار التشغيل التلقائي مع الويندوز.',
      },
      {
        icon: Bell,
        title: 'إشعارات ويندوز الأصلية',
        desc: 'تنبيهات فورية لرسائل العملاء ومشاكل السيرفر — اضغط على الإشعار لفتح المحادثة مباشرة.',
      },
      {
        icon: RefreshCw,
        title: 'تحديثات تلقائية في الخلفية',
        desc: 'الإصدارات الجديدة بتتحمّل تلقائيًا وتتثبّت فقط لما توافق على إعادة التشغيل.',
      },
    ],
    stepsHeading: 'جاهز للعمل في أقل من دقيقة',
    steps: [
      { title: 'شغّل ملف التثبيت', desc: 'افتح Agentication-Setup.exe واتبع خطوات التثبيت السريعة.' },
      { title: 'سجّل الدخول من المتصفح', desc: 'اضغط Continue in Browser لتسجيل الدخول والرجوع تلقائيًا للتطبيق.' },
      { title: 'أدِر كل وكلائك من مكان واحد', desc: 'واتساب وإنستجرام وماسنجر و Dev Doctor متزامنين لحظيًا.' },
    ],
    reqLabel: 'متطلبات التشغيل',
    reqValue: 'Windows 10 (1903+) أو Windows 11 · معمارية 64-bit · مساحة ~180 MB',
    versionPrefix: 'أحدث إصدار',
  },
} as const

function formatBytes(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function DownloadContent({ release }: { release: WindowsReleaseInfo | null }) {
  const { lang } = useI18n()
  const c = COPY[lang]
  const [inDesktop, setInDesktop] = useState(false)

  useEffect(() => {
    setInDesktop(isDesktopApp())
  }, [])

  const sizeText = formatBytes(release?.sizeBytes ?? null)

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#05060a] text-slate-200" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {/* Ambient top glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(56,189,248,0.18),rgba(99,102,241,0.08)_45%,transparent_75%)]"
      />

      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#05060a]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <BrandLogo />
          <nav className="flex items-center gap-5 text-sm">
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

      <main className="relative mx-auto max-w-6xl px-5 pb-24 pt-16 sm:px-8 sm:pt-24">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center">
          {/* App icon squircle */}
          <div className="mx-auto mb-7 flex h-20 w-20 items-center justify-center rounded-[22px] border border-white/15 bg-gradient-to-b from-white/[0.1] to-white/[0.02] p-3.5 shadow-[0_20px_60px_-15px_rgba(56,189,248,0.35)] ring-1 ring-inset ring-white/10">
            <img src="/logo.svg" alt="Agentication" className="h-12 w-12 object-contain" />
          </div>

          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-sky-400/10 px-3.5 py-1 text-[11px] font-semibold tracking-[0.18em] text-sky-300">
            <Sparkles size={12} />
            <span>{c.eyebrow}</span>
          </div>

          <h1 className="bg-gradient-to-b from-white via-white to-slate-400 bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-6xl">
            {c.title}
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
            {c.subtitle}
          </p>

          {/* Primary Hero CTA */}
          <div className="mt-9 flex flex-col items-center justify-center gap-3">
            {release ? (
              <a
                href="/api/download/windows"
                download
                className="group inline-flex items-center justify-center gap-3 rounded-2xl bg-white px-7 py-4 text-base font-semibold text-slate-950 shadow-[0_0_40px_-8px_rgba(255,255,255,0.45)] transition hover:scale-[1.01] hover:bg-slate-100 active:scale-[0.99]"
              >
                <WindowsLogo className="h-5 w-5 text-[#0078D4]" />
                <span>{c.heroCta}</span>
                <Download size={17} className="text-slate-600 transition group-hover:translate-y-0.5" />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center justify-center gap-3 rounded-2xl border border-white/15 bg-white/5 px-7 py-4 text-base font-semibold text-slate-400"
              >
                <WindowsLogo className="h-5 w-5 opacity-60" />
                <span>{c.heroBuilding}</span>
              </button>
            )}

            <p className="text-xs text-slate-500">
              {release ? `v${release.version} · ` : ''}
              {c.heroMetaPrefix}
              {sizeText ? ` · ${sizeText}` : ''}
            </p>

            {inDesktop && (
              <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-medium text-emerald-300">
                <CheckCircle2 size={14} />
                <span>{c.alreadyDesktop}</span>
              </div>
            )}
          </div>
        </section>

        {/* 3-Platform Grid */}
        <section className="mt-20">
          <div className="mb-8 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">{c.platformsHeading}</h2>
              <p className="mt-1 text-sm text-slate-400">{c.platformsSub}</p>
            </div>
            {release && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Cpu size={13} className="text-sky-400" />
                {c.versionPrefix}: <strong className="font-mono text-slate-200">v{release.version}</strong>
              </span>
            )}
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {/* Windows Card */}
            <div className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-sky-500/40 bg-gradient-to-b from-sky-500/[0.11] via-white/[0.03] to-white/[0.015] p-6 shadow-[0_24px_80px_-30px_rgba(14,165,233,0.45)] transition hover:border-sky-400/60">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/30 bg-[#0078D4]/15 text-[#38bdf8]">
                    <WindowsLogo className="h-6 w-6" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {release ? `v${release.version}` : c.windows.badge}
                  </span>
                </div>

                <h3 className="mt-6 text-xl font-semibold text-white">{c.windows.name}</h3>
                <p className="mt-1.5 text-xs text-slate-400">
                  {c.windows.arch}
                  {sizeText ? ` · ${sizeText}` : ''}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-slate-400/90">{c.windows.note}</p>
              </div>

              <div className="mt-7">
                {release ? (
                  <a
                    href="/api/download/windows"
                    download
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-slate-100"
                  >
                    <Download size={15} />
                    <span>{c.windows.cta}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-400"
                  >
                    <Download size={15} />
                    <span>{c.heroBuilding}</span>
                  </button>
                )}
              </div>
            </div>

            {/* macOS Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-white/[0.02] p-6 transition hover:border-white/[0.16]">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-slate-200">
                    <AppleLogo className="h-6 w-6" />
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-medium text-slate-400">
                    {c.mac.badge}
                  </span>
                </div>

                <h3 className="mt-6 text-xl font-semibold text-white">{c.mac.name}</h3>
                <p className="mt-1.5 text-xs text-slate-400">{c.mac.arch}</p>
                <p className="mt-3 text-xs leading-relaxed text-slate-500">{c.mac.note}</p>
              </div>

              <div className="mt-7">
                <button
                  type="button"
                  disabled
                  className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-medium text-slate-500"
                >
                  <span>{c.mac.cta}</span>
                </button>
              </div>
            </div>

            {/* Linux Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-white/[0.02] p-6 transition hover:border-white/[0.16]">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/20 bg-amber-400/10 text-amber-300">
                    <LinuxLogo className="h-6 w-6" />
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-medium text-slate-400">
                    {c.linux.badge}
                  </span>
                </div>

                <h3 className="mt-6 text-xl font-semibold text-white">{c.linux.name}</h3>
                <p className="mt-1.5 text-xs text-slate-400">{c.linux.arch}</p>
                <p className="mt-3 text-xs leading-relaxed text-slate-500">{c.linux.note}</p>
              </div>

              <div className="mt-7">
                <button
                  type="button"
                  disabled
                  className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-medium text-slate-500"
                >
                  <span>{c.linux.cta}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="mt-24">
          <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">{c.featuresHeading}</h2>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {c.features.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 transition hover:border-white/[0.15] hover:bg-white/[0.035]"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/20 bg-sky-400/10 text-sky-400">
                  <Icon size={18} />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-white">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3-Step Quick Install */}
        <section className="mt-24 border-t border-white/[0.08] pt-16">
          <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">{c.stepsHeading}</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {c.steps.map((step, i) => (
              <div
                key={step.title}
                className="relative rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.03] to-transparent p-6"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-sky-400/30 bg-sky-400/10 font-mono text-xs font-bold text-sky-300">
                  0{i + 1}
                </span>
                <h3 className="mt-4 text-base font-semibold text-white">{step.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* System Requirements Footer */}
        <section className="mt-16 rounded-2xl border border-white/[0.08] bg-white/[0.015] px-6 py-4 text-xs text-slate-400 sm:flex sm:items-center sm:justify-between">
          <span className="font-medium text-slate-300">{c.reqLabel}</span>
          <span className="mt-1 block sm:mt-0">{c.reqValue}</span>
        </section>
      </main>
    </div>
  )
}

export function DownloadPage({
  release,
}: {
  release: WindowsReleaseInfo | null
  releasesUrl?: string
}) {
  return (
    <I18nProvider>
      <DownloadContent release={release} />
    </I18nProvider>
  )
}
