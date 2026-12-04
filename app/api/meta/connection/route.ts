import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { publicMetaPage } from '@/lib/server/meta-page'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()
    const row = await prisma.metaPage.findUnique({ where: { organizationId } })
    return Response.json({ success: true, ...publicMetaPage(row) })
  } catch (err) {
    return jsonError(err)
  }
}

export async function DELETE() {
  try {
    const { organizationId } = await requireUserContext()
    await prisma.metaPage.deleteMany({ where: { organizationId } })
    return Response.json({ success: true, connected: false })
  } catch (err) {
    return jsonError(err)
  }
}
