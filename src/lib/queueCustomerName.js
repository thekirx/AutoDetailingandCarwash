import { plateValidationError } from './customerAuth.js'

/**
 * Team Lead walk-in tickets: plate + service only. Name and contact are captured by the
 * Branch Admin at POS (a returning plate still brings its customer along).
 * bookings.customer_name / customers.full_name stay NOT NULL — we store a
 * stable walk-in label that can be replaced later when CRM collects a real name.
 */

export function normalizeQueuePlate(value = '') {
  // NFKC first: full-width letters and digits from some phone keyboards (ＤＢ４１３５) become DB4135 (D-009).
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

export function isWalkInCustomerName(name) {
  const n = String(name || '').trim()
  if (!n) return true
  return /^walk-in(\b|\s*·|\s*-)/i.test(n)
}

/**
 * Prefer typed name; else plate; else last-4 phone digits.
 * Never returns empty (DB NOT NULL).
 */
export function resolveQueueCustomerDisplayName({
  customer_name,
  customer_first_name,
  customer_last_name,
  vehicle_plate,
  customer_phone,
} = {}) {
  const named = String(
    customer_name || `${customer_first_name || ''} ${customer_last_name || ''}`,
  ).trim()
  if (named) return named

  const plate = normalizeQueuePlate(vehicle_plate)
  if (plate) return `Walk-in · ${plate}`

  const digits = String(customer_phone || '').replace(/\D/g, '')
  if (digits.length >= 4) return `Walk-in · ${digits.slice(-4)}`
  if (digits) return `Walk-in · ${digits}`

  return 'Walk-in'
}

/** Don't clobber a real CRM name with a walk-in placeholder on re-visit. */
export function mergeCustomerDisplayName(incoming, existing) {
  const next = String(incoming || '').trim()
  const prev = String(existing || '').trim()
  if (!next) return prev || 'Walk-in'
  if (!prev) return next
  if (isWalkInCustomerName(next) && !isWalkInCustomerName(prev)) return prev
  return next
}

export function validateQueueTicketIdentity({
  customer_phone,
  vehicle_plate,
  service_ids,
  service_id,
} = {}) {
  // Team Leads no longer collect contact — Branch Admin adds it at POS. A phone, if given, must be real.
  const phoneDigits = String(customer_phone || '').replace(/\D/g, '')
  if (phoneDigits && phoneDigits.length < 10) return 'Phone number must be at least 10 digits.'
  const plateError = plateValidationError(vehicle_plate)
  if (plateError) return plateError
  const ids = Array.isArray(service_ids) && service_ids.length
    ? service_ids.filter(Boolean)
    : service_id
      ? [service_id]
      : []
  if (!ids.length) return 'Select at least one service, package, or detailing service.'
  return null
}
