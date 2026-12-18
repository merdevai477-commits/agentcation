'use client'

import { useState } from 'react'

/**
 * Rendered only inside the desktop app. `initialIsDesktop` comes from the User-Agent on the
 * server so the first paint is already correct (no flash).
 */
export function DesktopSignInBanner({
  initialIsDesktop,
  next,
}: {
  initialIsDesktop: boolean
  next?: string
}) {
  const [busy, setBusy] = useState(false)
  if (!initialIsDesktop) return null

  return (
    <div className="mb-4 w-full max-w-md rounded-lg border border-border bg-card p-4 text-center">
      <p className="mb-3 text-sm text-muted-foreground">
        Sign in with Google, GitHub or SSO in your default browser, then return here automatically.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await window.desktop?.startBrowserSignIn(next)
          } finally {
            setTimeout(() => setBusy(false), 4000)
          }
        }}
        className="w-full rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60"
      >
        {busy ? 'Waiting for browser…' : 'Continue in Browser'}
      </button>
    </div>
  )
}
