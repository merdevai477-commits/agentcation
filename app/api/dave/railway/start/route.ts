import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { newPkce, newRailwayState, railwayAuthorizeUrl, railwayOauthCookies } from '@/lib/server/dave/railway'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Sends the signed-in user to Railway to choose which projects Dev Doctor may see. */
export async function GET(req: Request) {
  try {
    const { userId } = await requireUserContext()
    const state = newRailwayState(userId)
    const { verifier, challenge } = newPkce()
    const headers = new Headers({ Location: railwayAuthorizeUrl(req, state, challenge) })
    for (const item of railwayOauthCookies(state, verifier)) headers.append('Set-Cookie', item)
    return new Response(null, { status: 302, headers })
  } catch (err) {
    return jsonError(err)
  }
}
