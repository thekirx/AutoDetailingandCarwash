// D-011: when the public queue cannot load, visitors saw the raw word "TypeError" (or a database message).
// Public screens show one plain sentence instead, whatever the error was.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { publicQueueErrorText, PUBLIC_QUEUE_ERROR_TEXT } from '../src/lib/liveQueuePath.js'

test('any load error becomes the same plain sentence', () => {
  for (const err of [{ message: 'TypeError: Failed to fetch' }, { message: 'permission denied for function get_public_queue_floor' }, new TypeError('x'), {}, 'boom']) {
    assert.equal(publicQueueErrorText(err), PUBLIC_QUEUE_ERROR_TEXT)
  }
  assert.doesNotMatch(PUBLIC_QUEUE_ERROR_TEXT, /error|TypeError|fetch|function/i)
})

test('no error, no message', () => {
  assert.equal(publicQueueErrorText(null), '')
  assert.equal(publicQueueErrorText(undefined), '')
})

test('the public queue screens never put a raw error message on screen', () => {
  for (const f of ['src/pages/PublicQueuePage.jsx', 'src/pages/PublicQueueTvPage.jsx', 'src/lib/usePublicQueueCounts.js']) {
    const src = fs.readFileSync(f, 'utf8')
    assert.doesNotMatch(src, /setError\([^)]*\.message/s, `${f} sets a raw error message`)
    assert.match(src, /publicQueueErrorText\(/, `${f} uses publicQueueErrorText`)
  }
})
