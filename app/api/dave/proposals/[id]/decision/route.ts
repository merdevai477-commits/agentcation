import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { httpError } from '@/lib/server/dave/http'
import { decideProposal } from '@/lib/server/dave/investigate'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Body: `{ approve: boolean, note?: string }` — approving opens a Draft PR; nothing is merged or deployed. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId, userId } = await requireUserContext()
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as { approve?: unknown; note?: unknown }
    if (typeof body.approve !== 'boolean') throw httpError('approve (boolean) is required', 400)
    const result = await decideProposal({
      organizationId,
      proposalId: id,
      approve: body.approve,
      userId,
      note: typeof body.note === 'string' ? body.note : undefined,
    })
    return Response.json({ success: true, ...result })
  } catch (err) {
    return jsonError(err)
  }
}
