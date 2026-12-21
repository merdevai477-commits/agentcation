'use client'

import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'
import { BiznizTopbar } from '@/components/bizniz/shell/topbar'
import { DoctorPage } from '@/components/dave/ui/doctor-page'
import { DevuseWorkspace } from './devuse-workspace'
import { devuseCopy, type DevuseVariant } from './types'

export function DevusePage({ variant }: { variant: DevuseVariant }) {
  const { lang, isRtl } = useBiznizLang()
  const copy = devuseCopy(lang)

  if (variant === 'dave') {
    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="-mx-3 -my-3 sm:-mx-4 sm:-my-4 lg:mx-0 lg:my-0">
        <div className="hidden lg:block">
          <DoctorPage title={copy.title} subtitle={copy.subtitle}>
            <DevuseWorkspace lang={lang} variant="dave" />
          </DoctorPage>
        </div>
        <div className="lg:hidden">
          <DevuseWorkspace lang={lang} variant="dave" />
        </div>
      </div>
    )
  }

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="-mx-3 -my-3 sm:-mx-4 sm:-my-4 lg:mx-0 lg:my-0">
      <div className="hidden lg:block">
        <BiznizTopbar title={copy.title} subtitle={copy.subtitle} eyebrow="Devuse · AI Agent" />
      </div>
      <DevuseWorkspace lang={lang} variant="bizniz" />
    </div>
  )
}
