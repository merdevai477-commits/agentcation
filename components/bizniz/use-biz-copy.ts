'use client'

import { useCallback } from 'react'
import { dashboardCopy, relativeTimeIn } from '@/lib/bizniz/dashboard-copy'
import { useBiznizLang } from './use-bizniz-lang'

export function useBizCopy() {
  const { lang, isRtl, toggle } = useBiznizLang()
  const ago = useCallback((iso: string) => relativeTimeIn(lang, iso), [lang])
  return { t: dashboardCopy(lang), lang, isRtl, toggle, ago }
}
