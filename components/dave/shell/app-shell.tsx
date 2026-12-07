'use client'

import type { ReactNode } from 'react'
import { BiznizLangProvider, useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { DoctorWorkspaceProvider } from '@/components/dave/workspace-context'
import { DaveSidebar } from './sidebar'

type Props = {
  userName: string
  companyName?: string
  children: ReactNode
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { isRtl } = useBiznizLang()
  return (
    <div className="dv-shell dark" data-theme="dark" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="dv-ambiance" aria-hidden>
        <span className="dv-ambiance__orb dv-ambiance__orb--cyan" />
        <span className="dv-ambiance__orb dv-ambiance__orb--violet" />
        <span className="dv-ambiance__orb dv-ambiance__orb--deep" />
        <span className="dv-ambiance__grid" />
      </div>
      {children}
    </div>
  )
}

export function DaveAppShell({ userName, companyName, children }: Props) {
  return (
    <BiznizLangProvider>
      <DoctorWorkspaceProvider userName={userName} companyName={companyName}>
        <ShellFrame>
          <DaveSidebar />
          <div className="dv-main">
            <div className="dv-main__inner">{children}</div>
          </div>
        </ShellFrame>
      </DoctorWorkspaceProvider>
    </BiznizLangProvider>
  )
}
