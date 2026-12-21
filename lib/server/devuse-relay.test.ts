import test from 'node:test'
import assert from 'node:assert/strict'
import {
  enqueueMobileCommand,
  getMobileStatusAndEvents,
  handleDesktopEvent,
  handleDesktopPoll,
  RELAY_ONLINE_TTL_MS,
  resetRelayForTest,
} from './devuse-relay'
import { SlidingWindowLimiter } from './rate-limit'

test('mobile command is rejected when desktop is offline and accepted when online', () => {
  resetRelayForTest()
  const t0 = 100_000
  const offlineRes = enqueueMobileCommand(
    'user-1',
    { action: 'submit', id: 'c1', sessionId: 's1', text: 'افتح كرسر' },
    t0,
    new SlidingWindowLimiter(20, 60_000),
  )
  assert.equal(offlineRes.status, 503)
  assert.equal(offlineRes.body.error, 'desktop_offline')

  handleDesktopPoll('user-1', 'dev-1', 'DESKTOP-PC', t0)
  const onlineRes = enqueueMobileCommand(
    'user-1',
    { action: 'submit', id: 'c1', sessionId: 's1', text: 'افتح كرسر' },
    t0 + 1000,
    new SlidingWindowLimiter(20, 60_000),
  )
  assert.equal(onlineRes.status, 200)

  const polled = handleDesktopPoll('user-1', 'dev-1', 'DESKTOP-PC', t0 + 1500)
  assert.equal(polled.actions.length, 1)
  assert.equal(polled.actions[0]?.action, 'submit')

  // After TTL expires, desktop is offline again
  const expired = getMobileStatusAndEvents('user-1', 0, t0 + 1500 + RELAY_ONLINE_TTL_MS + 1)
  assert.equal(expired.desktopOnline, false)
})

test('relay isolates users and delivers events incrementally by seq', () => {
  resetRelayForTest()
  const t0 = 200_000
  handleDesktopPoll('user-a', 'dev-a', 'PC-A', t0)
  handleDesktopEvent('user-a', 'dev-a', { type: 'arming', id: 'c1', remainingMs: 3000 }, t0)
  handleDesktopEvent('user-a', 'dev-a', { type: 'result', id: 'c1', ok: true, summary: 'Done' }, t0)

  const otherUser = getMobileStatusAndEvents('user-b', 0, t0)
  assert.equal(otherUser.desktopOnline, false)
  assert.equal(otherUser.events.length, 0)

  const first = getMobileStatusAndEvents('user-a', 0, t0)
  assert.equal(first.desktopOnline, true)
  assert.equal(first.deviceName, 'PC-A')
  assert.equal(first.events.length, 2)

  const second = getMobileStatusAndEvents('user-a', first.nextSeq, t0)
  assert.equal(second.events.length, 0)
})
