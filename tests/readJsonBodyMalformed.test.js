// D-006: a body that is not JSON is the caller's mistake, so the API must answer 400, not 500.
// Every handler already answers `err.status || 500`; readJsonBody must set that status.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readJsonBody } from '../server/httpUtil.mjs'

function fakeReq(text) {
  const req = new EventEmitter()
  req.headers = { 'content-type': 'application/json' }
  setImmediate(() => { req.emit('data', Buffer.from(text)); req.emit('end') })
  return req
}

test('a malformed body is refused with status 400 and a plain message', async () => {
  await assert.rejects(readJsonBody(fakeReq('{"action": "add-vehicle",')), (err) => {
    assert.equal(err.status, 400)
    assert.match(err.message, /not valid JSON/i)
    return true
  })
})

test('a valid body and an empty body still parse', async () => {
  assert.deepEqual(await readJsonBody(fakeReq('{"a":1}')), { a: 1 })
  assert.deepEqual(await readJsonBody(fakeReq('')), {})
})
