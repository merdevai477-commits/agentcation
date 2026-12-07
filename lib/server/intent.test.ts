import assert from 'node:assert/strict'
import test from 'node:test'
import { answerKey, detectIntent } from './intent'

test('price questions in different wording share one key', () => {
  const a = answerKey('قد اي السعر')
  const b = answerKey('بكام')
  const c = answerKey('how much is it')
  assert.ok(a && b && c)
  assert.equal(a.key, 'price')
  assert.equal(b.key, a.key)
  assert.equal(c.key, a.key)
  assert.equal(detectIntent('السعر كام')?.intent, 'price')
})

test('hours and delivery stay separate intents', () => {
  assert.equal(answerKey('بتفتحوا امتى')?.key, 'hours')
  assert.equal(answerKey('بتوصلوا القاهرة')?.key, 'delivery')
})

test('two wordings of an unknown question fingerprint the same', () => {
  const a = answerKey('عندكم عباية لون كحلي')
  const b = answerKey('كحلي لون عباية عندكم')
  assert.ok(a && b)
  assert.equal(a.intent, 'custom')
  assert.equal(a.key, b.key)
})
