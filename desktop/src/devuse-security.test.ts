import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertSupportedApiVersion,
  assertTrustedDevuseSender,
  clampDesktopArmingMs,
  DEVUSE_API_VERSION,
  DEVUSE_MAX_TEXT_LENGTH,
  DEVUSE_MIN_ARMING_MS,
  DevuseRateLimiter,
  DevuseSubmitSchema,
  isTrustedDevuseOrigin,
} from './devuse-security'

test('zod DevuseSubmitSchema accepts valid input and rejects empty or oversized text', () => {
  const ok = DevuseSubmitSchema.safeParse({
    id: 'cmd-1',
    sessionId: 's-1',
    text: 'افتح المفكرة',
    apiVersion: DEVUSE_API_VERSION,
  })
  assert.equal(ok.success, true)

  const empty = DevuseSubmitSchema.safeParse({
    id: 'cmd-2',
    sessionId: 's-1',
    text: '   ',
  })
  assert.equal(empty.success, false)

  const tooLong = DevuseSubmitSchema.safeParse({
    id: 'cmd-3',
    sessionId: 's-1',
    text: 'a'.repeat(DEVUSE_MAX_TEXT_LENGTH + 1),
  })
  assert.equal(tooLong.success, false)
})

test('sender and origin validation rejects iframes, foreign origins, and localhost in packaged builds', () => {
  assert.equal(isTrustedDevuseOrigin('https://agintication.com', true), true)
  assert.equal(isTrustedDevuseOrigin('http://localhost:3000', true), false)
  assert.equal(isTrustedDevuseOrigin('http://localhost:3000', false), true)
  assert.equal(isTrustedDevuseOrigin('https://evil.example', false), false)

  assert.doesNotThrow(() =>
    assertTrustedDevuseSender({
      senderId: 10,
      senderFrameUrl: 'https://agintication.com/dashboard/devuse',
      isMainFrame: true,
      mainWindowWebContentsId: 10,
      isPackaged: true,
    }),
  )

  assert.throws(
    () =>
      assertTrustedDevuseSender({
        senderId: 10,
        senderFrameUrl: 'https://agintication.com/dashboard/devuse',
        isMainFrame: false,
        mainWindowWebContentsId: 10,
        isPackaged: true,
      }),
    /Subframe IPC rejected/,
  )

  assert.throws(
    () =>
      assertTrustedDevuseSender({
        senderId: 99,
        senderFrameUrl: 'https://agintication.com/dashboard/devuse',
        isMainFrame: true,
        mainWindowWebContentsId: 10,
        isPackaged: true,
      }),
    /Untrusted webContents/,
  )

  assert.throws(
    () =>
      assertTrustedDevuseSender({
        senderId: 10,
        senderFrameUrl: 'http://localhost:3000/dashboard/devuse',
        isMainFrame: true,
        mainWindowWebContentsId: 10,
        isPackaged: true,
      }),
    /Untrusted origin/,
  )
})

test('clampDesktopArmingMs enforces minimum 3000ms countdown in main', () => {
  assert.equal(clampDesktopArmingMs(0), DEVUSE_MIN_ARMING_MS)
  assert.equal(clampDesktopArmingMs(500), DEVUSE_MIN_ARMING_MS)
  assert.equal(clampDesktopArmingMs(Number.NaN), DEVUSE_MIN_ARMING_MS)
  assert.equal(clampDesktopArmingMs(5000), 5000)
})

test('assertSupportedApiVersion rejects unknown versions and rate limiter caps bursts', () => {
  assert.doesNotThrow(() => assertSupportedApiVersion(DEVUSE_API_VERSION))
  assert.throws(() => assertSupportedApiVersion(999), /Unsupported Devuse API version/)

  let now = 1000
  const rl = new DevuseRateLimiter(2, 10_000, () => now)
  assert.equal(rl.tryConsume(), true)
  assert.equal(rl.tryConsume(), true)
  assert.equal(rl.tryConsume(), false)
  now += 10_001
  assert.equal(rl.tryConsume(), true)
})
