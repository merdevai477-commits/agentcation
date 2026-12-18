import assert from 'node:assert/strict'
import test from 'node:test'
import { extractDeepLinkFromArgv, parseDeepLink } from './deep-link'
import {
  assertOpenExternalPayload,
  createOriginPolicy,
  isAllowedNavigation,
  isHttpUrl,
  isTrustedAppOrigin,
  resolveServerUrl,
} from './config'

test('parses auth-callback', () => {
  const r = parseDeepLink('agentcation://auth-callback?ticket=T&state=S&next=%2Fdashboard%2Fmessages')
  assert.deepEqual(r, { kind: 'auth-callback', ticket: 'T', state: 'S', next: '/dashboard/messages' })
})

test('auth-callback needs ticket and state', () => {
  assert.equal(parseDeepLink('agentcation://auth-callback?ticket=T'), null)
  assert.equal(parseDeepLink('agentcation://auth-callback?state=S'), null)
})

test('open-redirect attempts fall back to /dashboard', () => {
  for (const evil of ['//evil.com', 'https://evil.com', '/\\evil.com', '/%2f/evil.com', '/..//evil.com', 'javascript:alert(1)']) {
    const r = parseDeepLink(`agentcation://auth-callback?ticket=T&state=S&next=${encodeURIComponent(evil)}`)
    assert.equal(r && r.kind === 'auth-callback' && r.next, '/dashboard', evil)
    const o = parseDeepLink(`agentcation://open?path=${encodeURIComponent(evil)}`)
    assert.deepEqual(o, { kind: 'open', path: '/dashboard' }, evil)
  }
})

test('open with a safe path', () => {
  assert.deepEqual(parseDeepLink('agentcation://open?path=%2Fdashboard%2Fintegrations'), {
    kind: 'open',
    path: '/dashboard/integrations',
  })
})

test('rejects other schemes, unknown actions, garbage', () => {
  assert.equal(parseDeepLink('https://agintication.com/'), null)
  assert.equal(parseDeepLink('agentcation://evil?x=1'), null)
  assert.equal(parseDeepLink('not a url'), null)
})

test('extractDeepLinkFromArgv handles realistic Windows argv arrays', () => {
  assert.equal(
    extractDeepLinkFromArgv(['"C:\\Program Files\\Agentication\\Agentication.exe"', '"agentcation://open?path=%2Fdashboard"']),
    'agentcation://open?path=%2Fdashboard',
  )
  assert.equal(
    extractDeepLinkFromArgv([
      'C:\\app\\electron.exe',
      'C:\\app\\desktop\\dist\\main.js',
      '--allow-file-access-from-files',
      '--enable-features=SharedArrayBuffer',
      'agentcation://auth-callback?ticket=T&state=S',
    ]),
    'agentcation://auth-callback?ticket=T&state=S',
  )
  assert.equal(extractDeepLinkFromArgv(['app.exe', '--flag', 'https://agintication.com']), null)
  // Multiple links: skips invalid first link and returns the first valid one
  assert.equal(
    extractDeepLinkFromArgv([
      'app.exe',
      'agentcation://unknown-action?x=1',
      'agentcation://open?path=%2Fdashboard',
      'agentcation://open?path=%2Fother',
    ]),
    'agentcation://open?path=%2Fdashboard',
  )
})

test('origin and navigation allow-list (exact origin comparison)', () => {
  const prodPolicy = createOriginPolicy('https://agintication.com', ['clerk.agintication.com', 'accounts.agintication.com'])
  const devPolicy = createOriginPolicy('http://localhost:3000', ['clerk.agintication.com', 'accounts.agintication.com'])

  const cases: Array<[string, boolean, boolean]> = [
    // [url, expectedTrustedApp(prod), expectedAllowedNav(prod)]
    ['https://agintication.com/dashboard', true, true],
    ['HTTPS://AGINTICATION.COM/dashboard', true, true],
    ['https://www.agintication.com/pricing', false, false],
    ['http://agintication.com/dashboard', false, false],
    ['https://agintication.com:8443/dashboard', false, false],
    ['https://agintication.com.evil.com/', false, false],
    ['https://evilagintication.com/', false, false],
    ['https://agintication.com@evil.com/dashboard', false, false],
    ['https://accounts.agintication.com/sign-in', false, true],
    ['https://clerk.agintication.com/v1/client', false, true],
    ['https://clerk.evil.com/v1/client', false, false],
    ['http://localhost:3000/dashboard', false, false],
    ['file:///c:/windows/win.ini', false, false],
    ['javascript:alert(1)', false, false],
    ['data:text/html,<h1>x</h1>', false, false],
    ['agentcation://open?path=/dashboard', false, false],
  ]

  for (const [url, trusted, nav] of cases) {
    assert.equal(isTrustedAppOrigin(url, prodPolicy), trusted, `prod trusted: ${url}`)
    assert.equal(isAllowedNavigation(url, prodPolicy), nav, `prod nav: ${url}`)
  }

  assert.equal(isTrustedAppOrigin('http://localhost:3000/dashboard', devPolicy), true)
  assert.equal(isTrustedAppOrigin('http://localhost:3001/dashboard', devPolicy), false)
})

test('isHttpUrl rejects non-http schemes and embedded credentials', () => {
  assert.equal(isHttpUrl('https://github.com/scoobar1/agentcation'), true)
  assert.equal(isHttpUrl('http://localhost:3000'), true)
  assert.equal(isHttpUrl('file:///c:/windows/system32/cmd.exe'), false)
  assert.equal(isHttpUrl('javascript:alert(1)'), false)
  assert.equal(isHttpUrl('data:text/plain,hello'), false)
  assert.equal(isHttpUrl('agentcation://open?path=/dashboard'), false)
  assert.equal(isHttpUrl('https://user:pass@agintication.com/'), false)
})

test('desktop:open-external payload validator rejects file:, javascript:, data:', () => {
  assert.equal(assertOpenExternalPayload({ url: 'https://agintication.com/docs' }), 'https://agintication.com/docs')
  for (const bad of [
    'file:///C:/Windows/win.ini',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'agentcation://open?path=/dashboard',
  ]) {
    assert.throws(() => assertOpenExternalPayload({ url: bad }), /Invalid payload/, bad)
  }
  assert.throws(() => assertOpenExternalPayload(null), /Invalid payload/)
  assert.throws(() => assertOpenExternalPayload({}), /Invalid payload/)
})

test('server url resolution', () => {
  assert.equal(resolveServerUrl(true, {}), 'https://agintication.com')
  assert.equal(resolveServerUrl(false, {}), 'http://localhost:3000')
  assert.throws(() => resolveServerUrl(true, { DESKTOP_SERVER_URL: 'http://evil.com' }))
})
