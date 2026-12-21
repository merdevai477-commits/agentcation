import { auth } from '@clerk/nextjs/server'
import { getMobileStatusAndEvents } from '@/lib/server/devuse-relay'

export async function GET(req: Request) {
  const { userId } = await auth()
  if (!userId) {
    return Response.json({ ok: false, error: 'unauthenticated' }, { status: 401 })
  }
  const url = new URL(req.url)
  const since = Number(url.searchParams.get('since') ?? '0')
  const data = getMobileStatusAndEvents(userId, since)
  return Response.json({ ok: true, ...data })
}
