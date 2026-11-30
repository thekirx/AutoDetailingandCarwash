import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  averageWaitingMinutes,
  formatDaylightDuration,
  groupDaylightQueue,
  longestWaitingMinutes,
  queueSummary,
} from '../src/queue/daylightPresentation.js'

// These guard visible grouping and truthful time/count labels, not stored status rules.
describe('Daylight queue presentation', () => {
  it('groups final check first without duplicating a visit, and keeps every loaded lane', () => {
    const rows = ['waiting', 'in_progress', 'final_checking', 'redo', 'for_payment', 'completed', 'cancelled'].map((status, i) => ({ booking_id: String(i), status }))
    const groups = groupDaylightQueue([...rows, rows[0]], true)
    assert.deepEqual(groups.map(g => g.key), ['your_move', 'waiting', 'in_progress', 'redo', 'for_payment', 'completed', 'cancelled'])
    assert.equal(groups.flatMap(g => g.tickets).length, rows.length)
    assert.deepEqual(groupDaylightQueue(rows, false).map(g => g.key), ['waiting', 'in_progress', 'final_checking', 'redo', 'for_payment', 'completed', 'cancelled'])
    assert.equal(rows[2].status, 'final_checking')
  })
  it('orders a lane by queue number so the first arrival is first', () => {
    const groups = groupDaylightQueue([
      { booking_id: 'late', status: 'waiting', queue_number: 8, waiting_at: '2026-10-28T02:00:00Z' },
      { booking_id: 'first', status: 'waiting', queue_number: 2, waiting_at: '2026-10-28T01:00:00Z' },
      { booking_id: 'mid', status: 'waiting', queue_number: 5, waiting_at: '2026-10-28T01:30:00Z' },
    ], false)
    assert.deepEqual(groups[0].tickets.map(t => t.booking_id), ['first', 'mid', 'late'])
  })
  it('marks an unavailable payment count as unknown instead of inventing zero', () => {
    const rows = [{ status: 'waiting' }, { status: 'final_checking' }]
    assert.deepEqual(queueSummary(rows, ['waiting', 'in_progress', 'final_checking', 'redo']).map(s => s.value), [1, 0, 1, null])
    assert.equal(queueSummary([], ['for_payment'])[3].value, 0)
  })
  it('formats minute, hour, and day durations without hiding waits over 24 hours', () => {
    assert.equal(formatDaylightDuration(12), '12 min')
    assert.equal(formatDaylightDuration(73), '1h 13m')
    assert.equal(formatDaylightDuration(1441), '1d')
    assert.equal(formatDaylightDuration(84883), '58d 22h')
    for (const n of [null, undefined, NaN, -1]) assert.equal(formatDaylightDuration(n), '—')
  })
  it('averages every car waiting now plus cars started today, one sample per visit', async () => {
    const { averageWaitingStats, groupWaitVisits } = await import('../src/queue/daylightPresentation.js')
    const now = new Date('2026-10-12T04:00:00Z').getTime()
    const ticket = minutes => ({ status: 'waiting', waiting_at: new Date(now - minutes * 60000).toISOString() })
    assert.equal(longestWaitingMinutes([ticket(4), ticket(12)], now), 12)
    assert.equal(formatDaylightDuration(longestWaitingMinutes([ticket(12), ticket(84883)], now)), '58d 22h')
    assert.equal(longestWaitingMinutes([], now), null)
    // Every car waiting now counts, whatever day it arrived.
    assert.equal(averageWaitingMinutes([ticket(10), ticket(20), ticket(3000)], now), 1010)
    assert.equal(averageWaitingMinutes([ticket(84883)], now), 84883)

    // A started car counts on the Manila day it started, even if it's already finished.
    const started = (waitingAt, startedAt, status = 'completed') => ({ status, waiting_at: waitingAt, in_progress_at: startedAt })
    assert.equal(averageWaitingMinutes([started('2026-10-11T15:00:00Z', '2026-10-11T16:30:00Z')], now), 90)
    assert.equal(averageWaitingMinutes([started('2026-10-11T15:00:00Z', '2026-10-11T15:30:00Z')], now), null)

    // A car sent back to Waiting is waiting again. Once one service starts, the whole visit has started.
    assert.equal(averageWaitingMinutes([{ ...ticket(40), in_progress_at: new Date(now - 30 * 60000).toISOString() }], now), 40)
    assert.equal(
      averageWaitingMinutes(
        [
          { ...ticket(40), booking_id: 'p1', visit_group_id: 'vg-p' },
          { booking_id: 'p2', visit_group_id: 'vg-p', status: 'in_progress', waiting_at: new Date(now - 40 * 60000).toISOString(), in_progress_at: new Date(now - 10 * 60000).toISOString() },
        ],
        now,
      ),
      30,
    )

    // Car waiting across Manila midnight (23:50 Nov 29 -> 00:15 Nov 30) still counts cleanly as 25 min.
    const pastMidnightNow = new Date('2026-11-29T16:15:00Z').getTime() // 00:15 PHT Nov 30
    const midnightWaiter = { booking_id: 'm1', status: 'waiting', waiting_at: '2026-11-29T15:50:00Z' } // 23:50 PHT Nov 29
    assert.equal(averageWaitingMinutes([midnightWaiter], pastMidnightNow), 25)

    // Multi-line visit_group_id collapses to 1 wait sample; 0/1/3 cars match Floor Insight & Queue.
    const multiLine = [
      { booking_id: 'b1', visit_group_id: 'vg-1', status: 'waiting', waiting_at: new Date(now - 10 * 60000).toISOString() },
      { booking_id: 'b2', visit_group_id: 'vg-1', status: 'waiting', waiting_at: new Date(now - 10 * 60000).toISOString() },
      { booking_id: 'b3', status: 'in_progress', waiting_at: new Date(now - 30 * 60000).toISOString(), in_progress_at: new Date(now - 10 * 60000).toISOString() },
    ]
    assert.equal(groupWaitVisits(multiLine).length, 2)
    assert.deepEqual(averageWaitingStats(multiLine, now), { minutes: 15, sampleCount: 2 })
    assert.deepEqual(averageWaitingStats([], now), { minutes: null, sampleCount: 0 })
  })
})
