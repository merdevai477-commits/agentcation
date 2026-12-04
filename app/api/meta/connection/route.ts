import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { publicMetaChannels } from '@/lib/server/meta-page'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()
    const rows = await prisma.metaPage.findMany({
      where: { organizationId },
      select: { platform: true, pageName: true, instagramUsername: true },
    })
    return Response.json({ success: true, ...publicMetaChannels(rows) })
  } catch (err) {
    return jsonError(err)
  }
}

export async function DELETE(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as { platform?: unknown }
    const platform = body.platform === 'instagram' ? 'instagram' : 'messenger'
    await prisma.metaPage.deleteMany({ where: { organizationId, platform } })
    return Response.json({ success: true, platform })
  } catch (err) {
    return jsonError(err)
  }
}
