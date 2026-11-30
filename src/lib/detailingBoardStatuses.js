/** Detailing / coating board status labels (client pipeline). Maps to booking_status enum. */

export const DETAILING_BOARD_STATUSES = [
  { id: 'pending', label: 'Booking Placeholder', shortLabel: 'Placeholder', hint: 'Hold / draft booking', tone: 'is-placeholder' },
  { id: 'confirmed', label: 'Assign to branch', shortLabel: 'Assign', hint: 'Sent to the shop', tone: 'is-assign' },
  { id: 'waiting', label: 'Vehicle intake', shortLabel: 'Intake', hint: 'Car arrived on floor', tone: 'is-intake' },
  { id: 'in_progress', label: 'In progress', shortLabel: 'In progress', hint: 'Work in progress', tone: 'is-progress' },
  { id: 'final_checking', label: 'Final checking', shortLabel: 'Final check', hint: 'QC in progress', tone: 'is-check' },
  { id: 'for_payment', label: 'For payment', shortLabel: 'Payment', hint: 'Collect at POS', tone: 'is-pay' },
  { id: 'completed', label: 'Completed', shortLabel: 'Done', hint: 'Released to customer', tone: 'is-done' },
]

/** Statuses Sales may set on the Bookings board (API + RLS). */
export const SALES_BOARD_STATUSES = [
  ...DETAILING_BOARD_STATUSES.map((s) => s.id),
  'cancelled',
]

/** Authoritative state machine transitions for Detailing Schedule bookings (shared by server & UI). */
export const BOOKING_STATUS_TRANSITIONS = {
  pending: ['confirmed', 'waiting', 'cancelled'],
  confirmed: ['waiting', 'in_progress', 'cancelled'],
  waiting: ['in_progress', 'cancelled', 'no_show'],
  in_progress: ['final_checking', 'redo', 'cancelled'],
  // completed is set only by a paid POS sale, so no stage lists it here.
  final_checking: ['cancelled'],
  for_releasing: ['cancelled'],
  redo: ['in_progress', 'final_checking', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: [],
}

// Retired lane: kept only so old for_releasing rows still render a label.
const LABEL_BY_ID = { ...Object.fromEntries(DETAILING_BOARD_STATUSES.map((s) => [s.id, s.label])), for_releasing: 'For releasing' }
const SHORT_BY_ID = { ...Object.fromEntries(DETAILING_BOARD_STATUSES.map((s) => [s.id, s.shortLabel])), for_releasing: 'Releasing' }

/** Display label for board / queue — detailing pipeline names when applicable. */
export function detailingBoardStatusLabel(status, { detailing = true } = {}) {
  const key = String(status || '')
  if (detailing && LABEL_BY_ID[key]) return LABEL_BY_ID[key]
  return null
}

export function detailingBoardStatusShortLabel(status) {
  const key = String(status || '')
  return SHORT_BY_ID[key] || null
}

export function nextDetailingBoardStatus(status) {
  if (status === 'for_releasing') return 'for_payment'
  const order = DETAILING_BOARD_STATUSES.map((s) => s.id)
  const i = order.indexOf(String(status || ''))
  if (i < 0 || i >= order.length - 1) return null
  return order[i + 1]
}

export function isSalesBoardStatus(status) {
  return SALES_BOARD_STATUSES.includes(String(status || ''))
}

/** Done / cancelled — date filters apply; open pipeline stays visible until released. */
export const BOOKING_TERMINAL_STATUSES = Object.freeze(['completed', 'cancelled'])

export function isOpenBookingStatus(status) {
  return !BOOKING_TERMINAL_STATUSES.includes(String(status || ''))
}

/** DOM id for a bookings board lane — chips scroll this node into view. */
export function bookingLaneDomId(statusId) {
  const id = String(statusId || '').trim()
  return id ? `bk-lane-${id}` : ''
}

export function scrollBookingLaneIntoView(
  statusId,
  root = typeof document !== 'undefined' ? document : null,
  { reduceMotion } = {},
) {
  const id = bookingLaneDomId(statusId)
  if (!id || !root || typeof root.getElementById !== 'function') return false
  const el = root.getElementById(id)
  if (!el || typeof el.scrollIntoView !== 'function') return false
  if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false
  const motion =
    reduceMotion === true ||
    (reduceMotion == null &&
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches))
  el.scrollIntoView({ inline: 'start', block: 'nearest', behavior: motion ? 'auto' : 'smooth' })
  return true
}
