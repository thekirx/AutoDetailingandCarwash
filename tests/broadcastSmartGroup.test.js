import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyCustomerAllow } from '../server/broadcastAudience.mjs'
import { smartGroupAudience } from '../src/lib/crmSmartGroups.js'
import { broadcastConfirmSummary } from '../src/lib/broadcastConfirm.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

const everyone = [
  { id: 'c1', phone: '+63 917 000 0001' },
  { id: 'c2', phone: '0917-000-0002' },
  { id: 'c3', phone: null },
]

/** B-014: send to a smart group. The safety rule that matters: a list that is given and empty means nobody, never everyone. */
describe('B-014: a restricted send can only narrow, never widen', () => {
  it('with no list at all, nobody is removed', () => {
    assert.deepEqual(applyCustomerAllow(everyone, {}).map((c) => c.id), ['c1', 'c2', 'c3'])
    assert.deepEqual(applyCustomerAllow(everyone, { phones: undefined, customer_ids: undefined }).map((c) => c.id), ['c1', 'c2', 'c3'])
  })

  it('a customer id list keeps only those customers', () => {
    assert.deepEqual(applyCustomerAllow(everyone, { customer_ids: ['c2', 'c3'] }).map((c) => c.id), ['c2', 'c3'])
  })

  it('an EMPTY id list reaches nobody, not everybody', () => {
    assert.deepEqual(applyCustomerAllow(everyone, { customer_ids: [] }), [])
  })

  it('an EMPTY phone list reaches nobody either (it used to widen to everyone)', () => {
    assert.deepEqual(applyCustomerAllow(everyone, { phones: [] }), [])
    assert.deepEqual(applyCustomerAllow(everyone, { phones: ['12', 'abc'] }), [], 'numbers too short to match count as empty')
  })

  it('phones match on digits only', () => {
    assert.deepEqual(applyCustomerAllow(everyone, { phones: ['09170000002'] }).map((c) => c.id), ['c2'], 'dashes and spaces do not matter')
    assert.deepEqual(applyCustomerAllow(everyone, { phones: ['0917-000-0002'] }).map((c) => c.id), ['c2'])
  })

  it('a non-array list is ignored as not given, so a typo cannot silently restrict or widen', () => {
    assert.deepEqual(applyCustomerAllow(everyone, { customer_ids: 'c1' }).map((c) => c.id), ['c1', 'c2', 'c3'])
  })

  it('both lists together keep anyone who is on either', () => {
    assert.deepEqual(applyCustomerAllow(everyone, { customer_ids: ['c3'], phones: ['0917-000-0002'] }).map((c) => c.id), ['c2', 'c3'])
  })

  it('the server uses it for the real send and for the count', () => {
    const src = read('server/notificationBroadcastApi.mjs')
    assert.match(src, /applyCustomerAllow\(audience, \{ phones: body\.phones, customer_ids: body\.customer_ids \}\)/)
    assert.doesNotMatch(src, /if \(phoneAllow\.size\)/)
  })
})

describe('B-014: the smart group becomes a broadcast audience', () => {
  it('takes each customer once, ignoring rows with no id', () => {
    const a = smartGroupAudience([{ id: 'a' }, { id: 'b' }, { id: 'a' }, {}, { id: '' }])
    assert.deepEqual(a.ids, ['a', 'b'])
    assert.equal(a.count, 2)
  })

  it('an empty group is an empty audience', () => {
    assert.deepEqual(smartGroupAudience(undefined), { ids: [], count: 0 })
  })

  it('the confirm names the group and its size, and is never "everyone"', () => {
    const s = broadcastConfirmSummary(
      { audience_group: 'customers', target_audience: 'all', title: 'Hi', body: 'There' },
      { smartGroup: { name: 'Lapsed 90 days', count: 37 } },
    )
    assert.match(s.who, /Lapsed 90 days/)
    assert.match(s.who, /37/)
    assert.equal(s.wide, false)
  })
})

describe('B-014: the screens', () => {
  it('the CRM group has a Send a broadcast button that hands the group over without putting it in the address', () => {
    const panel = read('src/pages/crm/CrmSmartGroupsPanel.jsx')
    assert.match(panel, /Send a broadcast/)
    assert.match(panel, /smartGroupAudience\(/)
    assert.match(panel, /navigate\('\/operations\/notifications\?tab=broadcast', \{ state: \{ smartGroup/)
    assert.doesNotMatch(panel, /navigate\('\/operations\/broadcast'/, 'that address is a redirect and drops the handed-over group')
  })

  it('the Broadcast screen shows the chosen group, can clear it, and sends the ids in the request body', () => {
    const page = read('src/pages/NotificationsPage.jsx')
    assert.match(page, /useLocation\(\)/)
    assert.match(page, /smartGroup/)
    assert.match(page, /customer_ids: smartGroup/)
    assert.match(page, /Clear group/)
  })
})
