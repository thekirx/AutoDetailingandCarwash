import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matchComplaintCustomer } from '../src/lib/complaintCustomer.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** D-138: a complaint is only filed on a customer when the match is certain. */
describe('D-138: a complaint is never promoted onto a guessed customer', () => {
  const maria1 = { id: 'c1', full_name: 'Maria Santos' }
  const maria2 = { id: 'c2', full_name: 'Maria Cruz' }

  it('files on the one customer whose full name matches exactly (any case, extra spaces)', () => {
    const r = matchComplaintCustomer([maria1, maria2], '  maria  santos ')
    assert.equal(r.status, 'one')
    assert.equal(r.customer.id, 'c1')
  })

  it('two customers named alike means ask, not pick the first', () => {
    const r = matchComplaintCustomer([maria1, maria2], 'Maria')
    assert.equal(r.status, 'many')
    assert.equal(r.customer, null)
    assert.equal(r.names.length, 2)
  })

  it('two exact matches is still ambiguous', () => {
    const r = matchComplaintCustomer([maria1, { id: 'c3', full_name: 'Maria Santos' }], 'Maria Santos')
    assert.equal(r.status, 'many')
  })

  it('a single partial hit is not enough to file on a person', () => {
    const r = matchComplaintCustomer([maria1], 'Maria')
    assert.equal(r.status, 'many')
  })

  it('no hit and no name both mean there is no customer to file on', () => {
    assert.equal(matchComplaintCustomer([], 'Maria').status, 'none')
    assert.equal(matchComplaintCustomer([maria1], '').status, 'none')
  })

  it('the Inquiries page uses the rule, saves nothing when unsure, and names whose file it went to', () => {
    const page = read('src/pages/InquiriesPage.jsx')
    assert.match(page, /matchComplaintCustomer\(/)
    assert.doesNotMatch(page, /hits\?\.\[0\]\?\.id/, 'the first ilike hit is still used')
    assert.match(page, /file\b/i)
  })
})

/** D-139: Safari blocks window.open after an await, and the toast lied that Google was open. */
describe('D-139: the Google review link is a tap, not a popup after a wait', () => {
  const page = read('src/pages/CustomerAccountPage.jsx')

  it('no longer opens a window from the submit handler', () => {
    assert.doesNotMatch(page, /window\.open\(/)
  })

  it('offers a link the customer taps, shown once the rating is saved', () => {
    assert.match(page, /googleLink/)
    assert.match(page, /<a\s[^>]*href=\{googleLink\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"/s)
    assert.doesNotMatch(page, /Google reviews is open/)
  })
})
