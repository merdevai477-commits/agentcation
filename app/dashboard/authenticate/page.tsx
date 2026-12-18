'use client'

import { BusinessStoryForm } from '@/components/bizniz/business-story-form'
import { MotionIn } from '@/components/bizniz/motion-in'
import { MetaConnectCard } from '@/components/bizniz/meta-connect-card'
import { WhatsAppSessionCard } from '@/components/bizniz/whatsapp-session-card'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'

export default function AuthenticatePage() {
  const { t } = useBizCopy()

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

      <MotionIn delay={70} className="mb-6">
        <div className="bz-card bz-glass">
          <MetaConnectCard />
        </div>
      </MotionIn>

      <MotionIn delay={100}>
        <BusinessStoryForm />
      </MotionIn>
    </>
  )
}
