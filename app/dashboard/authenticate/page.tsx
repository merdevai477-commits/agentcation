'use client'

import { PLATFORMS } from '@/lib/bizniz/platforms'
import { BusinessStoryForm } from '@/components/bizniz/business-story-form'
import { MotionIn } from '@/components/bizniz/motion-in'
import { PlatformIcon } from '@/components/bizniz/platform-icon'
import { MetaConnectCard } from '@/components/bizniz/meta-connect-card'
import { WhatsAppSessionCard } from '@/components/bizniz/whatsapp-session-card'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'

export default function AuthenticatePage() {
  const { t } = useBizCopy()
  const upcoming = PLATFORMS.filter((p) => p.id === 'telegram')

  return (
    <>
      <MotionIn>
        <BiznizTopbar title={t.authTitle} subtitle={t.authSub} showNewAutomation={false} />
      </MotionIn>

      <MotionIn delay={40}>
        <p className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100/90">
          {t.authBanner}
        </p>
      </MotionIn>

      <MotionIn delay={60} className="mb-3">
        <div className="bz-card bz-glass">
          <WhatsAppSessionCard professional />
        </div>
      </MotionIn>

      <MotionIn delay={70} className="mb-3">
        <div className="bz-card bz-glass">
          <MetaConnectCard />
        </div>
      </MotionIn>

      <div className="mb-6 grid gap-3">
        {upcoming.map((p, i) => (
          <MotionIn
            key={p.id}
            as="article"
            className="bz-card bz-glass flex items-center gap-3 opacity-60"
            delay={80 + i * 50}
          >
            <span className="bz-platform-card__icon">
              <PlatformIcon id={p.id} size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold tracking-tight text-white">{p.name}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 break-words">{t.soonCard}</p>
            </div>
            <span className="bz-chip shrink-0">{t.comingSoon}</span>
          </MotionIn>
        ))}
      </div>

      <MotionIn delay={120}>
        <BusinessStoryForm />
      </MotionIn>
    </>
  )
}
