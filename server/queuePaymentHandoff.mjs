/**
 * Booking board /api/booking-status → POS handoff.
 * Bare status='for_payment' must create pos_handoffs via RPC (user JWT).
 */

export function isPaymentHandoffStatus(status) {
  return String(status || '') === 'for_payment'
}
