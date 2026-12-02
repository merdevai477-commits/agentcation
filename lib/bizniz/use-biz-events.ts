'use client'

import { useEffect, useRef } from 'react'
import { useAuth } from '@clerk/nextjs'
import { subscribeWhatsAppEvents } from '@/lib/bizniz/api'

const LIVE_EVENTS = new Set(['message', 'automation', 'ready', 'status'])

/** Calls `onChange` (debounced) whenever the server pushes a WhatsApp/inbox event for this user. */
export function useBizEvents(onChange: (type: string) => void, debounceMs = 400) {
  const { getToken, isSignedIn } = useAuth()
  const handler = useRef(onChange)
  handler.current = onChange

  useEffect(() => {
    if (!isSignedIn) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const stop = subscribeWhatsAppEvents(
      () => getToken(),
      (payload) => {
        const type = String(payload.type || '')
        if (!LIVE_EVENTS.has(type)) return
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => handler.current(type), debounceMs)
      },
    )
    return () => {
      if (timer) clearTimeout(timer)
      stop()
    }
  }, [debounceMs, getToken, isSignedIn])
}
