import { DEFAULT_DESKTOP_PATH, PROTOCOL_SCHEME, validateSafeRelativePath } from './shared/desktop-constants'

export type DeepLink =
  | { kind: 'auth-callback'; ticket: string; state: string; next: string }
  | { kind: 'open'; path: string }

/** Pure parser — returns null for anything that is not a well-formed agentcation:// link. */
export function parseDeepLink(raw: string, scheme: string = PROTOCOL_SCHEME): DeepLink | null {
  if (typeof raw !== 'string' || raw.length > 4096) return null
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== `${scheme}:`) return null
  // `agentcation://auth-callback?...` → hostname is the action
  const action = u.hostname.toLowerCase()

  if (action === 'auth-callback') {
    const ticket = u.searchParams.get('ticket')
    const state = u.searchParams.get('state')
    if (!ticket || !state || ticket.length > 2048 || state.length > 256) return null
    return {
      kind: 'auth-callback',
      ticket,
      state,
      next: validateSafeRelativePath(u.searchParams.get('next'), DEFAULT_DESKTOP_PATH),
    }
  }
  if (action === 'open') {
    return { kind: 'open', path: validateSafeRelativePath(u.searchParams.get('path'), DEFAULT_DESKTOP_PATH) }
  }
  return null
}

/** Cold start / second-instance: find the first valid agentcation:// argument. */
export function extractDeepLinkFromArgv(argv: readonly string[], scheme: string = PROTOCOL_SCHEME): string | null {
  const prefix = `${scheme}://`
  for (const arg of argv) {
    const cleaned = arg.replace(/^"+|"+$/g, '')
    if (cleaned.toLowerCase().startsWith(prefix) && parseDeepLink(cleaned, scheme) !== null) {
      return cleaned
    }
  }
  return null
}
