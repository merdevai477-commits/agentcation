import test from 'node:test'
import assert from 'node:assert/strict'
import { handleDevuseVoice, normalizeAudioMime, verifyDevuseVoiceStatus } from './devuse-voice'

test('normalizeAudioMime accepts valid audio types and strips codec params', () => {
  assert.equal(normalizeAudioMime('audio/webm;codecs=opus'), 'audio/webm')
  assert.equal(normalizeAudioMime('audio/x-m4a'), 'audio/mp4')
  assert.equal(normalizeAudioMime('image/png'), null)
  assert.equal(normalizeAudioMime('text/plain'), null)
})

test('handleDevuseVoice rejects unauthenticated requests and missing GEMINI_API_KEY', async () => {
  const unauth = await handleDevuseVoice({
    userId: null,
    rawBody: { audioBase64: 'AAAA', mimeType: 'audio/webm' },
    env: { GEMINI_API_KEY: 'test-key' },
  })
  assert.equal(unauth.status, 401)

  const unconfigured = await handleDevuseVoice({
    userId: 'user-voice-1',
    rawBody: { audioBase64: 'AAAA', mimeType: 'audio/webm' },
    env: { DEVUSE_ENABLED: 'true' },
  })
  assert.equal(unconfigured.status, 503)
  assert.deepEqual(unconfigured.body, { ok: false, error: 'voice_unconfigured' })
})

test('handleDevuseVoice rejects invalid MIME types and non-base64 payloads', async () => {
  const badMime = await handleDevuseVoice({
    userId: 'user-voice-2',
    rawBody: { audioBase64: 'AAAA', mimeType: 'application/pdf' },
    env: { GEMINI_API_KEY: 'test-key' },
  })
  assert.equal(badMime.status, 400)

  const badB64 = await handleDevuseVoice({
    userId: 'user-voice-2',
    rawBody: { audioBase64: '<script>alert(1)</script>', mimeType: 'audio/webm' },
    env: { GEMINI_API_KEY: 'test-key' },
  })
  assert.equal(badB64.status, 400)
})

test('handleDevuseVoice calls Gemini with x-goog-api-key header and never logs audio or transcript', async () => {
  const logs: Array<Record<string, unknown>> = []
  let capturedUrl = ''
  let capturedApiKeyHeader = ''
  const sentinelTranscript = 'SECRET_VOICE_CMD_9911 افتح كرسر'

  const res = await handleDevuseVoice({
    userId: 'user-voice-3',
    rawBody: {
      audioBase64: Buffer.from('FAKE_AUDIO_BYTES_SENTINEL').toString('base64'),
      mimeType: 'audio/webm;codecs=opus',
      locale: 'ar-EG',
    },
    env: {
      GEMINI_API_KEY: 'fake-google-ai-studio-key',
      DEVUSE_VOICE_MODEL: 'gemini-2.5-flash',
    },
    logger: {
      info: (m) => logs.push(m),
      warn: (m) => logs.push(m),
    },
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url)
      const headers = init?.headers as Record<string, string> | undefined
      capturedApiKeyHeader = headers?.['x-goog-api-key'] ?? ''
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: `"${sentinelTranscript}"` }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch,
  })

  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  if (res.body.ok) {
    assert.equal(res.body.text, sentinelTranscript)
    assert.equal(res.body.model, 'gemini-2.5-flash')
  }
  assert.ok(capturedUrl.includes('gemini-2.5-flash:generateContent'))
  assert.ok(!capturedUrl.includes('fake-google-ai-studio-key'), 'API key must never be in URL')
  assert.equal(capturedApiKeyHeader, 'fake-google-ai-studio-key')

  const serializedLogs = JSON.stringify(logs)
  assert.ok(!serializedLogs.includes(sentinelTranscript), 'Transcript must never be logged')
  assert.ok(!serializedLogs.includes('FAKE_AUDIO_BYTES_SENTINEL'), 'Audio must never be logged')
})

test('verifyDevuseVoiceStatus checks GEMINI_API_KEY live validity with x-goog-api-key header', async () => {
  const okRes = await verifyDevuseVoiceStatus({
    userId: 'user-voice-check',
    env: { GEMINI_API_KEY: 'valid-key', DEVUSE_VOICE_MODEL: 'gemini-2.5-flash' },
    fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined
      assert.equal(headers?.['x-goog-api-key'], 'valid-key')
      return new Response(JSON.stringify({ name: 'models/gemini-2.5-flash' }), { status: 200 })
    }) as typeof fetch,
  })
  assert.equal(okRes.status, 200)
  assert.equal(okRes.body.ok, true)
  assert.equal(okRes.body.keyValid, true)
})
