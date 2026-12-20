import { auth } from '@clerk/nextjs/server'
import { handleBrainPlan } from '@/lib/server/devuse-brain'

export async function POST(req: Request) {
  const { userId } = await auth()
  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return Response.json({ ok: false, error: 'bad_request' }, { status: 400 })
  }

  const res = await handleBrainPlan({ userId, rawBody })
  return Response.json(res.body, { status: res.status })
}
