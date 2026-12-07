import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { httpError } from '@/lib/server/dave/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Disconnects a provider and deletes its stored credentials (and, for GitHub, the repo list). Incidents are kept. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ provider: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { provider } = await params
    if (provider !== 'github' && provider !== 'sentry' && provider !== 'railway') throw httpError('Unknown provider', 400)
    await prisma.daveIntegration.deleteMany({ where: { organizationId, provider } })
    return Response.json({ success: true })
  } catch (err) {
    return jsonError(err)
  }
}
