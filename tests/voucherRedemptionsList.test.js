import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { summariseVoucherRedemptions } from '../src/lib/voucherRedemptions.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const page = readFileSync(join(root, 'src/pages/VouchersPage.jsx'), 'utf8').replace(/\r\n/g, '\n')

const rows = [
  { id: 'r1', customer_id: 'c1', discount_minor: 30000, consumed_at: '2027-01-02T04:00:00Z', created_at: '2027-01-02T03:00:00Z' },
  { id: 'r2', customer_id: 'c2', discount_minor: 15000, consumed_at: null, created_at: '2027-01-03T03:00:00Z' },
  { id: 'r3', customer_id: null, discount_minor: 5000, consumed_at: '2026-12-30T04:00:00Z', created_at: '2026-12-30T03:00:00Z' },
]
const names = new Map([['c1', 'Ana Cruz'], ['c2', 'Ben Reyes']])

/** B-026: a voucher row showed only "7 of 10 uses left". Now the Owner can see who used it. */
describe('B-026: who used a voucher', () => {
  it('lists newest first with the customer name, or "Walk-in" when there is none', () => {
    const s = summariseVoucherRedemptions(rows, names)
    assert.deepEqual(s.rows.map((r) => r.id), ['r2', 'r1', 'r3'])
    assert.equal(s.rows[1].customer, 'Ana Cruz')
    assert.equal(s.rows[2].customer, 'Walk-in')
  })

  it('separates used from held: a redemption with no consumed date is only held on a ticket', () => {
    const s = summariseVoucherRedemptions(rows, names)
    assert.equal(s.rows[0].state, 'held')
    assert.equal(s.rows[1].state, 'used')
  })

  it('totals the discount actually given (used only), in pesos, and counts both', () => {
    const s = summariseVoucherRedemptions(rows, names)
    assert.equal(s.usedCount, 2)
    assert.equal(s.heldCount, 1)
    assert.equal(s.discountGivenPesos, 350)
  })

  it('an unknown customer id still reads as a name, not a blank', () => {
    const s = summariseVoucherRedemptions([{ id: 'x', customer_id: 'zzz', discount_minor: 0, consumed_at: 'a', created_at: 'a' }], names)
    assert.equal(s.rows[0].customer, 'Customer')
  })

  it('empty input is an empty, honest summary', () => {
    const s = summariseVoucherRedemptions(undefined, names)
    assert.deepEqual([s.rows.length, s.usedCount, s.heldCount, s.discountGivenPesos], [0, 0, 0, 0])
  })

  it('the Vouchers page offers a Used-by button on both the card and the table row', () => {
    assert.match(page, /summariseVoucherRedemptions\(/)
    assert.equal((page.match(/Who used it/g) || []).length >= 2, true)
    assert.match(page, /promo_voucher_redemptions/)
  })
})
