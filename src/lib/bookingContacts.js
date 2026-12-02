/**
 * Customer phone and email for bookings. These columns cannot be read from `bookings`:
 * `booking_contacts` returns them only to roles that can open customer records.
 */
import { collectInChunks } from './crmInsights.js'
import { hasGrant, isAssistantSuperAdmin, ROLES } from '../auth/permissions.js'

const CONTACT_READ_ROLES = new Set([
  ROLES.ADMIN,
  ROLES.TEAM_LEAD,
  ROLES.SUPER_ADMIN,
  ROLES.MARKETING,
  ROLES.SALES,
  ROLES.OPERATIONS_LEAD,
])

/** Mirrors SQL `public.can_read_customer_contacts()` so masked phones show "Restricted" instead of "No phone". */
export function canReadCustomerContacts(profile) {
  if (!profile) return true
  if (CONTACT_READ_ROLES.has(profile.role)) return true
  if (isAssistantSuperAdmin(profile)) {
    return hasGrant(profile, 'crm') || hasGrant(profile, 'queue_all') || hasGrant(profile, 'pos')
  }
  return false
}

export function formatCustomerContactDisplay(phone, profile, { fallback = 'No phone' } = {}) {
  const clean = String(phone || '').trim()
  if (clean) return clean
  return canReadCustomerContacts(profile) ? fallback : 'Restricted'
}

/** Copy of `rows` with customer_phone / customer_email filled in ('' / null when not allowed). */
export function mergeBookingContacts(rows, contacts) {
  const byId = new Map((contacts || []).map((c) => [c.id, c]))
  return (rows || []).map((row) => {
    const contact = byId.get(row?.id)
    return row
      ? { ...row, customer_phone: contact?.customer_phone || '', customer_email: contact?.customer_email || null }
      : row
  })
}

/** Loads contacts for `rows`. A failed load returns the rows without contacts plus the error. */
export async function withBookingContacts(client, rows) {
  const ids = [...new Set((rows || []).map((row) => row?.id).filter(Boolean))]
  if (!ids.length) return { rows: rows || [], error: null }
  try {
    const contacts = await collectInChunks(ids, async (chunk, from, to) => {
      const { data, error } = await client
        .from('booking_contacts')
        .select('id, customer_phone, customer_email')
        .in('id', chunk)
        .order('id', { ascending: true })
        .range(from, to)
      if (error) throw error
      return data || []
    })
    return { rows: mergeBookingContacts(rows, contacts), error: null }
  } catch (error) {
    return { rows: mergeBookingContacts(rows, []), error }
  }
}

/** Edits send the phone only when it was changed, so a contact that did not load is never overwritten. */
export function bookingPhonePatch(editing, phone) {
  const next = String(phone || '').trim()
  if (editing && next === String(editing.customer_phone || '').trim()) return {}
  return { customer_phone: next || null }
}
