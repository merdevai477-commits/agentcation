import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { incidentSummary } from '@/lib/server/dave/serialize'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()
    const incidents = await prisma.daveIncident.findMany({
      where: { organizationId },
      include: { repo: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    return Response.json({ success: true, incidents: incidents.map(incidentSummary) })
  } catch (err) {
    return jsonError(err)
  }
}
