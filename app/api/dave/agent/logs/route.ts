import { prisma } from '@/lib/server/prisma'
import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { chatCompletion } from '@/lib/server/openrouter'
import { redact } from '@/lib/server/dave/investigate'
import { readDeploymentLogs } from '@/lib/server/dave/railway'
import { DAVE_DISPLAY_MODEL } from '@/lib/dave/constants'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SYSTEM = [
  'You are Dev Doctor. You read Railway runtime logs and the GitHub repositories the user enabled.',
  'Explain what is failing, quote the relevant log lines, and name the repository to inspect.',
  'Do not invent files, deploys, or fixes you cannot see. Do not ask to merge or deploy.',
  'Reply in the same language as the logs when they are clearly Arabic; otherwise reply in English.',
].join(' ')

export async function POST(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as {
      deploymentId?: string
      serviceName?: string
      projectName?: string
    }
    const deploymentId = body.deploymentId?.trim() || ''
    const lines = await readDeploymentLogs(organizationId, deploymentId, 100)
    const repos = await prisma.daveRepo.findMany({
      where: { organizationId, enabled: true },
      orderBy: { fullName: 'asc' },
    })
    const logText = lines
      .slice(-80)
      .map((line) => `${line.timestamp ?? ''} ${line.severity ?? ''} ${line.message}`.trim())
      .join('\n')
    const upstreamModel = process.env.DAVE_MODEL?.trim() || 'amazon/ergo-1.0'
    const summary = await chatCompletion({
      model: upstreamModel,
      title: 'Agentication Dev Doctor',
      temperature: 0.1,
      maxTokens: 1200,
      timeoutMs: 90_000,
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: [
            `Railway project: ${body.projectName || 'unknown'}`,
            `Service: ${body.serviceName || 'unknown'}`,
            repos.length
              ? `Watched repositories:\n${repos.map((repo) => `- ${repo.fullName} (${repo.defaultBranch})`).join('\n')}`
              : 'No GitHub repository is enabled yet.',
            '',
            'Runtime logs:',
            redact(logText || '(no log lines)'),
          ].join('\n'),
        },
      ],
    })
    return Response.json({ success: true, summary, model: DAVE_DISPLAY_MODEL })
  } catch (err) {
    return jsonError(err)
  }
}
