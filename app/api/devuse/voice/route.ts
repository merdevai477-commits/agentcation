import { auth } from '@clerk/nextjs/server'
import { handleDevuseVoice, verifyDevuseVoiceStatus } from '@/lib/server/devuse-voice'

export async function GET() {
  const { userId } = await auth()
  const res = await verifyDevuseVoiceStatus({ userId })
  return Response.json(res.body, { status: res.status })
}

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
