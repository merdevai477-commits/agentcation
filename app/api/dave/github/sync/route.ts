import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { httpError } from '@/lib/server/dave/http'
import { syncGithubRepos } from '@/lib/server/dave/repos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST() {
  try {
    const { organizationId } = await requireUserContext()
    const integration = await prisma.daveIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: 'github' } },
    })
    if (!integration) throw httpError('GitHub is not connected', 404)
    try {
      const count = await syncGithubRepos(organizationId, integration.id, integration.externalId)
      await prisma.daveIntegration.update({
        where: { id: integration.id },
        data: { status: 'connected', lastError: null },
      })
      return Response.json({ success: true, count })
    } catch (err) {
      await prisma.daveIntegration.update({
        where: { id: integration.id },
        data: { status: 'error', lastError: (err as Error).message },
      })
      throw httpError((err as Error).message, 502)
    }
  } catch (err) {
    return jsonError(err)
  }
}
