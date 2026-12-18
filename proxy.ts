import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import { desktopAuthLimiter, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit'

// /auth/desktop-start and /auth/desktop-exchange are public (the exchange runs inside
// Electron before it has a session). /auth/desktop-complete requires a signed-in user.
const isDesktopComplete = createRouteMatcher(['/auth/desktop-complete(.*)'])
const isDesktopExchange = createRouteMatcher(['/auth/desktop-exchange(.*)'])

export default clerkMiddleware(async (auth, req) => {
  if (isDesktopExchange(req)) {
    const ip = getClientIp(req.headers)
    const rl = desktopAuthLimiter.check(`desktop-exchange:${ip}`)
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds)
  }
  if (isDesktopComplete(req)) await auth.protect()
})

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
    '/__clerk/(.*)',
  ],
}
