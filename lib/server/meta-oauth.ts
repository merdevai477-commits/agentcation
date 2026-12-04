import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { META_SCOPES, metaAppId, metaRedirectUri } from './meta-graph'
import { encryptMeta, decryptMeta } from './meta-token'

const STATE_COOKIE = 'meta_oauth_state'
const PICK_COOKIE = 'meta_pick'

function signingKey() {
  const raw = process.env.META_TOKEN_KEY?.trim() || process.env.DAVE_ENCRYPTION_KEY?.trim()
  if (!raw || raw.length < 32) {
    throw Object.assign(new Error('META_TOKEN_KEY is not configured'), { status: 503 })
  }
  return raw
}

export function newOauthState(userId: string) {
  const nonce = randomBytes(16).toString('hex')
  const exp = Date.now() + 10 * 60 * 1000
  const body = `${userId}.${nonce}.${exp}`
  const sig = createHmac('sha256', signingKey()).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function readOauthState(state: string | null, userId: string) {
  if (!state) return false
  const parts = state.split('.')
  if (parts.length !== 4) return false
  const [uid, nonce, exp, sig] = parts
  if (uid !== userId || !nonce || !exp || !sig) return false
  if (Number(exp) < Date.now()) return false
  const body = `${uid}.${nonce}.${exp}`
  const expected = createHmac('sha256', signingKey()).update(body).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function cookie(name: string, value: string, maxAge: number) {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`]
  if (process.env.NODE_ENV === 'production') parts.push('Secure')
  return parts.join('; ')
}

export function stateCookie(state: string) {
  return cookie(STATE_COOKIE, state, 600)
}

export function clearOauthCookies() {
  return [cookie(STATE_COOKIE, '', 0), cookie(PICK_COOKIE, '', 0)]
}

export function pickCookie(userToken: string) {
  return cookie(PICK_COOKIE, encryptMeta(JSON.stringify({ token: userToken, exp: Date.now() + 10 * 60 * 1000 })), 600)
}

export function readPickToken(header: string | null) {
  const raw = readCookie(header, PICK_COOKIE)
  if (!raw) return null
  try {
    const parsed = JSON.parse(decryptMeta(decodeURIComponent(raw))) as { token?: string; exp?: number }
    if (!parsed.token || !parsed.exp || parsed.exp < Date.now()) return null
    return parsed.token
  } catch {
    return null
  }
}

export function readCookie(header: string | null, name: string) {
  if (!header) return null
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return rest.join('=')
  }
  return null
}

export function facebookLoginUrl(req: Request, state: string) {
  const url = new URL('https://www.facebook.com/v21.0/dialog/oauth')
  url.searchParams.set('client_id', metaAppId())
  url.searchParams.set('redirect_uri', metaRedirectUri(req))
  url.searchParams.set('state', state)
  url.searchParams.set('scope', META_SCOPES)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('auth_type', 'rerequest')
  return url.toString()
}

/**
 * Connecting runs in a popup. Tell the dashboard how it went and close; if the
 * popup was lost (or someone opened the URL directly) fall back to the page.
 */
export function finishPopup(origin: string, result: Record<string, string>, cookies: string[] = []) {
  const payload = JSON.stringify({ source: 'meta-connect', ...result })
  const target = `${origin}/dashboard/authenticate?${new URLSearchParams(result)}`
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Agentication</title></head>
<body style="background:#0b0b11;color:#94a3b8;font-family:system-ui,sans-serif;padding:24px"><script>
(function () {
  var payload = ${payload};
  var target = ${JSON.stringify(target)};
  var sent = false;
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(payload, ${JSON.stringify(origin)});
      sent = true;
    }
  } catch (err) {}
  if (sent) {
    // Give the opener a tick to handle the message before this window disappears.
    setTimeout(function () { window.close(); }, 150);
  } else {
    window.location.replace(target);
  }
})();
</script></body></html>`
  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  for (const value of cookies) headers.append('Set-Cookie', value)
  return new Response(html, { status: 200, headers })
}
