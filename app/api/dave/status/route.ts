import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { githubAppConfig } from '@/lib/server/dave/github'
import { publicOrigin } from '@/lib/server/dave/http'
import { loadRailwayProjects, railwayOAuthConfigured, type RailwayProject } from '@/lib/server/dave/railway'
import { DAVE_DISPLAY_MODEL } from '@/lib/dave/constants'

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
    const railway = integrations.find((i) => i.provider === 'railway')
    let railwayProjects: RailwayProject[] = []
    let railwayError = railway?.lastError ?? null
    if (railway) {
      try {
        railwayProjects = await loadRailwayProjects(organizationId)
        railwayError = null
      } catch (err) {
        railwayError = (err as Error).message
      }
    }

    return Response.json({
      success: true,
      live: Boolean(github || sentry || railway),
      daveModel: DAVE_DISPLAY_MODEL,
      githubAppConfigured: Boolean(githubAppConfig()),
      railwayAppConfigured: railwayOAuthConfigured(),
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
      railway: railway
        ? {
            id: railway.id,
            account: railway.accountLabel,
            status: railwayError ? 'error' : railway.status,
            lastError: railwayError,
            projects: railwayProjects,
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
