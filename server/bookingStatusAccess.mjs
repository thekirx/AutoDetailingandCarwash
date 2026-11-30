/**
 * Pure gate for /api/booking-status — service role bypasses bookings RLS,
 * so callers must enforce branch scope here.
 */
import { isCrmSafeBookingStatus } from './crmBookingStatus.mjs'

function hasAsaGrant(staff, key) {
  const grants = staff?.permission_grants
  const defaults = {
    queue_all: true,
    pos: true,
    finance_view: true,
    finance_write: false,
    reports: true,
  }
  if (!grants || typeof grants !== 'object') return defaults[key] !== false
  if (Object.prototype.hasOwnProperty.call(grants, key)) return Boolean(grants[key])
  return defaults[key] !== false
}

/**
 * @param {{ role?: string, branch_slug?: string | null, branch_slugs?: string[] | null, permission_grants?: object | null }} staff
 * @param {{ branch?: string | null, status?: string | null }} booking
 * @param {{ nextStatus?: string } | undefined} opts
 */
export function canStaffUpdateBookingStatus(staff, booking, opts = {}) {
  if (!staff?.role || !booking) return false
  const branch = booking.branch
  if (!branch) return false

  // Only the Team Lead sends their own branch's jobs to payment. The payment
  // RPC enforces the same rule. POS takes the payment from there.
  if (opts.nextStatus === 'for_payment') {
    return staff.role === 'team_lead' && Boolean(staff.branch_slug) && staff.branch_slug === branch
  }

  if (staff.role === 'BossMich') return true

  if (staff.role === 'assistant_super_admin') {
    const next = opts.nextStatus
    if (next && isCrmSafeBookingStatus(next)) return true
    return hasAsaGrant(staff, 'queue_all')
  }

  // Marketing: Bookings view is read-only.
  if (staff.role === 'marketing') return false

  // Customer Rep (sales): detailing and queue are read-only (docs/OPS/RBAC-MATRIX.md).
  if (staff.role === 'sales') return false

  if (staff.role === 'team_lead') {
    return Boolean(staff.branch_slug) && staff.branch_slug === branch
  }

  // Detailer: works the detailing pipeline in their own branch. Same
  // branch scope as the Team Lead, but cannot send to payment (checked above).
  if (staff.role === 'detailer') {
    return Boolean(staff.branch_slug) && staff.branch_slug === branch
  }

  // Operations Lead: all-branch scope (branch_slug is null).
  if (staff.role === 'operations_lead') return true

  // Branch Admin: Bookings + Queue are view-only.
  if (staff.role === 'admin') return false

  return false
}
