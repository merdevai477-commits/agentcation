import { auth } from '@clerk/nextjs/server'
import {
  handleDesktopEvent,
  handleDesktopPoll,
  RelayDesktopPayloadSchema,
} from '@/lib/server/devuse-relay'

export async function POST(req: Request) {
  const { userId } = await auth()
  if (!userId) {
    return Response.json({ ok: false, error: 'unauthenticated' }, { status: 401 })
  }
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return Response.json({ ok: false, error: 'bad_request' }, { status: 400 })
  }
  const parsed = RelayDesktopPayloadSchema.safeParse(raw)
  if (!parsed.success) {
    return Response.json({ ok: false, error: 'bad_request' }, { status: 400 })
  }
  if (parsed.data.kind === 'poll') {
    const out = handleDesktopPoll(userId, parsed.data.deviceId, parsed.data.deviceName)
    return Response.json({ ok: true, actions: out.actions })
  }
  const out = handleDesktopEvent(userId, parsed.data.deviceId, parsed.data.event)
  return Response.json({ ok: true, seq: out.seq })
}
