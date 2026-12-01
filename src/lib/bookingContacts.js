/**
 * Customer phone and email for bookings. These columns cannot be read from `bookings`:
 * `booking_contacts` returns them only to roles that can open customer records.
 */
import { collectInChunks } from './crmInsights.js'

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
