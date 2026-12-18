import { CLERK_HOSTS } from './shared/generated-config'
import {
  AUTH_STATE_TTL_MS,
  DEFAULT_DESKTOP_PATH,
  DESKTOP_UA_PREFIX,
  PROTOCOL_SCHEME,
  validateSafeRelativePath,
} from './shared/desktop-constants'

export { AUTH_STATE_TTL_MS, DEFAULT_DESKTOP_PATH, DESKTOP_UA_PREFIX, PROTOCOL_SCHEME, validateSafeRelativePath }

export const APP_USER_MODEL_ID = 'com.agentication.desktop'
export const PRODUCTION_URL = 'https://agintication.com'
export const DEV_URL = 'http://localhost:3000'
const PRODUCTION_ORIGINS = ['https://agintication.com'] as const

export function resolveServerUrl(isPackaged: boolean, env: NodeJS.ProcessEnv = process.env): string {
  const override = env.DESKTOP_SERVER_URL?.trim()
  const raw = override || (isPackaged ? PRODUCTION_URL : DEV_URL)
  const u = new URL(raw)
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopback(u.hostname))) {
    throw new Error('DESKTOP_SERVER_URL must be https (http allowed for localhost only)')
  }
  return u.origin
}

function isLoopback(host: string) {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

/** Exact-origin allow-lists. Membership is tested with Set.has on `new URL(x).origin` — never prefix/substring. */
export interface OriginPolicy {
  readonly app: ReadonlySet<string>
  readonly navigation: ReadonlySet<string>
}

export function createOriginPolicy(serverUrl: string, clerkHosts: readonly string[] = CLERK_HOSTS): OriginPolicy {
  const app = new Set<string>([new URL(serverUrl).origin, ...PRODUCTION_ORIGINS])
  const navigation = new Set<string>(app)
  for (const host of clerkHosts) navigation.add(`https://${host}`)
  return { app, navigation }
}

/** `new URL(url).origin`, or null if unparsable / opaque (file:, data:, javascript:, …). */
export function originOf(url: string | undefined | null): string | null {
  if (typeof url !== 'string' || url.length === 0 || url.length > 4096) return null
  try {
    const origin = new URL(url).origin
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

export function isTrustedAppOrigin(url: string | undefined | null, policy: OriginPolicy): boolean {
  const o = originOf(url)
  return o !== null && policy.app.has(o)
}

export function isAllowedNavigation(url: string | undefined | null, policy: OriginPolicy): boolean {
  const o = originOf(url)
  return o !== null && policy.navigation.has(o)
}

/** http(s) only, no embedded credentials. */
export function isHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length === 0 || url.length > 4096) return false
  try {
    const u = new URL(url)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.username === '' && u.password === ''
  } catch {
    return false
  }
}

export function assertOpenExternalPayload(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error('Invalid payload')
  }
  const url = (payload as Record<string, unknown>).url
  if (!isHttpUrl(url)) throw new Error('Invalid payload')
  return url
}
