'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Lightweight, zero-stall entrance motion — reveals immediately on mount without IntersectionObserver deadlocks. */
export function MotionIn({
  children,
  className,
  delay = 0,
  as = 'div',
}: {
  children: ReactNode
  className?: string
  delay?: number
  as?: 'div' | 'section' | 'li' | 'article'
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const frame = window.requestAnimationFrame(() => {
      el.classList.add('is-in')
    })
    return () => window.cancelAnimationFrame(frame)
  }, [])

  const cappedDelay = Math.min(delay, 90)
  const style = { transitionDelay: `${cappedDelay}ms` } satisfies CSSProperties
  const cls = cn('bz-motion', className)

  if (as === 'section') {
    return (
      <section ref={ref as never} className={cls} style={style}>
        {children}
      </section>
    )
  }
  if (as === 'li') {
    return (
      <li ref={ref as never} className={cls} style={style}>
        {children}
      </li>
    )
  }
  if (as === 'article') {
    return (
      <article ref={ref as never} className={cls} style={style}>
        {children}
      </article>
    )
  }
  return (
    <div ref={ref} className={cls} style={style}>
      {children}
    </div>
  )
}
