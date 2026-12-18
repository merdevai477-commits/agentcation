'use client'

import { useSignIn } from '@clerk/nextjs'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useRef, useState } from 'react'
import { validateSafeRelativePath } from '@/lib/desktop-constants'

function DesktopExchangeInner() {
  const { signIn } = useSignIn()
  const params = useSearchParams()
  const router = useRouter()
  const started = useRef(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (started.current || !signIn) return
    started.current = true

    const ticket = params.get('ticket')
    const next = validateSafeRelativePath(params.get('next'))
    // Never leave the ticket in the address bar or history.
    window.history.replaceState(null, '', '/auth/desktop-exchange')
    if (!ticket) {
      setError('Missing sign-in ticket.')
      return
    }

    void (async () => {
      try {
        const created = await signIn.ticket({ ticket })
        if (created?.error) throw created.error
        const done = await signIn.finalize({
          navigate: ({ decorateUrl }) => {
            const url = decorateUrl(next)
            if (url.startsWith('http')) window.location.href = url
            else router.replace(url)
          },
        })
        if (done?.error) throw done.error
      } catch {
        setError('This sign-in link expired or was already used.')
      }
    })()
  }, [signIn, params, router])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
      {error ? (
        <>
          <h1 className="text-xl font-semibold">Could not sign you in</h1>
          <p className="text-sm text-muted-foreground">{error}</p>
          <a href="/sign-in" className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background">
            Try signing in again
          </a>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Signing you in…</p>
      )}
    </main>
  )
}

/** Runs inside Electron: redeems the single-use ticket handed over by the deep link. */
export default function DesktopExchangePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center text-foreground">
          <p className="text-sm text-muted-foreground">Signing you in…</p>
        </main>
      }
    >
      <DesktopExchangeInner />
    </Suspense>
  )
}
