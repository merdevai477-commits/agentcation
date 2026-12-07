import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { readDeploymentLogs } from '@/lib/server/dave/railway'
import { redact } from '@/lib/server/dave/investigate'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const deploymentId = new URL(req.url).searchParams.get('deploymentId') || ''
    const lines = (await readDeploymentLogs(organizationId, deploymentId)).map((line) => ({
      ...line,
      message: redact(line.message),
    }))
    return Response.json({ success: true, lines })
  } catch (err) {
    return jsonError(err)
  }
}
