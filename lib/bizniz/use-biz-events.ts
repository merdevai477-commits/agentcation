'use client'

import { useEffect, useRef } from 'react'
import { useAuth } from '@clerk/nextjs'
import { subscribeWhatsAppEvents } from '@/lib/bizniz/api'

const LIVE_EVENTS = new Set(['message', 'automation', 'ready', 'status'])

type Listener = (type: string) => void

// Single shared SSE subscription across the whole app so we never open multiple
// concurrent /api/bizniz/whatsapp/events streams (which would starve HTTP/1.1 fetch slots).
const listeners = new Set<Listener>()
let stopShared: (() => void) | null = null
let activeGetToken: (() => Promise<string | null>) | null = null

function ensureSharedStream(getToken: () => Promise<string | null>) {
  activeGetToken = getToken
  if (stopShared) return
  stopShared = subscribeWhatsAppEvents(
    () => (activeGetToken ? activeGetToken() : Promise.resolve(null)),
    (payload) => {
      const type = String(payload.type || '')
      if (!LIVE_EVENTS.has(type)) return
      for (const fn of listeners) fn(type)
    },
  )
}

function releaseSharedStream() {
  if (listeners.size === 0 && stopShared) {
    stopShared()
    stopShared = null
  }
}

/** Calls `onChange` (debounced) whenever the server pushes a WhatsApp/inbox event for this user. */
export function useBizEvents(onChange: (type: string) => void, debounceMs = 400) {
  const { getToken, isSignedIn } = useAuth()
  const handler = useRef(onChange)
  handler.current = onChange

  useEffect(() => {
    if (!isSignedIn) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const listener: Listener = (type) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => handler.current(type), debounceMs)
    }
    listeners.add(listener)
    ensureSharedStream(() => getToken())

    return () => {
      if (timer) clearTimeout(timer)
      listeners.delete(listener)
      releaseSharedStream()
    }
  }, [debounceMs, getToken, isSignedIn])
}
