import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STATUSES = ['pending', 'approved', 'rejected'] as const

/** Body: `{ answer?: string, status?: 'pending' | 'approved' | 'rejected' }` */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as { answer?: unknown; status?: unknown }

    const existing = await prisma.answerEntry.findFirst({ where: { id, organizationId } })
    if (!existing) throw Object.assign(new Error('Answer not found'), { status: 404 })

    const data: { answer?: string; status?: string } = {}
    if (typeof body.answer === 'string') {
      const answer = body.answer.trim()
      if (!answer) throw Object.assign(new Error('The answer cannot be empty'), { status: 400 })
      data.answer = answer.slice(0, 4000)
    }
    if (typeof body.status === 'string') {
      if (!STATUSES.includes(body.status as (typeof STATUSES)[number])) {
        throw Object.assign(new Error('Unknown status'), { status: 400 })
      }
      data.status = body.status
    }
    if (!Object.keys(data).length) {
      throw Object.assign(new Error('Nothing to update'), { status: 400 })
    }

    await prisma.answerEntry.update({ where: { id }, data })
    return Response.json({ success: true })
  } catch (err) {
    return jsonError(err)
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { id } = await params
    const existing = await prisma.answerEntry.findFirst({ where: { id, organizationId } })
    if (!existing) throw Object.assign(new Error('Answer not found'), { status: 404 })
    await prisma.answerEntry.delete({ where: { id } })
    return Response.json({ success: true })
  } catch (err) {
    return jsonError(err)
  }
}
