import { verifyMetaSignature } from '@/lib/server/meta-graph'
import { acceptMetaEvent, parseMetaEvents, webhookShape } from '@/lib/server/meta-inbound'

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

/** Incoming Messenger and Instagram events. Ack immediately, then reply in the background. */
export async function POST(req: Request) {
  const raw = await req.text()
  if (!verifyMetaSignature(raw, req.headers.get('x-hub-signature-256'))) {
    return new Response('Forbidden', { status: 403 })
  }

  let body: unknown = null
  try {
    body = JSON.parse(raw)
  } catch {
    body = null
  }
  const object = body && typeof body === 'object' && 'object' in body ? String((body as { object?: string }).object || 'unknown') : 'invalid'
  const events = body ? parseMetaEvents(body) : []
  console.log('[meta/webhook]', object, 'events', events.length, 'bytes', raw.length, webhookShape(body))

  for (const event of events) {
    void acceptMetaEvent(event).catch((err) => console.error('[meta/webhook]', (err as Error).message))
  }
  return Response.json({ ok: true })
}
