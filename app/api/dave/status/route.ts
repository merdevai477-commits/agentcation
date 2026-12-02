import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { githubAppConfig } from '@/lib/server/dave/github'
import { publicOrigin } from '@/lib/server/dave/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const [integrations, repos, openIncidents, pendingApprovals] = await Promise.all([
      prisma.daveIntegration.findMany({ where: { organizationId } }),
      prisma.daveRepo.findMany({ where: { organizationId }, orderBy: { fullName: 'asc' } }),
      prisma.daveIncident.count({ where: { organizationId, status: { notIn: ['resolved'] } } }),
      prisma.daveFixProposal.count({ where: { status: 'proposed', incident: { organizationId } } }),
    ])
    const github = integrations.find((i) => i.provider === 'github')
    const sentry = integrations.find((i) => i.provider === 'sentry')

    return Response.json({
      success: true,
      live: Boolean(github || sentry),
      githubAppConfigured: Boolean(githubAppConfig()),
      encryptionConfigured: (process.env.DAVE_ENCRYPTION_KEY?.trim().length ?? 0) >= 32,
      github: github
        ? { id: github.id, account: github.accountLabel, status: github.status, lastError: github.lastError }
        : null,
      sentry: sentry
        ? {
            id: sentry.id,
            orgSlug: sentry.externalId,
            account: sentry.accountLabel,
            baseUrl: (sentry.config as { baseUrl?: string }).baseUrl ?? null,
            status: sentry.status,
            lastError: sentry.lastError,
            webhookUrl: `${publicOrigin(req)}/api/dave/sentry/webhook/${sentry.id}`,
          }
        : null,
      repos: repos.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        defaultBranch: r.defaultBranch,
        isPrivate: r.isPrivate,
        enabled: r.enabled,
        sentryProject: r.sentryProject,
      })),
      counts: { openIncidents, pendingApprovals },
    })
  } catch (err) {
    return jsonError(err)
  }
}
