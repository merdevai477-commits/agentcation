import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMetaEvents } from './meta-events'

test('instagram messaging payload becomes a reply event', () => {
  const events = parseMetaEvents({
    object: 'instagram',
    entry: [
      {
        id: '178414000',
        messaging: [
          {
            sender: { id: 'customer-1' },
            recipient: { id: '178414000' },
            message: { mid: 'm1', text: 'بكام' },
          },
        ],
      },
    ],
  })
  assert.equal(events.length, 1)
  assert.equal(events[0]?.platform, 'instagram')
  assert.equal(events[0]?.accountId, '178414000')
  assert.equal(events[0]?.senderId, 'customer-1')
  assert.equal(events[0]?.text, 'بكام')
})

test('unified login changes payload is not dropped', () => {
  const events = parseMetaEvents({
    object: 'instagram',
    entry: [
      {
        id: '178414000',
        changes: [
          {
            field: 'messages',
            value: {
              sender: { id: 'customer-2' },
              recipient: { id: '178414000' },
              message: { mid: 'm2', text: 'السلام عليكم' },
            },
          },
        ],
      },
    ],
  })
  assert.equal(events.length, 1)
  assert.equal(events[0]?.text, 'السلام عليكم')
  assert.equal(events[0]?.mid, 'm2')
})

test('echoes, deletes, and comments are ignored', () => {
  const events = parseMetaEvents({
    object: 'instagram',
    entry: [
      {
        id: '178414000',
        messaging: [
          { sender: { id: '178414000' }, recipient: { id: 'customer-1' }, message: { mid: 'e', text: 'reply', is_echo: true } },
          { sender: { id: 'customer-1' }, recipient: { id: '178414000' }, message: { mid: 'd', text: 'gone', is_deleted: true } },
        ],
        changes: [{ field: 'comments', value: { sender: { id: 'x' }, message: { text: 'nice' } } }],
      },
    ],
  })
  assert.equal(events.length, 0)
})

test('messenger page object still parses', () => {
  const events = parseMetaEvents({
    object: 'page',
    entry: [
      {
        id: 'page-1',
        messaging: [{ sender: { id: 'psid' }, message: { text: 'hello' } }],
      },
    ],
  })
  assert.equal(events[0]?.platform, 'messenger')
  assert.equal(events[0]?.text, 'hello')
})
