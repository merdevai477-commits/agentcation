import assert from 'node:assert/strict'
import test from 'node:test'
import { pickApproved } from './answer-bank'
import { chatCompletion } from './openrouter-chat'

test('only an approved answer is allowed through', () => {
  const row = { id: '1', key: 'price', answer: '150 جنيه', status: 'pending' }
  assert.equal(pickApproved(row), null)
  assert.equal(pickApproved({ ...row, status: 'rejected' }), null)
  assert.deepEqual(pickApproved({ ...row, status: 'approved' }), {
    id: '1',
    key: 'price',
    answer: '150 جنيه',
  })
})

test('a stalled model call fails fast instead of hanging the reply', async () => {
  const previous = globalThis.fetch
  process.env.OPENROUTER_API_KEY = 'test-key'
  globalThis.fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      const signal = init?.signal
      if (!signal) return
      if (signal.aborted) {
        reject(new Error('aborted'))
        return
      }
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    })
  const started = Date.now()
  await assert.rejects(
    () =>
      chatCompletion({
        timeoutMs: 40,
        messages: [{ role: 'user', content: 'بكام' }],
      }),
    /timed out/,
  )
  assert.ok(Date.now() - started < 1000)
  globalThis.fetch = previous
})
