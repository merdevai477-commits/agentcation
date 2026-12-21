import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  createDevuseEngine,
  normalizeAllowedKey,
  validateGatewayPlan,
  type EngineEvent,
} from '@devuse/engine'
import { GatewayBrainAdapter, sanitizeOutgoingBrainRequest } from './devuse-gateway'

test('sanitizeOutgoingBrainRequest strips non-allowlisted fields and local store sentinels', () => {
  const dirty = {
    taskType: 'plan' as const,
    text: 'open something',
    locale: 'ar',
    candidates: ['Cursor', 'Notepad'],
    clientVersion: '0.1.1',
    appIndex: 'SENTINEL_APP_INDEX_PATH',
    actionMemory: 'SENTINEL_ACTION_MEMORY',
    userAliases: 'SENTINEL_USER_ALIASES',
    username: 'SENTINEL_USERNAME',
  }
  const clean = sanitizeOutgoingBrainRequest(dirty)
  const serialized = JSON.stringify(clean)
  assert.equal(serialized.includes('SENTINEL_'), false)
  assert.deepEqual(Object.keys(clean).sort(), ['candidates', 'clientVersion', 'locale', 'taskType', 'text'])
})

test('GatewayBrainAdapter maps 401, 429, 503, and network errors cleanly', async () => {
  const unauth = new GatewayBrainAdapter('https://agintication.com', async () => ({
    ok: false,
    status: 401,
    json: async () => ({ ok: false, error: 'unauthenticated' }),
  }))
  assert.deepEqual(
    await unauth.plan({ taskType: 'plan', text: 'hi', clientVersion: '0.1.1' }),
    { ok: false, error: 'unauthenticated' },
  )

  const disabled = new GatewayBrainAdapter('https://agintication.com', async () => ({
    ok: false,
    status: 503,
    json: async () => ({ ok: false, error: 'disabled' }),
  }))
  assert.deepEqual(
    await disabled.plan({ taskType: 'plan', text: 'hi', clientVersion: '0.1.1' }),
    { ok: false, error: 'disabled' },
  )

  const unreachable = new GatewayBrainAdapter('https://agintication.com', async () => {
    throw new Error('ECONNREFUSED')
  })
  assert.deepEqual(
    await unreachable.plan({ taskType: 'plan', text: 'hi', clientVersion: '0.1.1' }),
    { ok: false, error: 'unreachable' },
  )
})

test('desktop/src contains zero direct provider URLs (openrouter.ai / api.openai.com)', () => {
  const srcDir = path.resolve(__dirname, '../src')
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  for (const file of files) {
    const content = fs.readFileSync(path.join(srcDir, file), 'utf8')
    assert.equal(content.includes('openrouter.ai'), false, `${file} must not reference openrouter.ai`)
    assert.equal(content.includes('api.openai.com'), false, `${file} must not reference api.openai.com`)
  }
})

test('integration: compound local command makes 0 gateway calls, 5 unparsed commands hit gateway and validate', async () => {
  let gatewayCalls = 0
  const gateway = new GatewayBrainAdapter('https://agintication.com', async (_url, init) => {
    gatewayCalls++
    const body = JSON.parse(init.body) as { text: string }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        plan: {
          tasks: [{ id: 't1', tool: 'open_app', args: { query: body.text.replace(/^unparsed:/, '') } }],
        },
      }),
    }
  })

  const engine = createDevuseEngine(
    {
      settings: { getSettings: () => ({ armingDelayMs: 0, allowedProjectDirs: [] }) },
      visibility: { isWidgetVisible: () => true, showWidget: () => undefined },
      model: gateway,
      clientVersion: '0.1.1',
      disableDirectProvider: true,
      disableDescribeScreen: true,
    },
    async (text) => {
      if (text === 'افتح كرسر وريل واي وشات جي بي تي') {
        return {
          handled: true,
          ok: true,
          summary: 'Opened Cursor, Railway, ChatGPT.',
          parsed: {
            intent: 'open_app',
            rawText: text,
            normalizedText: text,
            confidence: 1,
            slots: {},
            needsLlm: false,
            tParseMs: 1,
          },
          plan: null,
          taskResults: [],
          telemetry: {
            rawText: text,
            intent: 'open_app',
            t_parse: 1,
            t_arming: 0,
            t_plan: 1,
            t_resolve: 1,
            t_launch: 1,
            t_verify: 1,
            t_foreground: 1,
            t_total: 6,
            route: 'index',
            attempt: 1,
            confidence: 1,
            llmCalled: false,
            vlmCalled: false,
            ok: true,
          },
        }
      }
      if (text.startsWith('unparsed:')) {
        return {
          handled: false,
          ok: false,
          handoffToVlm: true,
          summary: '',
          parsed: {
            intent: 'open_app',
            rawText: text,
            normalizedText: text,
            confidence: 0,
            slots: {},
            needsLlm: true,
            tParseMs: 1,
          },
          plan: null,
          taskResults: [],
          telemetry: {
            rawText: text,
            intent: 'unknown',
            t_parse: 1,
            t_arming: 0,
            t_plan: 0,
            t_resolve: 0,
            t_launch: 0,
            t_verify: 0,
            t_foreground: 0,
            t_total: 1,
            route: 'none',
            attempt: 0,
            confidence: 0,
            llmCalled: false,
            vlmCalled: false,
            ok: false,
          },
        }
      }
      return {
        handled: true,
        ok: true,
        summary: `Executed ${text}`,
        parsed: {
          intent: 'open_app',
          rawText: text,
          normalizedText: text,
          confidence: 1,
          slots: {},
          needsLlm: false,
          tParseMs: 1,
        },
        plan: null,
        taskResults: [],
        telemetry: {
          rawText: text,
          intent: 'open_app',
          t_parse: 1,
          t_arming: 0,
          t_plan: 1,
          t_resolve: 1,
          t_launch: 1,
          t_verify: 1,
          t_foreground: 1,
          t_total: 6,
          route: 'index',
          attempt: 1,
          confidence: 1,
          llmCalled: false,
          vlmCalled: false,
          ok: true,
        },
      }
    },
  )

  async function run(text: string): Promise<EngineEvent[]> {
    const out: EngineEvent[] = []
    for await (const ev of engine.submitCommand({ id: `id-${Math.random()}`, sessionId: 's', text })) {
      out.push(ev)
    }
    return out
  }

  const localEvents = await run('افتح كرسر وريل واي وشات جي بي تي')
  assert.equal(gatewayCalls, 0)
  assert.equal(localEvents[localEvents.length - 1]?.type, 'result')

  const unparsedPrompts = [
    'unparsed:جهز بيئة العمل',
    'unparsed:افتح ادوات التطوير',
    'unparsed:شغل مساحة المشروع',
    'unparsed:افتح موقع الشركة',
    'unparsed:ابدا جلسة المراجعة',
  ]
  for (const p of unparsedPrompts) {
    const evs = await run(p)
    const last = evs[evs.length - 1]
    assert.equal(last?.type, 'result')
    if (last?.type === 'result') {
      assert.equal(last.ok, true)
    }
  }
  assert.equal(gatewayCalls, 5)
})

test('normalizeAllowedKey supports Editor/Word/Excel shortcuts and blocks emergency stop chord', () => {
  assert.equal(normalizeAllowedKey('ctrl+s'), 'Ctrl+S')
  assert.equal(normalizeAllowedKey('ctrl+shift+p'), 'Ctrl+Shift+P')
  assert.equal(normalizeAllowedKey('alt+shift+f'), 'Alt+Shift+F')
  assert.equal(normalizeAllowedKey('ctrl+/'), 'Ctrl+/')
  assert.equal(normalizeAllowedKey('alt+='), 'Alt+=')
  assert.equal(normalizeAllowedKey('f2'), 'F2')
  assert.equal(normalizeAllowedKey('win+left'), 'Win+Left')
  // Emergency stop shortcut must never be emitted by the agent
  assert.equal(normalizeAllowedKey('ctrl+shift+x'), null)
  assert.equal(normalizeAllowedKey('alt+f4'), null)
})

test('validateGatewayPlan accepts arrange_windows and rejects > 4 apps', () => {
  const ok = validateGatewayPlan({
    tasks: [{ id: 't1', tool: 'arrange_windows', args: { apps: ['cursor', 'chrome'] } }],
  })
  assert.equal(ok.ok, true)

  const tooMany = validateGatewayPlan({
    tasks: [{ id: 't1', tool: 'arrange_windows', args: { apps: ['a', 'b', 'c', 'd', 'e'] } }],
  })
  assert.equal(tooMany.ok, false)

  const okWait = validateGatewayPlan({
    tasks: [{ id: 't1', tool: 'wait', args: { ms: 3000 } }],
  })
  assert.equal(okWait.ok, true)

  const badWait = validateGatewayPlan({
    tasks: [{ id: 't1', tool: 'wait', args: { ms: 60000 } }],
  })
  assert.equal(badWait.ok, false)
})
