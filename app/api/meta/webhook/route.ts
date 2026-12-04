export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Meta calls this once when you press "Verify and save" on Messenger / Instagram webhooks. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token')
  const challenge = url.searchParams.get('hub.challenge')
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim()

  if (mode === 'subscribe' && expected && token === expected && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  return new Response('Forbidden', { status: 403 })
}

/** Incoming Messenger and Instagram events. Ack immediately so Meta does not retry. */
export async function POST(req: Request) {
  const raw = await req.text()
  let object = 'unknown'
  try {
    object = String((JSON.parse(raw) as { object?: string }).object || 'unknown')
  } catch {
    object = 'invalid'
  }
  console.log('[meta/webhook]', object, 'bytes', raw.length)
  return Response.json({ ok: true })
}
