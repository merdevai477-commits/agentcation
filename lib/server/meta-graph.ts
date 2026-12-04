import { createHmac, timingSafeEqual } from 'node:crypto'
import { publicOrigin } from './dave/http'

export const META_GRAPH = 'https://graph.facebook.com/v21.0'

export const META_SCOPES = [
  'pages_show_list',
  'pages_messaging',
  'pages_manage_metadata',
  'instagram_basic',
  'instagram_manage_messages',
  'business_management',
].join(',')

export function metaAppId() {
  const id = process.env.META_APP_ID?.trim()
  if (!id) throw Object.assign(new Error('META_APP_ID is not configured'), { status: 503 })
  return id
}

export function metaAppSecret() {
  const secret = process.env.META_APP_SECRET?.trim()
  if (!secret) throw Object.assign(new Error('META_APP_SECRET is not configured'), { status: 503 })
  return secret
}

export function metaRedirectUri(req: Request) {
  return `${publicOrigin(req)}/api/meta/oauth/callback`
}

export function verifyMetaSignature(raw: string, header: string | null) {
  const secret = process.env.META_APP_SECRET?.trim()
  if (!secret) return true
  if (!header) return false
  const expected = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`
  const a = Buffer.from(header)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

type GraphError = { error?: { message?: string; code?: number } }

async function graph<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${META_GRAPH}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  })
  const data = (await res.json().catch(() => ({}))) as T & GraphError
  if (!res.ok || data.error) {
    const message = data.error?.message || `Graph ${res.status}`
    throw Object.assign(new Error(message), { status: 502 })
  }
  return data
}

export type MetaPageAccount = {
  id: string
  name: string
  access_token: string
  instagram_business_account?: { id?: string; username?: string } | null
}

export async function exchangeCode(code: string, redirectUri: string) {
  const url = new URL(`${META_GRAPH}/oauth/access_token`)
  url.searchParams.set('client_id', metaAppId())
  url.searchParams.set('client_secret', metaAppSecret())
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('code', code)
  const res = await fetch(url)
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } }
  if (!res.ok || !data.access_token) {
    throw Object.assign(new Error(data.error?.message || 'Facebook did not return a token'), { status: 502 })
  }
  return longLivedUserToken(data.access_token)
}

async function longLivedUserToken(shortToken: string) {
  const url = new URL(`${META_GRAPH}/oauth/access_token`)
  url.searchParams.set('grant_type', 'fb_exchange_token')
  url.searchParams.set('client_id', metaAppId())
  url.searchParams.set('client_secret', metaAppSecret())
  url.searchParams.set('fb_exchange_token', shortToken)
  const res = await fetch(url)
  const data = (await res.json().catch(() => ({}))) as { access_token?: string }
  return data.access_token || shortToken
}

export async function listManagedPages(userToken: string) {
  const data = await graph<{ data?: MetaPageAccount[] }>(
    '/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50',
    userToken,
  )
  return data.data || []
}

export async function subscribePage(pageId: string, pageToken: string) {
  const fields = 'messages,messaging_postbacks,message_deliveries,message_reads'
  await graph(`/${pageId}/subscribed_apps?subscribed_fields=${fields}`, pageToken, { method: 'POST' })
}

export async function sendMetaText({
  platform,
  pageId,
  instagramId,
  token,
  recipientId,
  text,
}: {
  platform: 'instagram' | 'messenger'
  pageId: string
  instagramId: string | null
  token: string
  recipientId: string
  text: string
}) {
  const sender = platform === 'instagram' ? instagramId || pageId : pageId
  const body: Record<string, unknown> = {
    recipient: { id: recipientId },
    message: { text: text.slice(0, 1000) },
  }
  if (platform === 'messenger') body.messaging_type = 'RESPONSE'
  await graph(`/${sender}/messages`, token, { method: 'POST', body: JSON.stringify(body) })
}
