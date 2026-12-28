import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  VOID_REASON_MIN,
  canApproveSaleVoid,
  canRequestSaleVoid,
  describeVoidReversal,
  voidReasonError,
  voidBlockedReason,
} from '../src/lib/saleVoid.js'

// D-036 (owner decision 28 Dec 2026): a Branch Admin asks to void a wrong sale with a reason; only the Owner or an
// assistant owner (ASA with the finance_write grant, e.g. Lucy, Robert) approves. The Owner or an assistant owner
// may void directly. The database repeats every rule; these are the screen's copy.
const owner = { role: 'BossMich' }
const asa = { role: 'assistant_super_admin', permission_grants: { finance_write: true } }
const asaNoMoney = { role: 'assistant_super_admin', permission_grants: { finance_write: false } }
const branchAdmin = { role: 'admin' }
const teamLead = { role: 'team_lead' }
const investor = { role: 'investor' }
const paid = { id: 's1', status: 'paid', branch: 'bacoor' }

describe('Who may ask for and approve a sale void (D-036)', () => {
  it('lets a Branch Admin ask, but not approve', () => {
    assert.equal(canRequestSaleVoid(branchAdmin, paid), true)
    assert.equal(canApproveSaleVoid(branchAdmin), false)
  })

  it('lets the Owner and an assistant owner with finance_write approve', () => {
    assert.equal(canApproveSaleVoid(owner), true)
    assert.equal(canApproveSaleVoid(asa), true)
    assert.equal(canRequestSaleVoid(owner, paid), true)
    assert.equal(canRequestSaleVoid(asa, paid), true)
  })

  it('keeps an assistant owner whose finance_write grant is off out of approving', () => {
    assert.equal(canApproveSaleVoid(asaNoMoney), false)
  })

  it('keeps Team Leads, Investors and signed-out users out', () => {
    for (const p of [teamLead, investor, null]) {
      assert.equal(canRequestSaleVoid(p, paid), false)
      assert.equal(canApproveSaleVoid(p), false)
    }
  })

  it('only offers a void on a paid sale', () => {
    for (const status of ['voided', 'refunded', 'pending', 'cancelled']) {
      assert.equal(canRequestSaleVoid(branchAdmin, { ...paid, status }), false, status)
    }
  })
})

describe('Void reason and day rules (D-036)', () => {
  it('needs a reason of at least VOID_REASON_MIN letters', () => {
    assert.ok(VOID_REASON_MIN >= 5)
    assert.match(voidReasonError(''), /reason/i)
    assert.match(voidReasonError('   oops '), /reason/i)
    assert.equal(voidReasonError('Wrong price rung up'), '')
  })

  it('blocks a void once Finance approved that day’s Daily Sheet', () => {
    assert.match(voidBlockedReason({ sheetStatus: 'approved' }), /Daily Sheet/)
    for (const sheetStatus of [null, undefined, 'draft', 'submitted', 'returned']) {
      assert.equal(voidBlockedReason({ sheetStatus }), '', String(sheetStatus))
    }
  })

  it('blocks a void when that day’s pay is locked', () => {
    assert.match(voidBlockedReason({ payrollLocked: true }), /pay/i)
  })
})

describe('What the approver is told was undone (D-036)', () => {
  it('lists each reversal in plain words', () => {
    const text = describeVoidReversal({
      stock_returned: 2,
      points_removed: 25,
      stamps_removed: 1,
      vouchers_returned: 1,
      tickets_reopened: 1,
    })
    assert.match(text, /2 items back in stock/)
    assert.match(text, /25 points/)
    assert.match(text, /1 stamp/)
    assert.match(text, /1 voucher use/)
    assert.match(text, /1 car back to For payment/)
  })

  it('tells the approver what still needs a hand: an unmatched size, stamps on an older sale, points given back', () => {
    const text = describeVoidReversal({ stock_returned: 1, stock_unsure: 2, stamps_unknown: true, points_removed: -40 })
    assert.match(text, /1 item back in stock/)
    assert.match(text, /2 items: count them back by hand/)
    assert.match(text, /40 points given back/)
    assert.match(text, /Stamps were left as they are/)
  })

  it('says so when nothing else needed undoing', () => {
    assert.equal(describeVoidReversal({}), 'Only the sale was taken out of the books.')
    assert.equal(describeVoidReversal(null), 'Only the sale was taken out of the books.')
  })
})
