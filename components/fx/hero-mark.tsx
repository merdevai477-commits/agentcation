'use client'

import { useEffect, useRef } from 'react'

export function HeroMark() {
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return

    const onMove = (event: PointerEvent) => {
      const rect = stage.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width - 0.5
      const y = (event.clientY - rect.top) / rect.height - 0.5
      stage.style.setProperty('--rx', `${(-y * 18).toFixed(2)}deg`)
      stage.style.setProperty('--ry', `${(x * 22).toFixed(2)}deg`)
      stage.style.setProperty('--px', `${(x * 18).toFixed(1)}px`)
      stage.style.setProperty('--py', `${(y * 14).toFixed(1)}px`)
    }
    const onLeave = () => {
      stage.style.setProperty('--rx', '8deg')
      stage.style.setProperty('--ry', '-12deg')
      stage.style.setProperty('--px', '0px')
      stage.style.setProperty('--py', '0px')
    }
    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerleave', onLeave)
    return () => {
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div ref={stageRef} className="hero-stage" aria-hidden>
      <div className="hero-stage__glow" />
      <div className="hero-stage__rig">
        <span className="hero-ring hero-ring--a" />
        <span className="hero-ring hero-ring--b" />
        <span className="hero-ring hero-ring--c" />
        <img src="/logo-mark.svg" alt="" className="hero-mark" />
      </div>
      <div className="hero-stage__floor" />
    </div>
  )
}
