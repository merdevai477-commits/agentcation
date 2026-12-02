import { prisma } from '@/lib/server/prisma'
import { listInstallationRepos } from './github'

/** Mirrors the installation's repositories; repos removed from the installation are deleted, new ones start disabled. */
export async function syncGithubRepos(organizationId: string, integrationId: string, installationId: string) {
  const repos = await listInstallationRepos(installationId)
  const ids = repos.map((r) => String(r.id))
  await prisma.$transaction([
    prisma.daveRepo.deleteMany({ where: { organizationId, integrationId, githubId: { notIn: ids } } }),
    ...repos.map((r) =>
      prisma.daveRepo.upsert({
        where: { organizationId_githubId: { organizationId, githubId: String(r.id) } },
        create: {
          organizationId,
          integrationId,
          githubId: String(r.id),
          fullName: r.full_name,
          defaultBranch: r.default_branch || 'main',
          isPrivate: r.private,
        },
        update: { integrationId, fullName: r.full_name, defaultBranch: r.default_branch || 'main', isPrivate: r.private },
      }),
    ),
  ])
  return repos.length
}
