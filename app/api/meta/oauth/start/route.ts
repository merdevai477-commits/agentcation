import { auth } from '@clerk/nextjs/server'
import { publicOrigin } from '@/lib/server/dave/http'
import { facebookLoginUrl, newOauthState, stateCookie } from '@/lib/server/meta-oauth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const origin = publicOrigin(req)
  const { userId } = await auth()
  if (!userId) return Response.redirect(`${origin}/sign-in`)

  try {
    const state = newOauthState(userId)
    const res = Response.redirect(facebookLoginUrl(req, state), 302)
    res.headers.append('Set-Cookie', stateCookie(state))
    return res
  } catch (err) {
    const reason = (err as Error).message || 'config'
    return Response.redirect(`${origin}/dashboard/authenticate?meta=error&reason=${encodeURIComponent(reason)}`)
  }
}
