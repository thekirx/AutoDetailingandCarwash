// Found live 24 Dec: Crew One could not be given a car because a Bacoor ticket from 18 Dec (TRY1001) was never
// closed and still said "in progress". 16 tickets from earlier days were still open. A crew member is busy only
// while they are on one of TODAY's open tickets.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { busyStaffIdsToday } from '../src/queue/queueLogic.js'

const TODAY = '2026-12-24'

test("a crew member on one of today's open tickets is busy", () => {
  const ids = busyStaffIdsToday([{ staff_id: 'a', booking_status: 'in_progress', queue_date: TODAY }], TODAY)
  assert.deepEqual([...ids], ['a'])
})

test('a ticket left open on an earlier day does not keep its crew busy today', () => {
  const ids = busyStaffIdsToday([{ staff_id: 'a', booking_status: 'in_progress', queue_date: '2026-12-18' }], TODAY)
  assert.deepEqual([...ids], [])
})

test('a finished or cancelled ticket never makes anyone busy', () => {
  const ids = busyStaffIdsToday([
    { staff_id: 'a', booking_status: 'completed', queue_date: TODAY },
    { staff_id: 'b', booking_status: 'cancelled', queue_date: TODAY },
  ], TODAY)
  assert.deepEqual([...ids], [])
})

test('a ticket with no queue date still counts (cannot tell its day, so stay safe)', () => {
  const ids = busyStaffIdsToday([{ staff_id: 'a', booking_status: 'waiting', queue_date: null }], TODAY)
  assert.deepEqual([...ids], ['a'])
})
