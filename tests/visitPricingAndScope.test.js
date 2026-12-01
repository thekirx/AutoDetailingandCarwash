import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { getBranchScopeList } from '../src/auth/permissions.js'
import { splitVisitTotalMinor } from '../src/lib/servicePricing.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const sum = (list) => list.reduce((total, n) => total + n, 0)

describe('New ticket prices', () => {
  it('keeps each service at its own price (live: P250 + P350 was saved as P600 + P600)', () => {
    assert.deepEqual(splitVisitTotalMinor([25000, 35000], 60000), [25000, 35000])
    assert.deepEqual(splitVisitTotalMinor([25000, 35000], null), [25000, 35000])
  })

  it('uses a changed total exactly, for one service or many', () => {
    assert.deepEqual(splitVisitTotalMinor([25000], 20000), [20000])
    assert.deepEqual(splitVisitTotalMinor([25000, 35000], 30000), [12500, 17500])
    for (const total of [1, 99, 33333, 59999, 60001, 252000]) {
      for (const prices of [[25000, 35000], [80000, 80000, 350000], [0, 25000], [0, 0, 0]]) {
        const lines = splitVisitTotalMinor(prices, total)
        assert.equal(sum(lines), total, `${prices} -> ${total}`)
        assert.ok(lines.every((n) => Number.isInteger(n) && n >= 0), `${lines}`)
      }
    }
  })

  it('is what createQueueTicket saves', () => {
    const api = read('src/queue/queueApi.js')
    const create = api.slice(api.indexOf('export async function createQueueTicket'), api.indexOf('async function notifyBookingClient'))
    assert.match(create, /const linePrices = splitVisitTotalMinor\(/)
    assert.match(create, /const linePrice = linePrices\[i\]/)
    assert.equal(create.match(/form\.final_price/g).length, 2, 'the visit total is read once, outside the loop')
  })
})

describe('Changing a service starts from the right line', () => {
  it('POS Modify starts from the service price, not the visit total', () => {
    assert.match(read('src/pages/PosPage.jsx'), /setModifyPriceText\(\(\(booking\.final_price_minor \?\? booking\.price_minor \?\? amount\) \/ 100\)/)
  })

  it('the Queue form opens with both pickers on the same service', () => {
    const editor = read('src/components/QueueTicketEditor.jsx')
    assert.match(editor, /setModifyLineId\(data\.ticket\.booking_id \|\| ''\)\s+setModifyServiceId\(data\.ticket\.service_id \|\| ''\)/)
  })
})

describe('Branch list', () => {
  it('stays the same object, so pages that depend on it do not reload forever', () => {
    for (const profile of [
      { role: 'admin', branch_slug: 'bacoor', branch_slugs: ['bacoor', 'batangas'] },
      { role: 'admin', branch_slug: 'bacoor' },
      { role: 'admin' },
    ]) {
      assert.equal(getBranchScopeList(profile), getBranchScopeList(profile))
    }
  })

  it('still updates when the branches change', () => {
    const profile = { role: 'admin', branch_slug: 'bacoor', branch_slugs: ['bacoor'] }
    assert.deepEqual(getBranchScopeList(profile), ['bacoor'])
    profile.branch_slugs = ['bacoor', 'batangas']
    assert.deepEqual(getBranchScopeList(profile), ['bacoor', 'batangas'])
    assert.deepEqual(getBranchScopeList({ role: 'admin', branch_slug: 'imus' }), ['imus'])
    assert.equal(getBranchScopeList({ role: 'BossMich' }), null)
  })
})
