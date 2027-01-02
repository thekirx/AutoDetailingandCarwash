import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { newHireSignIn } from '../src/lib/staffInvite.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** D-155: the invite text was queued and never sent, and the Owner only saw "Employee account created". */
describe('D-155: after Add employee the Owner sees how the hire signs in', () => {
  it('with a temporary password: sign in with the email and that password', () => {
    const r = newHireSignIn({ email: 'new@hire.test', usedTemporaryPassword: true })
    assert.equal(r.mode, 'password')
    assert.match(r.detail, /new@hire\.test/)
    assert.equal(r.link, '')
  })

  it('with a blank password: a one-time link the Owner hands over', () => {
    const r = newHireSignIn({ email: 'new@hire.test', usedTemporaryPassword: false, setPasswordLink: 'https://x.test/set?t=1' })
    assert.equal(r.mode, 'link')
    assert.equal(r.link, 'https://x.test/set?t=1')
  })

  it('no link could be made: say so and point to setting a temporary password', () => {
    const r = newHireSignIn({ email: 'new@hire.test', usedTemporaryPassword: false, setPasswordLink: null })
    assert.equal(r.mode, 'none')
    assert.match(r.detail, /temporary password/i)
  })

  it('the server hands the link back and no longer queues an invite text nothing sends', () => {
    const server = read('server/provisionStaff.mjs')
    assert.doesNotMatch(server, /event_type:\s*'account_invite'/)
    assert.match(server, /set_password_link/)
    assert.doesNotMatch(server, /notified:\s*Boolean\(phone\)/)
  })

  it('the People page shows the answer instead of only "Employee account created"', () => {
    const page = read('src/pages/PeopleManagePage.jsx')
    assert.match(page, /newHireSignIn\(/)
    assert.match(page, /Copy link/)
  })
})
