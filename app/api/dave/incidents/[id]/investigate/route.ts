import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { httpError } from '@/lib/server/dave/http'
import { startInvestigation } from '@/lib/server/dave/investigate'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Re-runs the investigation (e.g. after mapping a repository). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { id } = await params
    const incident = await prisma.daveIncident.findFirst({ where: { id, organizationId } })
    if (!incident) throw httpError('Incident not found', 404)
    // A restart can leave an incident stuck in "investigating"; allow a re-run once it is stale
    const stale = Date.now() - incident.updatedAt.getTime() > 10 * 60_000
    if (incident.status === 'investigating' && !stale) throw httpError('Investigation already running', 409)
    if (incident.status === 'fix_prepared') throw httpError('A pull request is already open for this incident', 409)
    startInvestigation(id)
    return Response.json({ success: true })
  } catch (err) {
    return jsonError(err)
  }
}
