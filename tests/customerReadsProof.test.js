import test from 'node:test'
import assert from 'node:assert/strict'
import { CUSTOMER_READS_EXPECT, customerReadsVerdict } from '../scripts/qa/customerReadsProof.mjs'

const totals = { customers: 1961, booking_contacts: 7414 }
const shared = (role) => [role, 1961, 7414]
const blind = (role) => [role, 0, 0]
const good = () => ({
  totals,
  seen: [shared('owner'), shared('team_lead'), shared('admin'), shared('marketing'), shared('sales'), shared('operations_lead'),
    blind('crew'), blind('detailer'), blind('investor'), blind('video_editor'), ['customer', 0, 0]],
})

test('D-125 decision: the intake and follow-up roles read the shared list, the rest read none', () => {
  assert.equal(CUSTOMER_READS_EXPECT.team_lead, 'all')
  assert.equal(CUSTOMER_READS_EXPECT.admin, 'all')
  assert.equal(CUSTOMER_READS_EXPECT.crew, 'none')
  assert.equal(CUSTOMER_READS_EXPECT.investor, 'none')
  assert.equal(CUSTOMER_READS_EXPECT.customer, 'own')
})

test('the measured 31 Dec picture passes', () => {
  const v = customerReadsVerdict(good())
  assert.equal(v.ok, true, JSON.stringify(v.failed))
})

test('crew suddenly reading phones fails', () => {
  const out = good()
  out.seen = out.seen.map((r) => (r[0] === 'crew' ? ['crew', 12, 0] : r))
  const v = customerReadsVerdict(out)
  assert.equal(v.ok, false)
  assert.deepEqual(v.failed.map((c) => c.key), ['crew.customers'])
})

test('a Team Lead limited to one branch fails: the decision is a shared list', () => {
  const out = good()
  out.seen = out.seen.map((r) => (r[0] === 'team_lead' ? ['team_lead', 400, 1500] : r))
  assert.deepEqual(customerReadsVerdict(out).failed.map((c) => c.key), ['team_lead.customers', 'team_lead.booking_contacts'])
})

test('a customer reading other customers fails', () => {
  const out = good()
  out.seen = out.seen.map((r) => (r[0] === 'customer' ? ['customer', 5, 0] : r))
  assert.deepEqual(customerReadsVerdict(out).failed.map((c) => c.key), ['customer.customers'])
})

test('a role with no account to act as fails instead of passing quietly', () => {
  const out = good()
  out.seen = out.seen.filter((r) => r[0] !== 'marketing')
  assert.deepEqual(customerReadsVerdict(out).failed.map((c) => c.key), ['marketing.measured'])
})
