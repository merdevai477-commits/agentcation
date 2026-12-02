import { prisma } from '@/lib/server/prisma'
import { requireUserContext } from '@/lib/server/require-user'
import { getInstallation, userOwnsInstallation } from '@/lib/server/dave/github'
import { publicOrigin } from '@/lib/server/dave/http'
import { syncGithubRepos } from '@/lib/server/dave/repos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GitHub "Callback URL" (with "Request user authorization during installation" enabled).
 * The OAuth code proves the signed-in user can access the installation, so nobody can attach someone else's install id.
 */
export async function GET(req: Request) {
  const back = (params: Record<string, string>) =>
    Response.redirect(`${publicOrigin(req)}/dashboard/integrations?${new URLSearchParams(params)}`, 302)

  try {
    const { organizationId } = await requireUserContext()
    const url = new URL(req.url)
    const code = url.searchParams.get('code')
    const installationId = url.searchParams.get('installation_id')

    if (!installationId) return back({ github: 'error', reason: 'missing_installation' })
    if (!code) return back({ github: 'error', reason: 'missing_oauth' })
    if (!/^\d+$/.test(installationId)) return back({ github: 'error', reason: 'bad_installation' })
    if (!(await userOwnsInstallation(code, installationId))) {
      return back({ github: 'error', reason: 'not_owner' })
    }

    const installation = await getInstallation(installationId)
    const integration = await prisma.daveIntegration.upsert({
      where: { organizationId_provider: { organizationId, provider: 'github' } },
      create: {
        organizationId,
        provider: 'github',
        externalId: installationId,
        accountLabel: installation.account?.login ?? null,
      },
      update: {
        externalId: installationId,
        accountLabel: installation.account?.login ?? null,
        status: 'connected',
        lastError: null,
      },
    })
    await syncGithubRepos(organizationId, integration.id, installationId)
    return back({ github: 'connected' })
  } catch (err) {
    console.error('[dave] github callback failed', err)
    const status = (err as { status?: number })?.status
    return back({ github: 'error', reason: status === 401 ? 'signin' : 'failed' })
  }
}
