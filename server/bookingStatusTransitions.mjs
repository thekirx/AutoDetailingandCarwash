/**
 * Seam S2 — booking status state machine for /api/booking-status.
 *
 * The service role bypasses `bookings` RLS, so without this the handler would
 * accept any enum-valid status from any current status: `waiting -> completed`
 * skipped Final checking (the QA gate that carries the money handoff), fired an
 * Ops-Lab investigation for work that never happened, and set completed_at,
 * which feeds dwell analytics.
 *
 * Scope note: this is the *detailing board* pipeline, which is wider than the
 * wash-bay queue map in src/queue/queueLogic.js — it must admit `pending` and
 * `confirmed`. `for_releasing` is retired (Final checking goes to For payment);
 * its row stays so legacy bookings can still move on.
 *
 * `for_payment` is deliberately NOT a bare target: reaching it must go through
 * the POS handoff branch in bookingStatus.mjs, and only after Final checking.
 */

import { BOOKING_STATUS_TRANSITIONS } from '../src/lib/detailingBoardStatuses.js'

/** Cancelling is allowed from any live stage; terminal states are listed too so a same-state no-op is caught upstream. */
export { BOOKING_STATUS_TRANSITIONS }

/** Statuses a booking can sit in before any work starts. */
export const BOOKING_STATUS_LIVE = Object.entries(BOOKING_STATUS_TRANSITIONS)
  .filter(([, next]) => next.length > 0)
  .map(([status]) => status)

/**
 * Is `to` a legal successor of `from`?
 *
 * `for_payment` is never a legal *bare* target — POS owns that lane via the
 * dedicated handoff branch, so a direct status write to it must be refused.
 *
 * @param {string|null|undefined} from current booking status
 * @param {string|null|undefined} to requested status
 */
export function canTransitionBookingStatus(from, to) {
  const current = String(from || '')
  const next = String(to || '')
  if (!current || !next) return false
  if (next === 'for_payment') return false
  return (BOOKING_STATUS_TRANSITIONS[current] || []).includes(next)
}

/** Stages a booking may leave for the POS handoff — QA (Final checking) must be done first. */
export const PAYMENT_HANDOFF_FROM = Object.freeze(['final_checking', 'for_releasing'])

export function canHandOffToPayment(from) {
  return PAYMENT_HANDOFF_FROM.includes(String(from || ''))
}

/**
 * Super Admin may correct bad data, so they bypass the ladder between work
 * stages. Payment stays fixed for every role: `for_payment` only after Final
 * checking, `completed` only from a paid POS sale, and a ticket in payment goes
 * back through POS Return to Queue. Super Admin may still cancel it.
 */
export function transitionAllowedForRole(from, to, role) {
  const current = String(from || '')
  const next = String(to || '')
  if (next === 'for_payment') return canHandOffToPayment(current)
  if (next === 'completed' || current === 'completed') return false
  if (role === 'BossMich' || role === 'assistant_super_admin') {
    if (current === next || !(next in BOOKING_STATUS_TRANSITIONS)) return false
    if (current === 'for_payment') return next === 'cancelled'
    return current in BOOKING_STATUS_TRANSITIONS
  }
  return canTransitionBookingStatus(current, next)
}