import assert from 'node:assert/strict'
import test from 'node:test'
import { isWellFormedState, validateSafeRelativePath } from './desktop-constants'

test('accepts safe relative paths', () => {
  for (const p of ['/dashboard', '/dashboard/integrations?github=connected', '/a/b#frag', '/']) {
    assert.equal(validateSafeRelativePath(p, '/x'), p)
  }
})

test('rejects open-redirect and injection attempts', () => {
  const bad = [
    '//evil.com',
    'https://evil.com',
    '/\\evil.com',
    '/%2F%2Fevil.com',
    '/%2f/evil.com',
    '/..//evil.com',
    '/\t/evil.com',
    '/%5Cevil.com',
    '/\uff0fevil.com',
    '/\u2215evil.com',
    'javascript:alert(1)',
    '/javascript:alert(1)',
    '/dashboard\r\nSet-Cookie:x=1',
    '/da\u0000shboard',
    'dashboard',
    '',
    '/%E0%A4%A',
    '/' + 'a'.repeat(3000),
  ]
  for (const p of bad) assert.equal(validateSafeRelativePath(p, '/x'), '/x', JSON.stringify(p))
  assert.equal(validateSafeRelativePath(null, '/x'), '/x')
  assert.equal(validateSafeRelativePath(undefined), '/dashboard')
})

test('state shape', () => {
  assert.equal(isWellFormedState('abcdefghijklmnop_-ABCDEF0123'), true)
  assert.equal(isWellFormedState('short'), false)
  assert.equal(isWellFormedState('has space has space has space'), false)
  assert.equal(isWellFormedState(null), false)
})
