import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { encryptJson } from '@/lib/server/dave/crypto'
import { httpError } from '@/lib/server/dave/http'
import { getSentryOrganization, normalizeSentryUrl } from '@/lib/server/dave/sentry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Body: `{ orgSlug, authToken, clientSecret, baseUrl? }` from a Sentry internal integration. */
export async function POST(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const orgSlug = String(body.orgSlug ?? '').trim()
    const authToken = String(body.authToken ?? '').trim()
    const clientSecret = String(body.clientSecret ?? '').trim()
    if (!/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(orgSlug)) throw httpError('Invalid Sentry organization slug', 400)
    if (authToken.length < 20) throw httpError('Auth token looks invalid', 400)
    if (clientSecret.length < 20) throw httpError('Client secret looks invalid', 400)

    let baseUrl: string
    try {
      baseUrl = normalizeSentryUrl(body.baseUrl as string | undefined)
    } catch (err) {
      throw httpError((err as Error).message || 'Invalid Sentry URL', 400)
    }

    let org: { slug: string; name: string }
    try {
      org = await getSentryOrganization(baseUrl, authToken, orgSlug)
    } catch (err) {
      throw httpError(`Could not verify with Sentry — ${(err as Error).message}`, 400)
    }

    const secretEnc = encryptJson({ authToken, clientSecret })
    const integration = await prisma.daveIntegration.upsert({
      where: { organizationId_provider: { organizationId, provider: 'sentry' } },
      create: {
        organizationId,
        provider: 'sentry',
        externalId: org.slug,
        accountLabel: org.name,
        config: { baseUrl },
        secretEnc,
      },
      update: {
        externalId: org.slug,
        accountLabel: org.name,
        config: { baseUrl },
        secretEnc,
        status: 'connected',
        lastError: null,
      },
    })
    return Response.json({ success: true, id: integration.id })
  } catch (err) {
    return jsonError(err)
  }
}
