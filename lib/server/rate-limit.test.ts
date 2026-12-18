import assert from 'node:assert/strict'
import test from 'node:test'
import { SlidingWindowLimiter, getClientIp } from './rate-limit'

test('SlidingWindowLimiter allows up to limit and returns 429 metadata after', () => {
  let t = 10_000
  const limiter = new SlidingWindowLimiter(3, 60_000, () => t)

  assert.equal(limiter.check('1.2.3.4').allowed, true)
  t += 1_000
  assert.equal(limiter.check('1.2.3.4').allowed, true)
  t += 1_000
  assert.equal(limiter.check('1.2.3.4').allowed, true)

  const blocked = limiter.check('1.2.3.4')
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.remaining, 0)
  assert.ok(blocked.retryAfterSeconds >= 1 && blocked.retryAfterSeconds <= 60)

  // Separate IP is unaffected
  assert.equal(limiter.check('5.6.7.8').allowed, true)

  // Sliding window expires oldest hit after 60s
  t += 58_001
  assert.equal(limiter.check('1.2.3.4').allowed, true)
})

test('getClientIp prefers Railway proxy headers and ignores spoofed leading x-forwarded-for', () => {
  assert.equal(
    getClientIp(new Headers({ 'x-envoy-external-address': '198.51.100.9', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' })),
    '198.51.100.9',
  )
  assert.equal(
    getClientIp(new Headers({ 'x-real-ip': '198.51.100.2', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' })),
    '198.51.100.2',
  )
  // Rightmost x-forwarded-for entry is the one appended by the edge proxy
  assert.equal(getClientIp(new Headers({ 'x-forwarded-for': 'spoofed.1.2.3, 203.0.113.45' })), '203.0.113.45')
  assert.equal(getClientIp(new Headers()), 'unknown')
})
