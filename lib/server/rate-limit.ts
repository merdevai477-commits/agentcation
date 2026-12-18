/**
 * Lightweight in-memory sliding-window rate limiter (per IP + bucket).
 * Designed for low-volume auth handoff endpoints (/auth/desktop-start, /auth/desktop-exchange).
 */
export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>()
  private readonly limit: number
  private readonly windowMs: number
  private readonly now: () => number

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit
    this.windowMs = windowMs
    this.now = now
  }

  check(key: string): RateLimitResult {
    const t = this.now()
    const cutoff = t - this.windowMs
    const prev = this.hits.get(key)
    const recent = prev ? prev.filter((ts) => ts > cutoff) : []

    if (recent.length >= this.limit) {
      this.hits.set(key, recent)
      const oldest = recent[0]!
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - t) / 1000))
      return { allowed: false, remaining: 0, retryAfterSeconds }
    }

    recent.push(t)
    this.hits.set(key, recent)

    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits) {
        if (list.length === 0 || list[list.length - 1]! <= cutoff) this.hits.delete(k)
      }
    }

    return { allowed: true, remaining: this.limit - recent.length, retryAfterSeconds: 0 }
  }
}

/**
 * Extract the client IP using headers overwritten/appended by Railway's edge proxy:
 * 1. `x-envoy-external-address` (set directly by Railway's Envoy proxy)
 * 2. `x-real-ip` (single IP set by the edge proxy)
 * 3. Rightmost entry in `x-forwarded-for` (Railway appends the real client IP at the end;
 *    a client can spoof earlier entries, never the rightmost proxy-appended entry).
 */
export function getClientIp(headers: Headers): string {
  const envoy = headers.get('x-envoy-external-address')?.trim()
  if (envoy) return envoy
  const real = headers.get('x-real-ip')?.trim()
  if (real) return real
  const fwd = headers.get('x-forwarded-for')
  if (fwd) {
    const parts = fwd.split(',').map((s) => s.trim()).filter(Boolean)
    const last = parts[parts.length - 1]
    if (last) return last
  }
  return 'unknown'
}

export const desktopAuthLimiter = new SlidingWindowLimiter(20, 60_000)

export function rateLimitResponse(retryAfterSeconds: number): Response {
  return new Response('Too many requests', {
    status: 429,
    headers: {
      'Retry-After': String(retryAfterSeconds),
      'Cache-Control': 'no-store',
    },
  })
}
