'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { BiznizLangProvider } from '@/components/bizniz/use-bizniz-lang'
import { useBizCopy } from '@/components/bizniz/use-biz-copy'
import { useBizEvents } from '@/lib/bizniz/use-biz-events'
import { isDesktopApp, sendDesktopNotification } from '@/lib/desktop-bridge'
import { BiznizSidebar } from './sidebar'

const THEME_KEY = 'agentication_bizniz_theme'

type Props = {
  userName: string
  companyName?: string
  children: ReactNode
}

function BiznizFrame({ userName, companyName, children }: Props) {
  const { lang, isRtl } = useBizCopy()
  const pathname = usePathname()
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.bzTheme = saved
    }
  }, [])

  // Clear unread badge once user opens Messages
  useEffect(() => {
    if (pathname.startsWith('/dashboard/messages')) {
      setUnreadCount(0)
    }
  }, [pathname])

  // Real-time inbox notifications (Windows toast inside Desktop + sidebar badge)
  useBizEvents((type) => {
    if (type !== 'message') return
    const onMessages = pathname.startsWith('/dashboard/messages')
    if (!onMessages) {
      setUnreadCount((c) => Math.min(c + 1, 99))
    }
    if (isDesktopApp() && (!onMessages || document.hidden)) {
      const title = lang === 'ar' ? 'رسالة عميل جديدة' : 'New customer message'
      const body =
        lang === 'ar'
          ? 'وصلت رسالة جديدة في صندوق الوارد — اضغط للعرض.'
          : 'A customer sent a new message — click to open Inbox.'
      void sendDesktopNotification(title, body, '/dashboard/messages')
    }
  })

  return (
    <div className="bz-shell" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="bz-ambiance" aria-hidden>
        <span className="bz-ambiance__orb bz-ambiance__orb--violet" />
        <span className="bz-ambiance__orb bz-ambiance__orb--cyan" />
        <span className="bz-ambiance__grid" />
      </div>
      <BiznizSidebar userName={userName} companyName={companyName} unreadCount={unreadCount} />
      <div className="bz-main">
        <div className="bz-main__inner">{children}</div>
      </div>
    </div>
  )
}

export function BiznizAppShell({ userName, companyName, children }: Props) {
  return (
    <BiznizLangProvider>
      <BiznizFrame userName={userName} companyName={companyName}>
        {children}
      </BiznizFrame>
    </BiznizLangProvider>
  )
}
