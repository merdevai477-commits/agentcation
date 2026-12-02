import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { httpError } from '@/lib/server/dave/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Body: `{ enabled?: boolean, sentryProject?: string | null }` */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireUserContext()
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as { enabled?: unknown; sentryProject?: unknown }

    const repo = await prisma.daveRepo.findFirst({ where: { id, organizationId } })
    if (!repo) throw httpError('Repository not found', 404)

    const data: { enabled?: boolean; sentryProject?: string | null } = {}
    if (typeof body.enabled === 'boolean') data.enabled = body.enabled
    if (body.sentryProject === null || typeof body.sentryProject === 'string') {
      const slug = (body.sentryProject ?? '').trim()
      if (slug && !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)) throw httpError('Invalid Sentry project slug', 400)
      data.sentryProject = slug || null
    }

    const updated = await prisma.daveRepo.update({ where: { id }, data })
    return Response.json({
      success: true,
      repo: { id: updated.id, enabled: updated.enabled, sentryProject: updated.sentryProject },
    })
  } catch (err) {
    return jsonError(err)
  }
}
