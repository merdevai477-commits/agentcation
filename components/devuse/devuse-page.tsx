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
      <DoctorPage title={copy.title} subtitle={copy.subtitle}>
        <DevuseWorkspace lang={lang} variant="dave" />
      </DoctorPage>
    )
  }

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'}>
      <BiznizTopbar title={copy.title} subtitle={copy.subtitle} eyebrow="Devuse · AI Agent" />
      <DevuseWorkspace lang={lang} variant="bizniz" />
    </div>
  )
}
