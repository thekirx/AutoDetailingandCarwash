/**
 * After a status tap the toast says what happened to the customer's text. Since D-118 the text is sent after the
 * screen is released, so the reply says "on its way" instead of "sent"; a text that was skipped says nothing.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { smsToastSuffix } from '../src/lib/notifyToast.js'

describe('smsToastSuffix', () => {
  it('says the text is on its way when it was handed to the background', () => {
    assert.equal(smsToastSuffix({ smsDeferred: true }), ' · SMS on its way')
  })
  it('says sent when the reply already carries a sent text (older callers)', () => {
    assert.equal(smsToastSuffix({ sms: { ok: true, status: 'sent' } }), ' · SMS sent')
  })
  it('says nothing when there is no text, a skipped one, or no notify block', () => {
    assert.equal(smsToastSuffix({ sms: { ok: false, status: 'skipped' } }), '')
    assert.equal(smsToastSuffix({}), '')
    assert.equal(smsToastSuffix(null), '')
    assert.equal(smsToastSuffix(undefined), '')
  })
})
