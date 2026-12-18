import assert from 'node:assert/strict'
import test from 'node:test'
import { redactString, redactValue } from './redact'

test('redacts query secrets, Authorization headers, and cookies', () => {
  const secrets = [
    'tk_live_super_secret_ticket_12345',
    'tok_abc987654321',
    'oauth_code_xyz999',
    'csrf_state_secret_888',
    'Bearer_Secret_JWT_Value',
    'session_cookie_secret_42',
    '__Host-clerk_secret_cookie',
  ]

  const samples = [
    `GET /auth/desktop-exchange?ticket=${secrets[0]}&next=%2Fdashboard`,
    `agentcation://auth-callback?token=${secrets[1]}&code=${secrets[2]}&state=${secrets[3]}`,
    `Authorization: Bearer ${secrets[4]}`,
    `Cookie: __session=${secrets[5]}; other=1`,
    `Set-Cookie: __session=${secrets[6]}; Path=/; HttpOnly`,
  ]

  for (const s of samples) {
    const out = redactString(s)
    for (const secret of secrets) {
      assert.equal(out.includes(secret), false, `secret leaked in: ${out}`)
    }
    assert.ok(out.includes('[redacted]'), `expected [redacted] in: ${out}`)
  }

  const err = redactValue(new Error(`failed at ?ticket=${secrets[0]}`)) as Error
  assert.equal(err.message.includes(secrets[0]!), false)
  const obj = redactValue({ msg: `state=${secrets[3]}` }) as { msg: string }
  assert.equal(obj.msg.includes(secrets[3]!), false)
})
