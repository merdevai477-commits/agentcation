import { auth } from '@clerk/nextjs/server'
import { publicOrigin } from '@/lib/server/dave/http'
import { exchangeCode, listManagedPages, metaRedirectUri } from '@/lib/server/meta-graph'
import { clearOauthCookies, pickCookie, readCookie, readOauthState } from '@/lib/server/meta-oauth'
import { saveManagedPage } from '@/lib/server/meta-page'
import { ensureUserOrg } from '@/lib/server/org'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function back(origin: string, query: string, cookies: string[] = []) {
  const headers = new Headers()
  headers.set('Location', `${origin}/dashboard/authenticate?${query}`)
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 302, headers })
}

export async function GET(req: Request) {
  const origin = publicOrigin(req)
  const url = new URL(req.url)
  const { userId } = await auth()
  if (!userId) return Response.redirect(`${origin}/sign-in`)

  const oauthError = url.searchParams.get('error')
  if (oauthError) {
    return back(origin, `meta=error&reason=${encodeURIComponent(oauthError)}`, clearOauthCookies())
  }

  const state = url.searchParams.get('state')
  const cookieState = readCookie(req.headers.get('cookie'), 'meta_oauth_state')
  if (!state || state !== cookieState || !readOauthState(state, userId)) {
    return back(origin, 'meta=error&reason=state', clearOauthCookies())
  }

  const code = url.searchParams.get('code')
  if (!code) return back(origin, 'meta=error&reason=code', clearOauthCookies())

  try {
    const { organizationId } = await ensureUserOrg(userId)
    const userToken = await exchangeCode(code, metaRedirectUri(req))
    const pages = await listManagedPages(userToken)
    if (pages.length === 0) return back(origin, 'meta=error&reason=no_pages', clearOauthCookies())

    if (pages.length > 1) {
      return back(origin, 'meta=choose', [clearOauthCookies()[0]!, pickCookie(userToken)])
    }

    const { subscribed } = await saveManagedPage(userId, organizationId, pages[0]!)
    const query = subscribed ? 'meta=connected' : 'meta=connected&warn=subscribe'
    return back(origin, query, clearOauthCookies())
  } catch (err) {
    console.error('[meta/oauth]', (err as Error).message)
    return back(origin, `meta=error&reason=${encodeURIComponent((err as Error).message || 'token')}`, clearOauthCookies())
  }
}
