import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bookingPhonePatch, mergeBookingContacts, withBookingContacts } from '../src/lib/bookingContacts.js'
import { combineBranchDayStats, summarizeTodayPos } from '../src/lib/posInsights.js'
import { branchFieldsToSave } from '../src/lib/peopleDirectory.js'
import { keepSameProfile } from '../src/lib/session.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** Minimal stand-in for supabase.from('booking_contacts').select().in().order().range(). */
function contactsClient(rows, error = null) {
  const calls = []
  const query = {
    select: () => query,
    in: (_column, ids) => ((query.ids = ids), query),
    order: () => query,
    range: async (from, to) => {
      calls.push(query.ids.length)
      return { data: error ? null : rows.filter((r) => query.ids.includes(r.id)).slice(from, to + 1), error }
    },
  }
  return { calls, from: (table) => (assert.equal(table, 'booking_contacts'), query) }
}

test('booking contacts are filled in only for the rows the database returns', async () => {
  const rows = [{ id: 'a', customer_name: 'A' }, { id: 'b', customer_name: 'B' }]
  const client = contactsClient([{ id: 'a', customer_phone: '0917', customer_email: 'a@example.com' }])
  const result = await withBookingContacts(client, rows)
  assert.equal(result.error, null)
  assert.deepEqual(result.rows, [
    { id: 'a', customer_name: 'A', customer_phone: '0917', customer_email: 'a@example.com' },
    { id: 'b', customer_name: 'B', customer_phone: '', customer_email: null },
  ])
})

test('booking contacts load in chunks, skip missing bookings, and keep rows when the load fails', async () => {
  const rows = Array.from({ length: 450 }, (_, i) => ({ id: `id-${i}` }))
  const client = contactsClient(rows.map((r) => ({ id: r.id, customer_phone: '1' })))
  const result = await withBookingContacts(client, [...rows, null])
  assert.deepEqual(client.calls, [200, 200, 50])
  assert.equal(result.rows.filter((r) => r?.customer_phone === '1').length, 450)
  assert.equal(result.rows.at(-1), null)

  const failed = await withBookingContacts(contactsClient([], new Error('offline')), [{ id: 'a' }])
  assert.equal(failed.error.message, 'offline')
  assert.deepEqual(failed.rows, [{ id: 'a', customer_phone: '', customer_email: null }])
  assert.deepEqual(mergeBookingContacts(undefined, undefined), [])
})

test('editing a booking sends the phone only when it changed', () => {
  assert.deepEqual(bookingPhonePatch({ customer_phone: '' }, ''), {})
  assert.deepEqual(bookingPhonePatch({ customer_phone: '0917' }, ' 0917 '), {})
  assert.deepEqual(bookingPhonePatch({ customer_phone: '0917' }, '0918'), { customer_phone: '0918' })
  assert.deepEqual(bookingPhonePatch(null, '0917'), { customer_phone: '0917' })
  assert.deepEqual(bookingPhonePatch(null, ''), { customer_phone: null })
})

test('no page reads customer contact columns straight from bookings', () => {
  const board = read('src/pages/BookingBoardPage.jsx')
  const select = board.match(/const BOOKING_ROW_SELECT =\s*'([^']+)'/)[1]
  assert.doesNotMatch(select, /customer_(phone|email)/)
  assert.doesNotMatch(read('src/pages/PosPage.jsx'), /bookings\([^)]*customer_(phone|email)/)
})

test('the all-branches POS average uses the combined totals', () => {
  const stats = combineBranchDayStats([
    { total_sales_minor: 65000, paid_count: 1, total_expenses_minor: 1000 },
    { total_sales_minor: 35000, paid_count: 3, total_expenses_minor: null },
  ])
  assert.deepEqual(stats, {
    total_sales_minor: 100000, paid_count: 4, total_expenses_minor: 1000, average_ticket_minor: 25000,
  })
  assert.equal(summarizeTodayPos({ todayStats: stats }).avgTicketMinor, 25000)
  assert.equal(combineBranchDayStats([]).average_ticket_minor, 0)
})

test('single-branch staff save the branch the form shows', () => {
  assert.deepEqual(
    branchFieldsToSave({ role: 'staff', branch_slug: 'batangas', branch_slugs: ['bacoor'] }),
    { branch_slug: 'batangas', branch_slugs: ['batangas'] },
  )
  assert.deepEqual(
    branchFieldsToSave({ role: 'team_lead', branch_slug: null, branch_slugs: ['bacoor'] }),
    { branch_slug: 'bacoor', branch_slugs: ['bacoor'] },
  )
})

test('multi-branch staff keep their main branch while it is ticked', () => {
  const both = ['bacoor', 'batangas']
  assert.equal(branchFieldsToSave({ role: 'admin', branch_slug: 'batangas', branch_slugs: both }).branch_slug, 'batangas')
  assert.equal(branchFieldsToSave({ role: 'admin', branch_slug: 'imus', branch_slugs: both }).branch_slug, 'bacoor')
  assert.deepEqual(
    branchFieldsToSave({ role: 'investor', branch_slug: null, branch_slugs: ['bacoor'] }),
    { branch_slug: 'bacoor', branch_slugs: ['bacoor'] },
  )
})

test('an unchanged profile refresh keeps the same object, and any change replaces it', () => {
  const profile = { id: '1', role: 'admin', branch_slugs: ['bacoor'], permission_grants: { pos: true } }
  assert.equal(keepSameProfile(profile, structuredClone(profile)), profile)
  const changed = { ...structuredClone(profile), permission_grants: { pos: false } }
  assert.equal(keepSameProfile(profile, changed), changed)
  assert.equal(keepSameProfile(null, profile), profile)
  assert.equal(keepSameProfile(profile, null), null)
})
