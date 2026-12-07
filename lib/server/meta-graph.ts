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

/** Whether the dashboard can offer this channel at all. Never reveals the values. */
export function messengerConfigured() {
  return Boolean(process.env.META_APP_ID?.trim() && process.env.META_APP_SECRET?.trim())
}

export function instagramConfigured() {
  return messengerConfigured() && Boolean(process.env.INSTAGRAM_CONFIG_ID?.trim())
}

/**
 * Instagram connects through Unified Login: the same Meta app id and secret as
 * Messenger, plus a Facebook Login for Business configuration. Instagram Login
 * with its own app id is not offered to apps created recently.
 */
export function instagramConfigId() {
  const id = process.env.INSTAGRAM_CONFIG_ID?.trim()
  if (!id) throw Object.assign(new Error('INSTAGRAM_CONFIG_ID is not configured'), { status: 503 })
  return id
}

export function instagramRedirectUri(req: Request) {
  return `${publicOrigin(req)}/api/meta/oauth/instagram/callback`
}

/** A configuration carries its own permissions, so no scope is sent here. */
export function instagramLoginUrl(req: Request, state: string) {
  const url = new URL('https://www.facebook.com/v21.0/dialog/oauth')
  url.searchParams.set('client_id', metaAppId())
  url.searchParams.set('redirect_uri', instagramRedirectUri(req))
  url.searchParams.set('config_id', instagramConfigId())
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('override_default_response_type', 'true')
  url.searchParams.set('state', state)
  return url.toString()
}

/** Returns a business integration system user token, which does not expire. */
export async function exchangeInstagramCode(code: string, redirectUri: string) {
  const url = new URL(`${META_GRAPH}/oauth/access_token`)
  url.searchParams.set('client_id', metaAppId())
  url.searchParams.set('client_secret', metaAppSecret())
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('code', code)
  const res = await fetch(url)
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } }
  if (!res.ok || !data.access_token) {
    throw Object.assign(new Error(data.error?.message || 'Meta did not return a token'), { status: 502 })
  }
  return data.access_token
}

export type InstagramProfile = { id: string; username: string }

/** With this token /me is the system user, so the accounts come from here. */
export async function listAssignedInstagramAccounts(token: string): Promise<InstagramProfile[]> {
  const data = await graph<{ data?: { id?: string; username?: string }[] }>(
    '/me/assigned_instagram_accounts?fields=id,username&limit=50',
    token,
  )
  return (data.data || [])
    .filter((account): account is { id: string; username?: string } => Boolean(account.id))
    .map((account) => ({ id: account.id, username: account.username || '' }))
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

/** Unified Login: each connected IG account must opt in or Meta never sends DMs. */
export async function subscribeInstagram(instagramId: string, token: string) {
  const fields = 'messages,messaging_postbacks,messaging_seen,messaging_referral,message_reactions'
  await graph(`/${instagramId}/subscribed_apps?subscribed_fields=${fields}`, token, { method: 'POST' })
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
  const body: Record<string, unknown> = {
    recipient: { id: recipientId },
    message: { text: text.slice(0, 1000) },
  }
  if (platform === 'messenger') body.messaging_type = 'RESPONSE'
  const sender = platform === 'instagram' ? instagramId || pageId : pageId
  await graph(`/${sender}/messages`, token, { method: 'POST', body: JSON.stringify(body) })
}
