import { auth } from '@clerk/nextjs/server'
import { publicOrigin } from '@/lib/server/dave/http'
import { instagramLoginUrl } from '@/lib/server/meta-graph'
import { facebookLoginUrl, finishPopup, newOauthState, stateCookie } from '@/lib/server/meta-oauth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const origin = publicOrigin(req)
  const url = new URL(req.url)
  const platform = url.searchParams.get('platform') === 'instagram' ? 'instagram' : 'messenger'

  const { userId } = await auth()
  if (!userId) return Response.redirect(`${origin}/sign-in`)

  try {
    const state = newOauthState(userId)
    const target = platform === 'instagram' ? instagramLoginUrl(req, state) : facebookLoginUrl(req, state)
    const headers = new Headers()
    headers.set('Location', target)
    headers.append('Set-Cookie', stateCookie(state))
    return new Response(null, { status: 302, headers })
  } catch (err) {
    return finishPopup(origin, { meta: 'error', platform, reason: (err as Error).message || 'config' })
  }
}
