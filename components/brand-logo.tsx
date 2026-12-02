'use client'

import { useOptionalI18n } from '@/components/i18n'
import { copy } from '@/lib/copy'

type Props = {
  compact?: boolean
  className?: string
}

export function BrandLogo({ compact = false, className = '' }: Props) {
  const i18n = useOptionalI18n()
  const brand = i18n?.t.brand ?? copy.en.brand

  return (
    <a href="/" className={`logo-lockup brand-logo ${compact ? 'brand-logo--compact' : ''} ${className}`.trim()}>
      <img src="/logo-mark.svg" alt="" className="brand-logo__mark" width={40} height={40} />
      {!compact && <span className="brand-logo__word">{brand}</span>}
      <span className="sr-only">{brand}</span>
    </a>
  )
}
