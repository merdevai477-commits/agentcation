import { createHmac, timingSafeEqual } from 'node:crypto'

export type SentrySecrets = { authToken: string; clientSecret: string }
export type SentryConfig = { baseUrl: string }

export const DEFAULT_SENTRY_URL = 'https://sentry.io'

export function normalizeSentryUrl(raw: string | undefined | null) {
  const value = (raw || DEFAULT_SENTRY_URL).trim().replace(/\/+$/, '')
  const url = new URL(value)
  if (url.protocol !== 'https:') throw Object.assign(new Error('Sentry URL must use https'), { status: 400 })
  return url.origin
}

export function verifySentrySignature(rawBody: string, signature: string | null, clientSecret: string) {
  if (!signature) return false
  const expected = createHmac('sha256', clientSecret).update(rawBody, 'utf8').digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(signature.trim())
  return a.length === b.length && timingSafeEqual(a, b)
}

async function sentry<T>(baseUrl: string, token: string, path: string): Promise<T> {
  const res = await fetch(`${baseUrl}/api/0${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as T & { detail?: string }
  if (!res.ok) throw new Error(`Sentry ${res.status}: ${data?.detail || res.statusText}`)
  return data
}

export async function getSentryOrganization(baseUrl: string, token: string, orgSlug: string) {
  return sentry<{ slug: string; name: string }>(baseUrl, token, `/organizations/${encodeURIComponent(orgSlug)}/`)
}

export type StackFrame = {
  filename: string
  function: string | null
  lineNo: number | null
  inApp: boolean
  context: string | null
}

export type EventEvidence = {
  eventId: string | null
  exceptionType: string | null
  exceptionValue: string | null
  environment: string | null
  release: string | null
  frames: StackFrame[]
}

type RawFrame = {
  filename?: string | null
  absPath?: string | null
  module?: string | null
  function?: string | null
  lineNo?: number | null
  inApp?: boolean | null
  context?: [number, string][] | null
}

type RawEvent = {
  eventID?: string
  id?: string
  tags?: { key: string; value: string }[]
  release?: { version?: string } | null
  entries?: {
    type: string
    data?: {
      values?: { type?: string; value?: string; stacktrace?: { frames?: RawFrame[] } | null }[]
    }
  }[]
}

export async function latestEventEvidence(
  baseUrl: string,
  token: string,
  orgSlug: string,
  issueId: string,
): Promise<EventEvidence> {
  const event = await sentry<RawEvent>(
    baseUrl,
    token,
    `/organizations/${encodeURIComponent(orgSlug)}/issues/${encodeURIComponent(issueId)}/events/latest/`,
  )
  const tag = (k: string) => event.tags?.find((t) => t.key === k)?.value ?? null
  const exception = event.entries?.find((e) => e.type === 'exception')?.data?.values ?? []
  const last = exception[exception.length - 1]

  const frames: StackFrame[] = []
  for (const value of exception) {
    for (const f of value.stacktrace?.frames ?? []) {
      const filename = f.filename || f.absPath || f.module
      if (!filename) continue
      frames.push({
        filename,
        function: f.function ?? null,
        lineNo: f.lineNo ?? null,
        inApp: Boolean(f.inApp),
        context: f.context?.length ? f.context.map(([n, line]) => `${n}: ${line}`).join('\n') : null,
      })
    }
  }

  return {
    eventId: event.eventID || event.id || null,
    exceptionType: last?.type ?? null,
    exceptionValue: last?.value ?? null,
    environment: tag('environment'),
    release: event.release?.version ?? tag('release'),
    // Sentry orders frames oldest → crash site; keep the crash site first
    frames: frames.reverse().slice(0, 40),
  }
}

export function severityFromLevel(level: string | undefined | null) {
  switch ((level || '').toLowerCase()) {
    case 'fatal':
      return 'critical'
    case 'error':
      return 'high'
    case 'warning':
      return 'medium'
    default:
      return 'low'
  }
}
