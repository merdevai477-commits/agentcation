import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { DAVE_DISPLAY_MODEL } from '@/lib/dave/constants'
import {
  getWatchSession,
  runWatchScan,
  startWatchSession,
  stopWatchSession,
} from '@/lib/server/dave/watch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { organizationId } = await requireUserContext()
    const session = await getWatchSession(organizationId)
    return Response.json({ success: true, session, model: DAVE_DISPLAY_MODEL })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(req: Request) {
  try {
    const { organizationId } = await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as {
      action?: 'start' | 'stop' | 'scan'
      durationHours?: number
      intervalMinutes?: number
      postDeployGuard?: boolean
      deploymentId?: string
      serviceName?: string
      projectName?: string
      repoId?: string | null
    }

    if (body.action === 'stop') {
      const session = await stopWatchSession(organizationId)
      return Response.json({ success: true, session })
    }

    if (body.action === 'scan') {
      const result = await runWatchScan(organizationId, 'manual')
      return Response.json({ success: true, ...result })
    }

    if (!body.deploymentId?.trim()) {
      return Response.json({ error: 'Select a Railway service with an active deployment first.' }, { status: 400 })
    }

    const result = await startWatchSession(organizationId, {
      durationHours: Number(body.durationHours) || 4,
      intervalMinutes: Number(body.intervalMinutes) || 5,
      postDeployGuard: body.postDeployGuard === undefined ? true : Boolean(body.postDeployGuard),
      deploymentId: body.deploymentId.trim(),
      serviceName: body.serviceName?.trim() || 'Service',
      projectName: body.projectName?.trim() || 'Project',
      repoId: body.repoId ?? null,
    })
    return Response.json({ success: true, ...result })
  } catch (err) {
    return jsonError(err)
  }
}
