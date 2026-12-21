import { auth } from '@clerk/nextjs/server'
import { enqueueMobileCommand } from '@/lib/server/devuse-relay'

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
  const res = enqueueMobileCommand(userId, raw)
  return Response.json(res.body, { status: res.status })
}
