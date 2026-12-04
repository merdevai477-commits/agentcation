import { auth } from '@clerk/nextjs/server'
import { publicOrigin } from '@/lib/server/dave/http'
import { exchangeInstagramCode, instagramProfile, instagramRedirectUri } from '@/lib/server/meta-graph'
import { clearOauthCookies, finishPopup, readCookie, readOauthState } from '@/lib/server/meta-oauth'
import { saveInstagramAccount } from '@/lib/server/meta-page'
import { ensureUserOrg } from '@/lib/server/org'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function done(origin: string, result: Record<string, string>) {
  return finishPopup(origin, { platform: 'instagram', ...result }, clearOauthCookies())
}

export async function GET(req: Request) {
  const origin = publicOrigin(req)
  const url = new URL(req.url)
  const { userId } = await auth()
  if (!userId) return Response.redirect(`${origin}/sign-in`)

  const oauthError = url.searchParams.get('error_description') || url.searchParams.get('error')
  if (oauthError) return done(origin, { meta: 'error', reason: oauthError })

  const state = url.searchParams.get('state')
  const cookieState = readCookie(req.headers.get('cookie'), 'meta_oauth_state')
  if (!state || state !== cookieState || !readOauthState(state, userId)) {
    return done(origin, { meta: 'error', reason: 'state' })
  }

  // Instagram appends #_ to the redirect, so the code can arrive with a trailing fragment marker.
  const code = url.searchParams.get('code')?.replace(/#_$/, '')
  if (!code) return done(origin, { meta: 'error', reason: 'code' })

  try {
    const { organizationId } = await ensureUserOrg(userId)
    const token = await exchangeInstagramCode(code, instagramRedirectUri(req))
    const profile = await instagramProfile(token)
    await saveInstagramAccount(userId, organizationId, profile, token)
    return done(origin, { meta: 'connected' })
  } catch (err) {
    console.error('[meta/oauth instagram]', (err as Error).message)
    return done(origin, { meta: 'error', reason: (err as Error).message || 'token' })
  }
}
