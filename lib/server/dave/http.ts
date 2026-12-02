export function httpError(message: string, status: number) {
  return Object.assign(new Error(message), { status })
}

/** Public base URL used for redirects and the webhook URL shown to users. */
export function publicOrigin(req: Request) {
  const configured = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '')
  if (configured) return configured
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
  const proto = req.headers.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https')
  return host ? `${proto}://${host}` : new URL(req.url).origin
}
