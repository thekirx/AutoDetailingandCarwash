// Unit tests for small src/lib modules that had none (31 Dec scan): branch opening hours, the time-clock card,
// the public inquiry client and event slugs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { branchHoursStatus, minutesFromTime, isoToDayOfWeek, dayOfWeekToIso } from '../src/lib/branchHours.js'
import { describeClock, myWeek } from '../src/lib/daylightClock.js'
import { postPublicInquiry } from '../src/lib/publicInquiryClient.js'
import { slugifyEventTitle } from '../src/lib/planningPart6Events.js'

// 2026-12-30 is a Wednesday (getDay 3). Local clock times; the module reads the visitor's clock.
const at = (hh, mm = 0, day = 30) => new Date(2026, 11, day, hh, mm)
const week = (rows) => ({ hours: rows })
const open = (day, opens_at, closes_at) => ({ day_of_week: day, opens_at, closes_at, is_closed: false })
const closed = (day) => ({ day_of_week: day, is_closed: true })

test('minutesFromTime reads HH:MM and rejects nonsense', () => {
  assert.equal(minutesFromTime('08:30:00'), 510)
  assert.equal(minutesFromTime('7:05'), 425)
  assert.equal(minutesFromTime('24:00'), null)
  assert.equal(minutesFromTime('noon'), null)
  assert.equal(minutesFromTime(null), null)
})

test('ISO weekday and table weekday convert both ways (Sunday is the odd one)', () => {
  assert.equal(isoToDayOfWeek(7), 0)
  assert.equal(isoToDayOfWeek(1), 1)
  assert.equal(dayOfWeekToIso(0), 7)
  assert.equal(dayOfWeekToIso(6), 6)
})

test('no hours rows means unknown, never "closed"', () => {
  assert.deepEqual(branchHoursStatus({ hours: [] }, at(10)), { state: 'unknown', label: '' })
  assert.deepEqual(branchHoursStatus({}, at(10)), { state: 'unknown', label: '' })
})

test('open during the day, closed before opening says when it opens', () => {
  const b = week([open(3, '08:00:00', '18:00:00')])
  assert.equal(branchHoursStatus(b, at(10)).state, 'open')
  assert.equal(branchHoursStatus(b, at(10)).closesAt, '18:00:00')
  const early = branchHoursStatus(b, at(7))
  assert.equal(early.state, 'closed')
  assert.equal(early.opensAt, '08:00:00')
  assert.match(early.label, /^Opens /)
})

test('after closing it points to the next trading day, skipping a closed day', () => {
  const b = week([open(3, '08:00:00', '18:00:00'), closed(4), open(5, '09:00:00', '17:00:00')])
  const s = branchHoursStatus(b, at(19))
  assert.equal(s.state, 'closed')
  assert.equal(s.opensAt, '09:00:00')
  assert.match(s.label, /^Opens Friday /)
})

test('the next day is called "tomorrow"', () => {
  const b = week([open(3, '08:00:00', '18:00:00'), open(4, '08:00:00', '18:00:00')])
  assert.match(branchHoursStatus(b, at(19)).label, /^Opens tomorrow /)
})

test('an overnight shift is still open in the small hours of the next day', () => {
  // Tuesday 18:00 -> 02:00; it is Wednesday 01:30.
  const b = week([open(2, '18:00:00', '02:00:00'), closed(3)])
  const s = branchHoursStatus(b, at(1, 30))
  assert.equal(s.state, 'open')
  assert.equal(s.closesAt, '02:00:00')
  assert.equal(branchHoursStatus(b, at(2, 30)).state, 'closed')
})

test('every day closed says Closed', () => {
  const b = week([0, 1, 2, 3, 4, 5, 6].map(closed))
  assert.deepEqual(branchHoursStatus(b, at(12)), { state: 'closed', label: 'Closed' })
})

test('the clock card leads with clock in, then clock out, then nothing', () => {
  assert.equal(describeClock(null).primary, 'in')
  assert.equal(describeClock(null).state, 'out')
  const inNow = describeClock({ status: 'late', checked_in_at: '2026-12-31T00:15:00Z' })
  assert.deepEqual([inNow.state, inNow.primary, inNow.status], ['in', 'out', 'Late'])
  const done = describeClock({ status: 'present', checked_in_at: '2026-12-31T00:00:00Z', checked_out_at: '2026-12-31T09:00:00Z' })
  assert.deepEqual([done.state, done.primary, done.status], ['done', null, 'On time'])
  assert.equal(describeClock({ status: 'absent' }).state, 'absent')
})

test('myWeek shows only this person\'s days and leaves gaps empty', () => {
  const rows = [
    { staff_id: 'a', attendance_date: '2026-12-28', status: 'present' },
    { staff_id: 'b', attendance_date: '2026-12-29', status: 'late' },
    { staff_id: 'a', attendance_date: '2026-12-30', status: 'absent' },
  ]
  assert.deepEqual(myWeek(rows, ['2026-12-28', '2026-12-29', '2026-12-30'], 'a'), [
    { date: '2026-12-28', day: 'Mon', status: 'present' },
    { date: '2026-12-29', day: 'Tue', status: null },
    { date: '2026-12-30', day: 'Wed', status: 'absent' },
  ])
  assert.deepEqual(myWeek(rows, ['2026-12-28'], null), [])
})

test('public inquiry sends the anti-spam fields and shows the server\'s error', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return calls.length === 1
      ? { ok: true, json: async () => ({ ok: true, id: 'inq-1' }) }
      : { ok: false, json: async () => ({ error: 'Phone number looks wrong.' }) }
  })
  assert.deepEqual(await postPublicInquiry('contact', { name: 'Ana' }, { openedAt: 123, honeypot: '' }), { ok: true, id: 'inq-1' })
  assert.equal(calls[0].url, '/api/public-inquiry?operation=contact')
  assert.deepEqual(calls[0].body, { name: 'Ana', form_opened_at: 123, company_website: '' })
  await assert.rejects(postPublicInquiry('contact', {}, null), /Phone number looks wrong\./)
  assert.deepEqual(calls[1].body, { form_opened_at: 0, company_website: '' })
})

test('event slugs are short, safe and unique per event id', () => {
  assert.equal(slugifyEventTitle('Hakum Car Meet: Cavite 2027!', 'ab12-cd34-ef56'), 'hakum-car-meet-cavite-2027-ab12cd34')
  assert.equal(slugifyEventTitle('', ''), 'event')
  assert.equal(slugifyEventTitle('***'), 'event')
  assert.ok(slugifyEventTitle('x'.repeat(80)).length <= 48)
})
