/**
 * Void a wrong sale (D-036, owner decision 28 Dec 2026).
 *
 * A Branch Admin asks with a reason; the Owner or an assistant owner (ASA with the finance_write grant) approves
 * or rejects. The Owner and an assistant owner may void directly. Approving undoes the money (the sale leaves the
 * books, the Daily Sheet and commissions), returns sold stock, removes the points and stamps the sale earned,
 * gives back a voucher use, and puts the car back to "For payment" so it can be rung up again.
 *
 * Database calls live in saleVoidApi.js. The database functions request_sale_void / decide_sale_void repeat every rule here; this is the screen's copy.
 */
import { hasGrant, isAssistantSuperAdmin, isBranchAdmin, isSuperAdmin } from '../auth/permissions.js'

export const VOID_REASON_MIN = 5

export function canApproveSaleVoid(profile) {
  if (!profile) return false
  if (isSuperAdmin(profile)) return true
  return isAssistantSuperAdmin(profile) && hasGrant(profile, 'finance_write')
}

export function canRequestSaleVoid(profile, sale) {
  if (!profile || sale?.status !== 'paid') return false
  return isBranchAdmin(profile) || canApproveSaleVoid(profile)
}

export function voidReasonError(reason) {
  const text = String(reason || '').trim()
  if (text.length < VOID_REASON_MIN) return `Write the reason (at least ${VOID_REASON_MIN} letters).`
  return ''
}

/** Same blocks as the database: a day closed by Finance or a locked pay period cannot change under it. */
export function voidBlockedReason({ sheetStatus, payrollLocked } = {}) {
  if (sheetStatus === 'approved') {
    return 'Finance already accepted this day’s Daily Sheet. Return the sheet first, then void.'
  }
  if (payrollLocked) return 'Pay for this day is locked. Unlock the pay period first, then void.'
  return ''
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function describeVoidReversal(reversed) {
  const r = reversed || {}
  const parts = []
  if (r.stock_returned > 0) parts.push(`${plural(r.stock_returned, 'item')} back in stock`)
  if (r.stock_unsure > 0) parts.push(`${plural(r.stock_unsure, 'item')}: count them back by hand (size not recorded)`)
  if (r.points_removed > 0) parts.push(`${plural(r.points_removed, 'point')} removed`)
  if (r.points_removed < 0) parts.push(`${plural(-r.points_removed, 'point')} given back`)
  if (r.stamps_removed > 0) parts.push(`${plural(r.stamps_removed, 'stamp')} removed`)
  if (r.stamps_removed < 0) parts.push(`${plural(-r.stamps_removed, 'stamp')} given back`)
  if (r.vouchers_returned > 0) parts.push(`${plural(r.vouchers_returned, 'voucher use')} given back`)
  if (r.tickets_reopened > 0) parts.push(`${plural(r.tickets_reopened, 'car')} back to For payment`)
  const note = r.stamps_unknown ? ' Stamps were left as they are (this sale is from before stamps were recorded).' : ''
  if (!parts.length) return `Only the sale was taken out of the books.${note}`
  return `${parts.join(', ')}.${note}`
}
