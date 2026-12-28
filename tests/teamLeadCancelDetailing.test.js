import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { canCancelDetailingBooking } from '../src/auth/permissions.js'
import { canStaffUpdateBookingStatus } from '../server/bookingStatusAccess.mjs'

// D-060 (decided by Claude, 28 Dec): a Team Lead cancels a detailing booking at their own branch, with a reason,
// before it reaches payment. The booking-status server already allowed it; the screen hid the button.
const tl = { id: 't1', role: 'team_lead', branch_slug: 'bacoor' }
const booking = (status, branch = 'bacoor') => ({ id: 'b1', status, branch })

describe('who cancels a detailing booking on screen (D-060)', () => {
  it('a Team Lead at their own branch, before payment', () => {
    for (const s of ['pending', 'confirmed', 'arrived', 'in_progress', 'final_checking']) assert.equal(canCancelDetailingBooking(tl, booking(s)), true, s)
  })
  it('not at another branch, not once it is at payment, done or cancelled', () => {
    assert.equal(canCancelDetailingBooking(tl, booking('confirmed', 'imus')), false)
    for (const s of ['for_payment', 'completed', 'cancelled']) assert.equal(canCancelDetailingBooking(tl, booking(s)), false, s)
  })
  it('the Owner and an assistant owner with bookings; not Branch Admin, Customer Rep or Marketing', () => {
    assert.equal(canCancelDetailingBooking({ role: 'BossMich' }, booking('for_payment')), true)
    assert.equal(canCancelDetailingBooking({ role: 'assistant_super_admin', permission_grants: { bookings: true } }, booking('confirmed')), true)
    assert.equal(canCancelDetailingBooking({ role: 'assistant_super_admin', permission_grants: { bookings: false } }, booking('confirmed')), false)
    for (const role of ['admin', 'sales', 'marketing', 'staff']) assert.equal(canCancelDetailingBooking({ role, branch_slug: 'bacoor' }, booking('confirmed')), false, role)
  })
  it('whenever the screen shows Cancel to a Team Lead, the server accepts it', () => {
    for (const s of ['pending', 'confirmed', 'arrived', 'in_progress', 'final_checking']) {
      if (canCancelDetailingBooking(tl, booking(s))) assert.equal(canStaffUpdateBookingStatus(tl, booking(s), { nextStatus: 'cancelled' }), true, s)
    }
  })
  it('the Bookings page uses the rule for both Cancel buttons', () => {
    const src = fs.readFileSync(new URL('../src/pages/BookingBoardPage.jsx', import.meta.url), 'utf8')
    assert.equal((src.match(/canCancelDetailingBooking\(profile, (b|editing)\)/g) || []).length, 2)
  })
})
