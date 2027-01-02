import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resetSignIn } from '../src/lib/staffInvite.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** B-017: a person who is locked out had no way back except inventing a temporary password. */
describe('B-017: Reset sign-in gives the Owner a one-time link for an existing person', () => {
  it('words the result like the new-hire box, with the link to hand over', () => {
    const r = resetSignIn({ email: 'ana@example.test', setPasswordLink: 'https://x.test/link' })
    assert.equal(r.mode, 'link')
    assert.match(r.headline, /reset/i)
    assert.match(r.detail, /ana@example\.test/)
    assert.match(r.detail, /No text or email is sent/i)
    assert.equal(r.link, 'https://x.test/link')
  })

  it('says plainly when no link could be made and what to do instead', () => {
    const r = resetSignIn({ email: 'ana@example.test', setPasswordLink: null })
    assert.equal(r.mode, 'none')
    assert.equal(r.link, '')
    assert.match(r.detail, /temporary password/i)
  })

  it('the server makes the link only after the same caller and branch checks as any other edit', () => {
    const src = read('server/provisionStaff.mjs')
    const fn = src.slice(src.indexOf('export async function updateStaffAccount'))
    const guard = fn.indexOf('Cannot edit Super Admin via this endpoint')
    const scopeTl = fn.indexOf('Team Lead may only edit staff')
    const scopeAdmin = fn.indexOf('Staff is outside your branch')
    const link = fn.indexOf("type: 'recovery'")
    assert.ok(guard > 0 && scopeTl > 0 && scopeAdmin > 0, 'the checks are present')
    assert.ok(link > guard && link > scopeTl && link > scopeAdmin, 'the link is made after every check')
    assert.match(fn, /body\.reset_link/)
    assert.match(fn, /set_password_link/)
  })

  it('the update route passes the site address so the link lands on the staff sign-in', () => {
    const api = read('api/staff.js')
    const update = api.slice(api.indexOf("'update-staff'"))
    assert.match(update.slice(0, 500), /siteOrigin/)
    const src = read('server/provisionStaff.mjs')
    assert.match(src.slice(src.indexOf('export async function handleUpdateStaffRequest')), /siteOrigin/)
  })

  it('the client helper asks for the link and the audit trail records a reset, not a password', () => {
    const api = read('src/lib/adminApi.js')
    assert.match(api, /export async function resetStaffSignIn/)
    assert.match(api, /reset_link/)
    assert.match(api, /sign_in_reset/)
  })

  it('the edit screen has a Reset sign-in button that shows the link in the hand-over box', () => {
    const page = read('src/pages/PeopleManagePage.jsx')
    assert.match(page, /Reset sign-in/)
    assert.match(page, /resetStaffSignIn\(/)
    assert.match(page, /resetSignIn\(/)
  })
})
