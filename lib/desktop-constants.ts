/**
 * Single source of truth shared by the Next.js app and the Electron shell.
 * Keep this file dependency-free: desktop/ imports it directly.
 */
export const PROTOCOL_SCHEME = 'agentcation'
export const DESKTOP_UA_PREFIX = 'AgenticationDesktop/'
export const DEFAULT_DESKTOP_PATH = '/dashboard'

/** Auth `state` lifetime (ms) and Clerk sign-in ticket lifetime (s). */
export const AUTH_STATE_TTL_MS = 120_000
export const SIGN_IN_TICKET_TTL_S = 120

/**
 * Accept only a same-origin relative path: starts with a single `/`, never `//`,
 * no backslash, no scheme, no control characters. Otherwise return the fallback.
 */
export function validateSafeRelativePath(
  input: string | null | undefined,
  fallback: string = DEFAULT_DESKTOP_PATH,
): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > 2048) return fallback
  if (!input.startsWith('/') || input.startsWith('//')) return fallback
  if (input.includes('\\')) return fallback
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(input)) return fallback
  if (/[\u2044\u2215\u29f8\ufe68\uff0f\uff3c]/.test(input)) return fallback
  // A scheme can only appear before the first `/`, `?` or `#` — but also reject
  // an encoded form of the dangerous characters in the path portion.
  const pathPart = input.split(/[?#]/)[0]!
  if (pathPart.includes(':') || pathPart.includes('//')) return fallback
  let decoded: string
  try {
    decoded = decodeURIComponent(pathPart)
  } catch {
    return fallback
  }
  if (decoded.startsWith('//') || decoded.includes('//') || decoded.includes('\\')) return fallback
  if (/(^|\/)\.\.(\/|$)/.test(decoded)) return fallback
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\u2044\u2215\u29f8\ufe68\uff0f\uff3c]/.test(decoded)) return fallback
  return input
}

/** `state` must be a url-safe token of sane length. */
export function isWellFormedState(state: string | null | undefined): state is string {
  return typeof state === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(state)
}
