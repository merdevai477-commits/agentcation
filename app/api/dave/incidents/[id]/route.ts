import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { httpError } from '@/lib/server/dave/http'
import { incidentSummary, proposalJson, stepJson } from '@/lib/server/dave/serialize'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { id } = await params
    const incident = await prisma.daveIncident.findFirst({
      where: { id, organizationId },
      include: {
        repo: true,
        steps: { orderBy: { createdAt: 'asc' } },
        proposals: { orderBy: { createdAt: 'desc' } },
      },
    })
    if (!incident) throw httpError('Incident not found', 404)
    return Response.json({
      success: true,
      incident: {
        ...incidentSummary(incident),
        rootCause: incident.rootCause,
        evidence: incident.evidence,
        steps: incident.steps.map(stepJson),
        proposals: incident.proposals.map(proposalJson),
      },
    })
  } catch (err) {
    return jsonError(err)
  }
}
