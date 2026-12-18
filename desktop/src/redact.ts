const QUERY_SECRETS = /((?:[?&\s]|^)(?:ticket|token|code|state|__clerk_[a-z_]+)=)[^&\s"';]+/gi
const AUTH_HEADER = /(authorization\s*[:=]\s*(?:bearer\s+|basic\s+)?)[^\r\n"';,]+/gi
const COOKIE_HEADER = /((?:set-)?cookie\s*[:=]\s*)[^\r\n]+/gi

export function redactString(input: string): string {
  return input
    .replace(QUERY_SECRETS, '$1[redacted]')
    .replace(AUTH_HEADER, '$1[redacted]')
    .replace(COOKIE_HEADER, '$1[redacted]')
}

export function redactValue(value: unknown): unknown {
  if (typeof value === 'string') return redactString(value)
  if (value instanceof Error) {
    const e = new Error(redactString(value.message))
    e.name = value.name
    return e
  }
  if (Array.isArray(value)) return value.map(redactValue)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = redactValue(v)
    return out
  }
  return value
}
