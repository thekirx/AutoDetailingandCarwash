import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canCancelQueueStatus, getQueueTicketActionFlags } from '../src/queue/queueLogic.js'

// D-067 (decided by Claude, 28 Dec): a Team Lead can cancel a redo ticket (with a reason), so a redo with nobody
// clocked in is never stuck. The database rule (guard_booking_status_transition) already allows redo → cancelled.
describe('cancelling a redo ticket (D-067)', () => {
  it('redo is a stage a ticket can be cancelled from', () => {
    assert.equal(canCancelQueueStatus('redo'), true)
  })
  it('the Team Lead sees Cancel on a redo ticket even with no crew clocked in', () => {
    const flags = getQueueTicketActionFlags('redo', { canManageQueue: true, canViewRedoLane: true, hasAssignedCrew: false })
    assert.equal(flags.canCancel, true)
    assert.equal(flags.canFinalCheck, false)
  })
  it('still not once the car is at payment, done or cancelled', () => {
    for (const s of ['for_payment', 'completed', 'cancelled', 'no_show']) assert.equal(canCancelQueueStatus(s), false, s)
  })
})
