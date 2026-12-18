'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth, useUser } from '@clerk/nextjs'
import { Loader2 } from 'lucide-react'
import { setAutoReplyPaused } from '@/lib/bizniz/api'
import { AccountCard } from '@/components/account/account-card'
import { useLiveOverview } from '@/lib/bizniz/use-live-overview'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { MotionIn } from '@/components/bizniz/motion-in'
import { StatusDot } from '@/components/bizniz/status-dot'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { readOnboardingProfile } from '@/lib/onboarding'

const THEME_KEY = 'agentication_bizniz_theme'

export default function SettingsPage() {
  const { user, isLoaded } = useUser()
  const { getToken } = useAuth()
  const { t } = useBizCopy()
  const { lang, setLang } = useBiznizLang()
  const { data: live, loading, refresh } = useLiveOverview()
  const profile = readOnboardingProfile(user?.unsafeMetadata as Record<string, unknown>)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') setTheme(saved)
  }, [])

  function saveTheme(next: 'dark' | 'light') {
    setTheme(next)
    localStorage.setItem(THEME_KEY, next)
    document.documentElement.dataset.bzTheme = next
  }

  const wa = live?.whatsapp
  const paused = wa?.autoReplyPaused ?? false

  async function toggleAutoReply() {
    setSaving(true)
    setError('')
    try {
      await setAutoReplyPaused(() => getToken(), !paused)
      await refresh()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <MotionIn>
        <BiznizTopbar title={t.settingsTitle} subtitle={t.settingsSub} showNewAutomation={false} />
      </MotionIn>

      <div className="grid gap-4 lg:grid-cols-2">
        <MotionIn as="section" className="bz-card bz-glass space-y-3" delay={50}>
          <h2 className="text-sm font-semibold text-white">{t.profile}</h2>
          {!isLoaded ? (
            <p className="text-sm text-slate-500">{t.loading}</p>
          ) : (
            <>
              <Field label={t.name} value={profile?.fullName || user?.fullName || '—'} />
              <Field label={t.email} value={user?.primaryEmailAddress?.emailAddress || '—'} />
              <Field label={t.company} value={profile?.companyName || '—'} />
              <Field label={t.phone} value={profile?.phone || t.notProvided} />
              <Field label={t.service} value="Business Agents · Dev Business" />
            </>
          )}
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass space-y-3" delay={90}>
          <h2 className="text-sm font-semibold text-white">{t.whatsappSettings}</h2>
          {loading ? (
            <p className="text-sm text-slate-500">{t.loading}</p>
          ) : (
            <>
              <Field label={t.linkedNumber} value={wa?.accountLabel || t.notLinked} />
              <div className="flex items-center justify-between gap-3 border-b border-white/5 py-2 text-sm">
                <span className="text-slate-500">{t.autoReply}</span>
                <span className="flex items-center gap-3">
                  <StatusDot status={!wa?.linked ? 'disconnected' : paused ? 'paused' : 'active'} />
                  <button
                    type="button"
                    className="bz-btn bz-btn--ghost"
                    disabled={saving}
                    onClick={() => void toggleAutoReply()}
                  >
                    {saving ? <Loader2 size={13} className="animate-spin" /> : null}
                    {paused ? t.resume : t.pause}
                  </button>
                </span>
              </div>
              {error ? <p className="text-xs text-rose-300">{error}</p> : null}
              <Link href="/dashboard/authenticate" className="bz-link inline-block">
                {t.manageConnection} →
              </Link>
            </>
          )}
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass space-y-3" delay={130}>
          <h2 className="text-sm font-semibold text-white">{t.language}</h2>
          <p className="text-xs text-slate-500">{t.languageHint}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={`bz-btn ${lang === 'ar' ? 'bz-btn--primary' : 'bz-btn--ghost'}`}
              onClick={() => setLang('ar')}
            >
              العربية
            </button>
            <button
              type="button"
              className={`bz-btn ${lang === 'en' ? 'bz-btn--primary' : 'bz-btn--ghost'}`}
              onClick={() => setLang('en')}
            >
              English
            </button>
          </div>
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass space-y-3" delay={170}>
          <h2 className="text-sm font-semibold text-white">{t.appearance}</h2>
          <div className="flex gap-2">
            <button
              type="button"
              className={`bz-btn ${theme === 'dark' ? 'bz-btn--primary' : 'bz-btn--ghost'}`}
              onClick={() => saveTheme('dark')}
            >
              {t.dark}
            </button>
            <button
              type="button"
              className={`bz-btn ${theme === 'light' ? 'bz-btn--primary' : 'bz-btn--ghost'}`}
              onClick={() => saveTheme('light')}
            >
              {t.light}
            </button>
          </div>
        </MotionIn>

        <MotionIn as="section" className="bz-card bz-glass space-y-3" delay={190}>
          <h2 className="text-sm font-semibold text-white">
            {lang === 'ar' ? 'الاستهلاك والخطة' : 'Usage & Plan'}
          </h2>
          <Field
            label={lang === 'ar' ? 'الخطة الحالية' : 'Current plan'}
            value={lang === 'ar' ? 'وكلاء الأعمال · نشط' : 'Business Agents · Active'}
          />
          <Field
            label={lang === 'ar' ? 'رسائل هذا الشهر' : 'Messages this month'}
            value={loading ? '…' : (wa?.messagesThisMonth ?? 0).toLocaleString()}
          />
          <Field
            label={lang === 'ar' ? 'حالة الرد التلقائي' : 'Auto-reply status'}
            value={
              !wa?.linked
                ? lang === 'ar'
                  ? 'غير مربوط'
                  : 'Disconnected'
                : paused
                  ? lang === 'ar'
                    ? 'متوقف مؤقتًا'
                    : 'Paused'
                  : lang === 'ar'
                    ? 'يعمل الآن'
                    : 'Active'
            }
          />
        </MotionIn>

        <MotionIn className="lg:col-span-2" delay={210}>
          <AccountCard className="bz-glass" />
        </MotionIn>
      </div>
    </>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/5 py-2 text-sm">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 text-end break-words text-slate-200" dir="auto">
        {value}
      </span>
    </div>
  )
}
