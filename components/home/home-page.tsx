'use client'

import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  BookOpen,
  Brain,
  Boxes,
  CalendarCheck,
  Check,
  ChevronDown,
  Code2,
  Database,
  Eye,
  EyeOff,
  FileCode2,
  GitPullRequest,
  Globe2,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Play,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  Zap,
} from 'lucide-react'
import { AgentDemo } from '@/components/agent-demo'
import { BrandLogo } from '@/components/brand-logo'
import { HeroMascot } from '@/components/hero-mascot'
import { SiteNav } from '@/components/site-nav'
import { Starfield } from '@/components/fx/starfield'
import { MotionDirector } from '@/components/fx/motion-director'
import { I18nProvider, useI18n } from '@/components/i18n'
import { PricingSection } from '@/components/pricing/pricing-section'
import { BrandStrip } from '@/components/home/brand-strip'
import { CONTACT_EMAIL } from '@/lib/legal-copy'

const stepIcons = [MessageSquare, Globe2, ShieldCheck, Zap]
const flowIcons = [Activity, Search, FileCode2, Wrench, GitPullRequest, Rocket, Check]
const devItemIcons = [FileCode2, Activity, Search, GitPullRequest, Rocket, ShieldCheck]
const bizItemIcons = [MessageSquare, BookOpen, Brain, Boxes, Users, ShieldCheck]
const securityIcons = [KeyRound, EyeOff, UserCheck, Trash2]
const psoIcons = [Activity, Sparkles, Check]

const demoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Agentication demo')}`

function Button({ children, href = '/sign-up', variant = 'primary' }: { children: React.ReactNode; href?: string; variant?: 'primary' | 'secondary' }) {
  const classes = variant === 'primary' ? 'fx-btn fx-btn--primary' : 'fx-btn fx-btn--ghost'
  return (
    <a href={href} className={classes}>
      <span className="inline-flex items-center gap-2">{children}</span>
      <ArrowRight size={16} />
    </a>
  )
}

function SectionHead({ icon: Icon, eyebrow, title, body, center = false }: { icon: typeof Zap; eyebrow: string; title: string; body?: string; center?: boolean }) {
  return (
    <div className={`mb-10 max-w-2xl ${center ? 'mx-auto text-center' : ''}`}>
      <p className={`eyebrow inline-flex items-center gap-2 ${center ? 'justify-center' : ''}`}>
        <Icon size={12} className="text-sky-400" />
        {eyebrow}
      </p>
      <h2>{title}</h2>
      {body && <p className="mt-5 text-base leading-8 text-slate-400 sm:text-lg">{body}</p>}
    </div>
  )
}

function ProductPreview({ business = false }: { business?: boolean }) {
  const { t } = useI18n()
  const items = business ? t.previewBiz : t.previewEng
  const itemIcons = business
    ? [MessageSquare, BookOpen, Brain, Sparkles]
    : [Activity, Database, Rocket, ShieldCheck]
  return (
    <div className="preview-grid relative overflow-hidden rounded-xl border border-white/10 bg-black/60 p-4 shadow-2xl shadow-black/40">
      <div className="mb-4 flex items-center gap-2 border-b border-white/10 pb-3 text-xs text-slate-400">
        <span className="size-2 shrink-0 rounded-full bg-emerald-400" />
        {business ? 'dev-business / whatsapp' : 'dev-doctor / incident-042'}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-white/8 bg-white/[.025] p-3">
          <div className="mb-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            {business ? <MessageSquare size={12} /> : <Activity size={12} />}
            {business ? t.journey : t.signal}
          </div>
          {items.map((item, i) => {
            const Icon = itemIcons[i] ?? Sparkles
            return (
              <div key={item} className="mb-2 flex items-center gap-2 rounded-md border border-white/6 bg-black/30 px-3 py-2 text-xs text-slate-300">
                <Icon size={13} className={`shrink-0 ${i === 0 ? 'text-sky-300' : 'text-slate-400'}`} />
                {item}
              </div>
            )
          })}
        </div>
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-white/10 bg-white/[.03] p-3">
            <div className="mb-2 flex items-center gap-2 text-xs text-slate-200">
              <Sparkles size={14} className="text-sky-300" />
              {t.activity}
            </div>
            <p className="text-xs leading-5 text-slate-300">{business ? t.activityBiz : t.activityEng}</p>
          </div>
          <div className="rounded-lg border border-white/8 bg-black/30 p-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <Rocket size={12} />
              {t.next}
            </span>
            <p className="mt-2 text-slate-200">{business ? t.nextBiz : t.nextEng}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

const bizItemsEn = [
  'Website & messaging channels',
  'Company knowledge & FAQs',
  'Customer context memory',
  'Lead qualification',
  'Team collaboration',
  'Human handoff',
]

function Home() {
  const { t, lang } = useI18n()
  const [mode, setMode] = useState<'OBSERVE' | 'ASSIST' | 'AUTONOMOUS'>('OBSERVE')
  const [audience, setAudience] = useState<'dev' | 'biz'>('biz')
  const bizItems = lang === 'ar'
    ? ['قنوات الموقع والمراسلة', 'معرفة الشركة والأسئلة الشائعة', 'ذاكرة سياق العميل', 'تأهيل العملاء المحتملين', 'تعاون الفريق', 'تسليم للبشر']
    : bizItemsEn
  const pso = audience === 'dev' ? t.devPso : t.bizPso

  useEffect(() => {
    const syncAudience = () => {
      if (window.location.hash === '#developers') setAudience('dev')
      if (window.location.hash === '#businesses') setAudience('biz')
    }
    syncAudience()
    window.addEventListener('hashchange', syncAudience)
    return () => window.removeEventListener('hashchange', syncAudience)
  }, [])

  const modeIcons = { OBSERVE: Eye, ASSIST: Wrench, AUTONOMOUS: Zap }

  return (
    <div id="top" className="site-root min-h-screen overflow-x-clip text-slate-100">
      <Starfield />
      <MotionDirector />
      <SiteNav />

      <main>
        <section className="hero-grid relative mx-auto max-w-7xl px-4 pb-12 pt-20 sm:px-5 sm:pt-24 lg:px-8 lg:pb-16 lg:pt-24">
          <div className="relative z-10">
            <div className="hero-split grid items-center gap-8 lg:grid-cols-[1.05fr_.95fr] lg:gap-10">
              <div className="max-w-3xl">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-[11px] font-medium tracking-[.18em] text-sky-200">
                  <Sparkles size={12} className="text-sky-300" />
                  {t.heroEyebrow}
                </div>
                <h1 className="hero-title max-w-4xl text-[2.6rem] font-semibold leading-[1.05] tracking-[-.045em] text-white sm:text-6xl lg:text-7xl">
                  {t.heroTitleA}
                  <span>{t.heroEm}</span>
                  {t.heroTitleB}
                </h1>
                <p className="mt-5 max-w-2xl text-base leading-8 text-slate-400 sm:text-lg">{t.heroBody}</p>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Button>{t.startFree}</Button>
                  <Button href={demoHref} variant="secondary">
                    <CalendarCheck size={15} />
                    {t.bookDemo}
                  </Button>
                </div>
                <a href="#agent-demo" className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-sky-300 hover:text-sky-200">
                  <Play size={14} />
                  {t.tryDemo}
                </a>
                <ul className="hero-trust mt-6">
                  {t.heroTrust.map((item) => (
                    <li key={item}>
                      <Check size={13} className="text-emerald-400" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <HeroMascot />
            </div>
            <div className="mt-10 lg:mt-12">
              <AgentDemo />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-5 lg:px-8 lg:pb-20">
          <BrandStrip label={t.worksWith} />
          <dl className="stats-band mt-10">
            {t.stats.map(([value, label]) => (
              <div key={label} className="stats-band__item">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="platform" className="section-alt relative py-16 sm:py-24 lg:py-28">
          <span id="developers" className="absolute top-0" aria-hidden />
          <span id="businesses" className="absolute top-0" aria-hidden />
          <div className="mx-auto max-w-7xl px-4 sm:px-5 lg:px-8">
            <SectionHead icon={Boxes} eyebrow={t.platformEyebrow} title={t.platformTitle} body={t.platformBody} />

            <div className="audience-switch" role="tablist" aria-label="Platform audience">
              <button
                type="button"
                role="tab"
                aria-selected={audience === 'biz'}
                className={audience === 'biz' ? 'is-active' : ''}
                onClick={() => setAudience('biz')}
              >
                <MessageSquare size={15} />
                {t.forBiz}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={audience === 'dev'}
                className={audience === 'dev' ? 'is-active' : ''}
                onClick={() => setAudience('dev')}
              >
                <Code2 size={15} />
                {t.forDev}
              </button>
            </div>

            <article
              key={audience}
              className="product-card audience-panel mx-auto max-w-5xl"
            >
              <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[.16em] text-sky-300">
                {audience === 'dev' ? <Code2 size={15} /> : <MessageSquare size={15} />}
                {audience === 'dev' ? t.devKicker : t.bizKicker}
              </div>
              <h3>{audience === 'dev' ? t.devTitle : t.bizTitle}</h3>
              <p className="mt-3 max-w-2xl text-slate-400">{audience === 'dev' ? t.devBody : t.bizBody}</p>

              <ol className="pso-grid mt-8">
                {pso.map(([label, text], i) => {
                  const Icon = psoIcons[i] ?? Check
                  return (
                    <li key={label} className={`pso-card ${i === 2 ? 'is-result' : ''}`}>
                      <span className="pso-card__label">
                        <Icon size={13} />
                        {label}
                      </span>
                      <p>{text}</p>
                    </li>
                  )
                })}
              </ol>

              <div className="mt-8">
                <ProductPreview business={audience === 'biz'} />
              </div>
              <div className="mt-7 grid grid-cols-1 gap-y-3 sm:grid-cols-3 sm:gap-x-4">
                {(audience === 'dev' ? t.devItems : bizItems).map((item, i) => {
                  const Icon = (audience === 'dev' ? devItemIcons : bizItemIcons)[i] ?? Check
                  return (
                    <div key={item} className="flex gap-2 text-xs text-slate-300">
                      <Icon size={14} className="mt-0.5 shrink-0 text-sky-400" />
                      {item}
                    </div>
                  )
                })}
              </div>
              <a
                href={audience === 'dev' ? '#dave-doctor' : '#agent-demo'}
                className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-sky-300 hover:text-sky-200"
              >
                {audience === 'dev' ? t.devLink : t.bizLink} <ArrowRight size={15} />
              </a>
            </article>
          </div>
        </section>

        <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16 sm:px-5 sm:py-24 lg:px-8 lg:py-28">
          <SectionHead icon={Zap} eyebrow={t.howEyebrow} title={t.howTitle} body={t.howBody} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.steps.map(([num, title, desc], i) => {
              const Icon = stepIcons[i]
              return (
                <div key={num} className="step-card">
                  <span className="text-xs text-slate-400">{num}</span>
                  <div className="my-8 flex items-center">
                    <span className="grid size-10 place-items-center rounded-lg border border-sky-500/25 bg-sky-500/10 text-sky-300">
                      <Icon size={17} />
                    </span>
                  </div>
                  <h4>{title}</h4>
                  <p className="mt-3 text-sm leading-6 text-slate-400">{desc}</p>
                </div>
              )
            })}
          </div>
          <div className="mt-10 flex flex-wrap gap-3 text-xs">
            {t.chips.map((chip) => (
              <span key={chip} className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 px-3 py-2 text-sky-200">
                <ShieldCheck size={12} className="text-sky-400" />
                {chip}
              </span>
            ))}
          </div>
        </section>

        <section id="dave-doctor" className="section-glow py-16 sm:py-24 lg:py-28">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-5 lg:grid-cols-[.9fr_1.1fr] lg:items-start lg:px-8">
            <div>
              <p className="eyebrow inline-flex items-center gap-2">
                <Activity size={12} className="text-sky-400" />
                {t.daveEyebrow}
              </p>
              <h2>{t.daveTitle}</h2>
              <p className="mt-5 leading-7 text-slate-400">{t.daveBody}</p>
              <div className="mt-8 flex flex-wrap gap-2" role="tablist">
                {t.modes.map((item) => {
                  const Icon = modeIcons[item.id as keyof typeof modeIcons] ?? Eye
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={mode === item.id}
                      onClick={() => setMode(item.id as typeof mode)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition ${mode === item.id ? 'border-sky-400/50 bg-sky-500/15 text-sky-100' : 'border-white/10 text-slate-500 hover:text-white'}`}
                    >
                      <Icon size={13} />
                      {item.label}
                    </button>
                  )
                })}
              </div>
              <p className="mt-4 text-sm leading-6 text-slate-400">{t.modeCopy[mode]}</p>
            </div>
            <div className="fx-panel rounded-xl border border-white/10 bg-black/60 p-4 backdrop-blur-xl sm:p-5">
              <div className="mb-5 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-sm font-medium">
                  <GitPullRequest size={15} className="text-sky-400" />
                  {t.workflow}
                </span>
                <span className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="size-1.5 rounded-full bg-emerald-400" />
                  {t.protoFlow}
                </span>
              </div>
              {t.flow.map(([step, detail], i) => {
                const Icon = flowIcons[i] ?? Check
                return (
                  <div key={step} className="flex items-start gap-4 border-t border-white/8 py-4">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-300">
                      <Icon size={12} />
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold tracking-[.12em] text-slate-300">{step}</span>
                      <p className="mt-1 text-xs text-slate-500">{detail}</p>
                    </div>
                    {i === 2 && <span className="ms-auto shrink-0 text-[10px] text-slate-400">{t.isolated}</span>}
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        <section id="security" className="mx-auto max-w-7xl px-4 py-16 sm:px-5 sm:py-24 lg:px-8 lg:py-28">
          <SectionHead icon={Lock} eyebrow={t.securityEyebrow} title={t.securityTitle} body={t.securityBody} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {t.security.map(([title, desc], i) => {
              const Icon = securityIcons[i] ?? ShieldCheck
              return (
                <div key={title} className="security-card">
                  <span className="security-card__icon">
                    <Icon size={18} />
                  </span>
                  <h3>{title}</h3>
                  <p>{desc}</p>
                </div>
              )
            })}
          </div>
          <div className="mt-8 flex flex-wrap gap-5 text-sm">
            {t.securityLinks.map(([label, href]) => (
              <a key={href} href={href} className="inline-flex items-center gap-1.5 font-medium text-sky-300 hover:text-sky-200">
                {label} <ArrowRight size={14} />
              </a>
            ))}
          </div>
        </section>

        <PricingSection />

        <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-5 sm:py-24 lg:px-8 lg:py-28">
          <SectionHead icon={BookOpen} eyebrow={t.faqEyebrow} title={t.faqTitle} center />
          <div className="faq-list">
            {t.faq.map(([q, a]) => (
              <details key={q} className="faq-item">
                <summary>
                  <span>{q}</span>
                  <ChevronDown size={16} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="px-4 pb-20 sm:px-5 lg:px-8">
          <div className="cta-panel mx-auto max-w-6xl text-center">
            <p className="eyebrow inline-flex items-center justify-center gap-2">
              <Rocket size={12} className="text-sky-400" />
              {t.ctaEyebrow}
            </p>
            <h2>{t.ctaTitle}</h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-8 text-slate-400 sm:text-lg">{t.ctaBody}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button>{t.startFree}</Button>
              <Button href={demoHref} variant="secondary">
                <CalendarCheck size={15} />
                {t.bookDemo}
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/8 bg-black">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-5 lg:grid-cols-[1.4fr_repeat(3,1fr)] lg:px-8">
          <div>
            <BrandLogo />
            <p className="mt-4 text-sm text-slate-500">{t.tagline}</p>
            <p className="mt-6 text-xs font-semibold uppercase tracking-[.16em] text-slate-500">{t.contact}</p>
            <a href={`mailto:${CONTACT_EMAIL}`} className="mt-2 inline-flex items-center gap-2 text-sm text-slate-300 hover:text-sky-300" dir="ltr">
              <Mail size={14} />
              {CONTACT_EMAIL}
            </a>
          </div>
          {t.footCols.map((col) => (
            <div key={col.title}>
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-slate-500">{col.title}</p>
              <ul className="mt-4 space-y-3 text-sm">
                {col.links.map(([label, href]) => (
                  <li key={href}>
                    <a href={href} className="text-slate-400 hover:text-sky-300">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mx-auto max-w-7xl border-t border-white/8 px-4 py-5 text-xs text-slate-600 sm:px-5 lg:px-8">{t.legal}</div>
      </footer>
    </div>
  )
}

export function HomePage() {
  return (
    <I18nProvider>
      <Home />
    </I18nProvider>
  )
}
