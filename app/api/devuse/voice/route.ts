import { auth } from '@clerk/nextjs/server'
import { handleDevuseVoice } from '@/lib/server/devuse-voice'

export async function POST(req: Request) {
  const { userId } = await auth()
  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return Response.json({ ok: false, error: 'bad_request' }, { status: 400 })
  }

  const res = await handleDevuseVoice({ userId, rawBody })
  return Response.json(res.body, { status: res.status })
}
