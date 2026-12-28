/**
 * Who gets each staff notification and where a tap lands.
 * urls are a preference list: each recipient gets the first one allowRoute lets them open.
 */
import { opsRouteKeyFromPath } from '../auth/authRedirect.js'
import { ROLES, allowRoute, hasGrant } from '../auth/permissions.js'

const R = ROLES
const EMPLOYEES = [R.STAFF, R.DETAILER, R.TEAM_LEAD, R.ADMIN, R.OPERATIONS_LEAD, R.SALES, R.MARKETING, R.VIDEO_EDITOR, R.ASSISTANT_SUPER_ADMIN]
const BOOKING_ROLES = [R.ADMIN, R.TEAM_LEAD, R.OPERATIONS_LEAD, R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN, R.DETAILER]
// B-003: floor steps (waiting, washing, checking, redo, done) are the branch's business. The Owner and assistant
// owners hear money and exceptions only (new, cancelled, for payment, sheets, void asks).
const FLOOR_ROLES = BOOKING_ROLES.filter((r) => r !== R.SUPER_ADMIN && r !== R.ASSISTANT_SUPER_ADMIN)

/** Network-wide roles; everyone else only hears about their assigned branch. */
export const GLOBAL_NOTIFY_ROLES = [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN, R.OPERATIONS_LEAD, R.MARKETING]

export const NOTIFY_EVENTS = {
  booking_new: { roles: BOOKING_ROLES, urls: ['/operations/bookings', '/operations/queue', '/operations/dashboard'] },
  booking_reschedule: {
    roles: [R.ADMIN, R.TEAM_LEAD, R.SALES, R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN],
    urls: ['/operations/bookings'],
  },
  booking_floor: { roles: FLOOR_ROLES, urls: ['/operations/queue', '/operations/bookings', '/operations/dashboard'] },
  booking_payment: { roles: BOOKING_ROLES, urls: ['/operations/pos', '/operations/queue', '/operations/bookings', '/operations/dashboard'] },
  crew_assigned: { roles: [R.STAFF, R.DETAILER, R.TEAM_LEAD, R.ADMIN], urls: ['/operations/my-tasks', '/operations/queue', '/operations/dashboard'] },
  sheet_submitted: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN], grant: 'finance_view', urls: ['/operations/finance?tab=sheets'] },
  sheet_reviewed: { roles: [R.ADMIN, R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN], urls: ['/operations/pos?tab=sheet'] },
  // The Branch Admin releases the cash on the Daily Sheet; SA / ASA approve it with the sheet.
  cash_advance_submitted: { roles: [R.ADMIN], urls: ['/operations/pos?tab=sheet'] },
  cash_advance_approved: { roles: [R.ADMIN], urls: ['/operations/pos?tab=sheet'] },
  // Must match the inbox recipients written by the geo_clock_in SQL function.
  attendance_location_alert: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN, R.ADMIN], urls: ['/operations/attendance'] },
  inquiry: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN], urls: ['/operations/inquiries'] },
  review: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN, R.OPERATIONS_LEAD, R.ADMIN], urls: ['/operations/forms/results'] },
  complaint: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN, R.ADMIN], urls: ['/operations/forms/results'] },
  pos: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN, R.ADMIN], urls: ['/operations/pos'] },
  // D-109: void requests (D-036). The database writes the bell rows; these only push, to the same people.
  sale_void_requested: { roles: [R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN], grant: 'finance_write', urls: ['/operations/finance?tab=approvals'] },
  sale_void_decided: { roles: [R.ADMIN, R.SUPER_ADMIN, R.ASSISTANT_SUPER_ADMIN], urls: ['/operations/pos'] },
  planner_task: {
    roles: [...EMPLOYEES, R.SUPER_ADMIN],
    urls: ['/operations/my-tasks', '/operations/planning', '/operations/bookings'],
  },
}

const PAYMENT = new Set(['for_payment'])
const FLOOR = new Set(['waiting', 'in_progress', 'final_checking', 'for_releasing', 'redo', 'completed'])

/** Booking status → ops notify event. */
export function bookingOpsEvent(status) {
  if (PAYMENT.has(status)) return 'booking_payment'
  if (FLOOR.has(status)) return 'booking_floor'
  return 'booking_new'
}

/** First url this profile may open, or null. Customer (/account) urls pass through. */
export function pickNotifyUrl(profile, urls = []) {
  for (const url of urls) {
    const path = String(url).split('?')[0]
    if (path.startsWith('/account')) return url
    const key = opsRouteKeyFromPath(path)
    if (key && allowRoute(profile, key)) return url
  }
  return null
}

/** "Hakum Auto Care Bacoor" → "Bacoor" for push / inbox / SMS text (keeps SMS short). */
export function branchLabel(name, slug) {
  return String(name || '').replace(/^Hakum(\s+Auto\s+Care)?\b\s*/i, '').trim() || slug || ''
}

export function inNotifyScope(profile, branch) {
  if (!branch || GLOBAL_NOTIFY_ROLES.includes(profile?.role)) return true
  const want = String(branch).toLowerCase()
  return [profile?.branch_slug, ...(profile?.branch_slugs || [])].some((b) => String(b || '').toLowerCase() === want)
}

/**
 * Pick recipients + their landing url from live staff rows.
 * `ids` = explicit people (assignees, submitter, payees): no role/branch filter, url still checked.
 * @returns {{ id: string, url: string }[]}
 */
export function planStaffRecipients(profiles, { roles = [], branch = null, urls = [], grant = null, ids = null, excludeId = null } = {}) {
  const wanted = ids ? new Set(ids.filter(Boolean)) : null
  const out = []
  for (const p of profiles || []) {
    if (!p?.id || p.id === excludeId || p.is_active === false || p.is_archived) continue
    if (wanted) {
      if (!wanted.has(p.id)) continue
    } else {
      if (!roles.includes(p.role) || !inNotifyScope(p, branch)) continue
      if (grant && p.role === R.ASSISTANT_SUPER_ADMIN && !hasGrant(p, grant)) continue
    }
    const url = pickNotifyUrl(p, urls)
    if (url) out.push({ id: p.id, url })
  }
  return out
}
