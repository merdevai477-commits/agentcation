import { clerkClient } from '@clerk/nextjs/server'
import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { clearSession } from '@/lib/server/whatsapp-session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Deleting the account is irreversible, so the order matters: log out of
 * WhatsApp while the row holding its session still exists, then drop the data,
 * then the login itself.
 */
export async function DELETE() {
  try {
    const { userId, organizationId } = await requireUserContext()

    try {
      await clearSession(userId, organizationId)
    } catch (err) {
      // A business that never scanned a QR has nothing to log out of.
      console.warn('[account/delete] whatsapp cleanup', (err as Error).message)
    }

    const memberships = await prisma.organizationMembership.findMany({
      where: { userId },
      select: { id: true, organizationId: true },
    })

    for (const membership of memberships) {
      const others = await prisma.organizationMembership.count({
        where: { organizationId: membership.organizationId, userId: { not: userId } },
      })
      if (others === 0) {
        // Cascades the story, conversations, Meta channels and answer bank.
        await prisma.organization.delete({ where: { id: membership.organizationId } })
      } else {
        await prisma.organizationMembership.delete({ where: { id: membership.id } })
      }
    }

    await prisma.user.delete({ where: { id: userId } }).catch(() => undefined)

    const clerk = await clerkClient()
    await clerk.users.deleteUser(userId)

    return Response.json({ success: true })
  } catch (err) {
    return jsonError(err)
  }
}
