import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { incidentSummary, proposalJson } from '@/lib/server/dave/serialize'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()
    const proposals = await prisma.daveFixProposal.findMany({
      where: { incident: { organizationId } },
      include: { incident: { include: { repo: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    return Response.json({
      success: true,
      proposals: proposals.map((p) => ({
        ...proposalJson(p),
        incident: { ...incidentSummary(p.incident), rootCause: p.incident.rootCause },
      })),
    })
  } catch (err) {
    return jsonError(err)
  }
}
