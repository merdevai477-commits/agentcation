import { prisma } from '@/lib/server/prisma'
import { requireUserContext } from '@/lib/server/require-user'
import { encryptJson } from '@/lib/server/dave/crypto'
import { publicOrigin } from '@/lib/server/dave/http'
import {
  clearRailwayOauthCookies,
  exchangeRailwayCode,
  railwayProfile,
  railwayRedirectUri,
  railwayStateValid,
  readRailwayCookies,
} from '@/lib/server/dave/railway'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const origin = publicOrigin(req)
  const back = (params: Record<string, string>) => {
    const headers = new Headers({
      Location: `${origin}/dashboard/integrations?${new URLSearchParams(params)}`,
    })
    for (const item of clearRailwayOauthCookies()) headers.append('Set-Cookie', item)
    return new Response(null, { status: 302, headers })
  }

  try {
    const { userId, organizationId } = await requireUserContext()
    const url = new URL(req.url)
    const oauthError = url.searchParams.get('error_description') || url.searchParams.get('error')
    if (oauthError) return back({ railway: 'error', reason: 'denied' })

    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    const cookies = readRailwayCookies(req.headers.get('cookie'))
    if (!code || !cookies.verifier) return back({ railway: 'error', reason: 'missing_oauth' })
    if (!state || state !== cookies.state || !railwayStateValid(state, userId)) {
      return back({ railway: 'error', reason: 'state' })
    }

    const secrets = await exchangeRailwayCode(code, railwayRedirectUri(req), cookies.verifier)
    const profile = await railwayProfile(secrets.accessToken)
    await prisma.daveIntegration.upsert({
      where: { organizationId_provider: { organizationId, provider: 'railway' } },
      create: {
        organizationId,
        provider: 'railway',
        externalId: profile.sub!,
        accountLabel: profile.name || profile.email || null,
        config: { email: profile.email ?? null, picture: profile.picture ?? null },
        secretEnc: encryptJson(secrets),
        status: 'connected',
      },
      update: {
        externalId: profile.sub!,
        accountLabel: profile.name || profile.email || null,
        config: { email: profile.email ?? null, picture: profile.picture ?? null },
        secretEnc: encryptJson(secrets),
        status: 'connected',
        lastError: null,
      },
    })
    return back({ railway: 'connected' })
  } catch (err) {
    console.error('[dave] railway callback failed', err)
    const status = (err as { status?: number })?.status
    return back({ railway: 'error', reason: status === 401 ? 'signin' : 'failed' })
  }
}
