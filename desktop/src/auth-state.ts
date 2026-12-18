import crypto from 'node:crypto'
import { AUTH_STATE_TTL_MS } from './shared/desktop-constants'

export type ConsumeResult = { ok: true } | { ok: false; reason: 'none' | 'expired' | 'mismatch' | 'malformed' }

/** In-memory, single-use login CSRF state. Never persisted, never logged. */
export class AuthStateStore {
  private current: { value: string; expiresAt: number } | null = null

  constructor(
    private readonly ttlMs: number = AUTH_STATE_TTL_MS,
    private readonly now: () => number = Date.now,
  ) {}

  create(): string {
    const value = crypto.randomBytes(32).toString('base64url')
    this.current = { value, expiresAt: this.now() + this.ttlMs }
    return value
  }

  /** Validates and ALWAYS clears the stored state (one attempt per state). */
  consume(incoming: unknown): ConsumeResult {
    const cur = this.current
    this.current = null
    if (!cur) return { ok: false, reason: 'none' }
    if (typeof incoming !== 'string' || incoming.length === 0 || incoming.length > 256) {
      return { ok: false, reason: 'malformed' }
    }
    if (this.now() > cur.expiresAt) return { ok: false, reason: 'expired' }
    const a = Buffer.from(cur.value)
    const b = Buffer.from(incoming)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'mismatch' }
    return { ok: true }
  }
}
