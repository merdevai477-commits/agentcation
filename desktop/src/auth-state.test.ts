import assert from 'node:assert/strict'
import test from 'node:test'
import { AuthStateStore } from './auth-state'

test('matching state is accepted once, then cleared', () => {
  const s = new AuthStateStore()
  const v = s.create()
  assert.deepEqual(s.consume(v), { ok: true })
  assert.deepEqual(s.consume(v), { ok: false, reason: 'none' })
})

test('mismatched and different-length states are rejected without throwing', () => {
  const s = new AuthStateStore()
  const v = s.create()
  assert.deepEqual(s.consume('x'), { ok: false, reason: 'mismatch' })
  assert.deepEqual(s.consume(v), { ok: false, reason: 'none' })

  const v2 = s.create()
  assert.deepEqual(s.consume(v2 + '_extra_bytes'), { ok: false, reason: 'mismatch' })
})

test('expired state is rejected using fake timers', (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  const s = new AuthStateStore(120_000)
  const v = s.create()
  t.mock.timers.tick(120_001)
  assert.deepEqual(s.consume(v), { ok: false, reason: 'expired' })
})

test('state at the boundary is still valid', (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  const s = new AuthStateStore(120_000)
  const v = s.create()
  t.mock.timers.tick(120_000)
  assert.deepEqual(s.consume(v), { ok: true })
})

test('no state / malformed input', () => {
  const s = new AuthStateStore()
  assert.deepEqual(s.consume('x'), { ok: false, reason: 'none' })
  s.create()
  assert.deepEqual(s.consume(undefined), { ok: false, reason: 'malformed' })
  s.create()
  assert.deepEqual(s.consume(''), { ok: false, reason: 'malformed' })
})

test('a new create() invalidates the previous state', () => {
  const s = new AuthStateStore()
  const first = s.create()
  s.create()
  assert.deepEqual(s.consume(first), { ok: false, reason: 'mismatch' })
})
