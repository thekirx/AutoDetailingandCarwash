/**
 * D-007: Supabase Auth open sign-up must stay off. The app creates every account on the server
 * (admin createUser in server/customerSignup.mjs), so the public sign-up door has no legitimate user.
 * signupVerdict reads the project's auth config and the answer to one anonymous sign-up attempt.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { signupVerdict } from '../scripts/qa/authSignupProbe.mjs'

describe('signupVerdict', () => {
  it('closed: sign-up disabled in the config and the anonymous attempt refused', () => {
    const v = signupVerdict({ disable_signup: true }, { status: 422, body: { error_code: 'signup_disabled', msg: 'Signups not allowed for this instance' } })
    assert.equal(v.closed, true)
  })
  it('open: the config still allows sign-up', () => {
    const v = signupVerdict({ disable_signup: false }, null)
    assert.equal(v.closed, false)
    assert.match(v.reason, /config/i)
  })
  it('open: the config says closed but the attempt was accepted (created a user)', () => {
    const v = signupVerdict({ disable_signup: true }, { status: 200, body: { id: 'u1' } })
    assert.equal(v.closed, false)
    assert.match(v.reason, /accepted/i)
  })
  it('unknown config is never read as closed', () => {
    assert.equal(signupVerdict(null, null).closed, false)
    assert.equal(signupVerdict({}, null).closed, false)
  })
})
