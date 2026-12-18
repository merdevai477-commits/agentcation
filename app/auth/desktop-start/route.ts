import { auth } from '@clerk/nextjs/server'
import { isWellFormedState, validateSafeRelativePath } from '@/lib/desktop-constants'
import { publicOrigin } from '@/lib/server/dave/http'
import { desktopAuthLimiter, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Opened in the user's default browser by the desktop app. Public by design. */
export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = desktopAuthLimiter.check(`desktop-start:${ip}`)
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds)

  const url = new URL(req.url)
  const state = url.searchParams.get('state')
  if (!isWellFormedState(state)) return new Response('Bad request', { status: 400 })
  const next = validateSafeRelativePath(url.searchParams.get('next'))

  const complete = `/auth/desktop-complete?${new URLSearchParams({ state, next })}`
  const { userId } = await auth()
  const target = userId ? complete : `/sign-in?${new URLSearchParams({ redirect_url: complete })}`
  return new Response(null, {
    status: 302,
    headers: { Location: new URL(target, publicOrigin(req)).toString(), 'Cache-Control': 'no-store' },
  })
}
