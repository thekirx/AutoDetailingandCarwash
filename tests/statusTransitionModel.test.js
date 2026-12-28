import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BOOKING_STATUS_TRANSITIONS } from '../src/lib/detailingBoardStatuses.js'
import { canTransitionBookingStatus, canHandOffToPayment, transitionAllowedForRole } from '../server/bookingStatusTransitions.mjs'
import { QUEUE_STATUS_TRANSITIONS, canTransitionQueueStatus } from '../src/queue/queueLogic.js'

/**
 * Model-based check of the ticket state machine (plan file 04, V-C05).
 * EXPECTED below is the specification written out by hand; every one of the 11 x 11
 * status pairs is compared against it, so an added, removed or reversed edge fails here
 * instead of surfacing as a stuck car on the floor.
 */

const STATUSES = ['pending', 'confirmed', 'waiting', 'in_progress', 'final_checking', 'for_releasing',
  'for_payment', 'redo', 'completed', 'cancelled', 'no_show']

// Detailing/server pipeline: from -> allowed next (bare writes; for_payment is never a bare target).
const EXPECTED = {
  pending: ['confirmed', 'waiting', 'cancelled'],
  confirmed: ['waiting', 'in_progress', 'cancelled'],
  waiting: ['in_progress', 'cancelled', 'no_show'],
  in_progress: ['final_checking', 'redo', 'cancelled'],
  final_checking: ['cancelled'],
  for_releasing: ['cancelled'],
  for_payment: [],
  redo: ['in_progress', 'final_checking', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: [],
}

describe('ticket state machine: server pipeline', () => {
  it('every one of the 121 status pairs matches the specification', () => {
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        assert.equal(canTransitionBookingStatus(from, to), EXPECTED[from].includes(to), `${from} -> ${to}`)
      }
    }
  })

  it('empty or unknown statuses are always refused', () => {
    for (const bad of ['', null, undefined, 'bogus']) {
      assert.equal(canTransitionBookingStatus(bad, 'waiting'), false)
      assert.equal(canTransitionBookingStatus('waiting', bad), false)
    }
  })

  it('for_payment is reachable only by the POS handoff from Final checking, for every role', () => {
    for (const role of ['BossMich', 'admin', 'team_lead', 'staff']) {
      for (const from of STATUSES) {
        assert.equal(transitionAllowedForRole(from, 'for_payment', role), from === 'final_checking' || from === 'for_releasing', `${role}: ${from} -> for_payment`)
      }
    }
    assert.equal(canHandOffToPayment('in_progress'), false)
  })

  it('completed is never a target and never a source, for every role (only a paid POS sale completes)', () => {
    for (const role of ['BossMich', 'admin', 'team_lead', 'staff']) {
      for (const s of STATUSES) {
        assert.equal(transitionAllowedForRole(s, 'completed', role), false, `${role}: ${s} -> completed`)
        assert.equal(transitionAllowedForRole('completed', s, role), false, `${role}: completed -> ${s}`)
      }
    }
  })

  it('a ticket waiting for payment can only be cancelled by the Super Admin, and nobody else can move it', () => {
    for (const s of STATUSES) {
      assert.equal(transitionAllowedForRole('for_payment', s, 'BossMich'), s === 'cancelled', `BossMich: for_payment -> ${s}`)
      assert.equal(transitionAllowedForRole('for_payment', s, 'admin'), false, `admin: for_payment -> ${s}`)
    }
  })

  it('non-Super-Admin roles follow the bare table exactly (no role gets extra edges)', () => {
    for (const role of ['admin', 'team_lead', 'staff', 'operations_lead']) {
      for (const from of STATUSES) {
        for (const to of STATUSES) {
          if (to === 'for_payment' || to === 'completed' || from === 'completed') continue
          assert.equal(transitionAllowedForRole(from, to, role), EXPECTED[from].includes(to), `${role}: ${from} -> ${to}`)
        }
      }
    }
  })

  it('every live status can still reach cancelled (no dead-end that traps a car)', () => {
    for (const start of Object.keys(EXPECTED).filter((s) => EXPECTED[s].length > 0)) {
      const seen = new Set([start])
      const queue = [start]
      while (queue.length) for (const n of EXPECTED[queue.shift()]) if (!seen.has(n)) { seen.add(n); queue.push(n) }
      assert.ok(seen.has('cancelled'), `${start} cannot reach cancelled`)
    }
  })

  it('terminal statuses have no outgoing edge', () => {
    for (const t of ['completed', 'cancelled', 'no_show']) assert.deepEqual(EXPECTED[t], [])
  })
})

describe('ticket state machine: the code table equals the specification', () => {
  it('the shared table has exactly the specified edges (drift guard)', () => {
    for (const s of Object.keys(BOOKING_STATUS_TRANSITIONS)) {
      assert.deepEqual([...BOOKING_STATUS_TRANSITIONS[s]].sort(), [...EXPECTED[s]].sort(), s)
    }
  })

  it('the Team Lead queue table never allows an edge the server would refuse', () => {
    for (const from of Object.keys(QUEUE_STATUS_TRANSITIONS)) {
      for (const to of QUEUE_STATUS_TRANSITIONS[from]) {
        assert.equal(canTransitionBookingStatus(from, to), true, `queue allows ${from} -> ${to} but the server refuses it`)
        assert.equal(canTransitionQueueStatus(from, to), true)
      }
    }
  })

  it('the Team Lead queue can never move a ticket into payment or completion', () => {
    for (const from of Object.keys(QUEUE_STATUS_TRANSITIONS)) {
      assert.ok(!QUEUE_STATUS_TRANSITIONS[from].includes('for_payment'), from)
      assert.ok(!QUEUE_STATUS_TRANSITIONS[from].includes('completed'), from)
    }
  })
})
