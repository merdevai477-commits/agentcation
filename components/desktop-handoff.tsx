'use client'

import { useEffect } from 'react'

/** Fires the agentcation:// deep link once, then scrubs the ticket from the address bar / history. */
export function DesktopHandoff({ deepLink }: { deepLink: string | null }) {
  useEffect(() => {
    if (!deepLink) return
    window.history.replaceState(null, '', '/auth/desktop-complete')
    window.location.assign(deepLink)
  }, [deepLink])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
      {deepLink ? (
        <>
          <h1 className="text-xl font-semibold">Signed in</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Returning to Agentication Desktop. If your browser asks, choose “Open Agentication”.
          </p>
          <a
            href={deepLink}
            className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background"
          >
            Open Agentication
          </a>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold">Sign-in link is invalid</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Go back to Agentication Desktop and choose “Continue in Browser” again.
          </p>
        </>
      )}
    </main>
  )
}
