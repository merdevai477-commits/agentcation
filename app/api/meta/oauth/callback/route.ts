import { auth } from '@clerk/nextjs/server'
import { publicOrigin } from '@/lib/server/dave/http'
import { exchangeCode, listManagedPages, metaRedirectUri } from '@/lib/server/meta-graph'
import { clearOauthCookies, finishPopup, pickCookie, readCookie, readOauthState } from '@/lib/server/meta-oauth'
import { saveManagedPage } from '@/lib/server/meta-page'
import { ensureUserOrg } from '@/lib/server/org'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function done(origin: string, result: Record<string, string>, cookies: string[] = []) {
  return finishPopup(origin, { platform: 'messenger', ...result }, cookies)
}

export async function GET(req: Request) {
  const origin = publicOrigin(req)
  const url = new URL(req.url)
  const { userId } = await auth()
  if (!userId) return Response.redirect(`${origin}/sign-in`)

  const oauthError = url.searchParams.get('error')
  if (oauthError) {
    return done(origin, { meta: 'error', reason: oauthError }, clearOauthCookies())
  }

  const state = url.searchParams.get('state')
  const cookieState = readCookie(req.headers.get('cookie'), 'meta_oauth_state')
  if (!state || state !== cookieState || !readOauthState(state, userId)) {
    return done(origin, { meta: 'error', reason: 'state' }, clearOauthCookies())
  }

  const code = url.searchParams.get('code')
  if (!code) return done(origin, { meta: 'error', reason: 'code' }, clearOauthCookies())

  try {
    const { organizationId } = await ensureUserOrg(userId)
    const userToken = await exchangeCode(code, metaRedirectUri(req))
    const pages = await listManagedPages(userToken)
    if (pages.length === 0) return done(origin, { meta: 'error', reason: 'no_pages' }, clearOauthCookies())

    if (pages.length > 1) {
      return done(origin, { meta: 'choose' }, [clearOauthCookies()[0]!, pickCookie(userToken)])
    }

    const { subscribed } = await saveManagedPage(userId, organizationId, pages[0]!)
    const result: Record<string, string> = { meta: 'connected' }
    if (!subscribed) result.warn = 'subscribe'
    return done(origin, result, clearOauthCookies())
  } catch (err) {
    console.error('[meta/oauth]', (err as Error).message)
    return done(origin, { meta: 'error', reason: (err as Error).message || 'token' }, clearOauthCookies())
  }
}
