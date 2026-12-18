import { auth, clerkClient } from '@clerk/nextjs/server'
import { DesktopHandoff } from '@/components/desktop-handoff'
import {
  PROTOCOL_SCHEME,
  SIGN_IN_TICKET_TTL_S,
  isWellFormedState,
  validateSafeRelativePath,
} from '@/lib/desktop-constants'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' as const }

export default async function DesktopCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; next?: string }>
}) {
  const { userId } = await auth()
  const { state, next } = await searchParams

  if (!userId || !isWellFormedState(state)) {
    return <DesktopHandoff deepLink={null} />
  }

  const client = await clerkClient()
  const token = await client.signInTokens.createSignInToken({
    userId,
    expiresInSeconds: SIGN_IN_TICKET_TTL_S,
  })

  const query = new URLSearchParams({
    ticket: token.token,
    state,
    next: validateSafeRelativePath(next),
  })
  return <DesktopHandoff deepLink={`${PROTOCOL_SCHEME}://auth-callback?${query}`} />
}
