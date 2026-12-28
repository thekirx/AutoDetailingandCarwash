// Live journey: the owner's paint-maintenance car comes back to the shop, on the real system.
//
//   E2E_JOURNEY=1 npm run e2e:local -- e2e/live/maintenance-visit --project=desktop-1440 --workers=1
//
//   1. Bacoor Team Lead, detailing board → Maintenance → search the plate → "Car arrived · Start intake"
//      → one waiting Paint Maintenance ticket on the owner, told once by SMS (to the owner's own number).
//   2. The same Team Lead's sign-in moves it to "in progress" and "final checking" through the server's
//      status endpoint (/api/booking-status): one SMS each. The screen would first ask for clocked-in crew,
//      which would put a real attendance day into payroll, so that screen step stays on the mocked backend.
//   3. The Owner cancels it on the screen with an "[E2E] <run id>" reason (only Super Admin may cancel a detailing
//      booking on screen; a Team Lead cannot, D-060). No sale, nothing deleted, and the maintenance schedule is
//      untouched (only a released visit restarts its clock). Also cleans up a ticket an earlier failed run left.
//
// The schedule is found by the owner's phone (E2E_CUSTOMER_PHONE, .env.local), so no plate is written here.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { DetailingBoardPage } from '../pages/DetailingBoardPage.js'
import { booking, bookingsSince, maintenanceSchedule, maintenanceSchedulesForPhone, phoneKey, salesForBooking, serviceById, smsFor } from '../lib/verify.js'

const PHONE = process.env.E2E_CUSTOMER_PHONE
const RUN = `E2E-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
const SINCE = new Date(Date.now() - 60_000).toISOString()
const ALL = personas({ perBranch: true })
const TL = ALL.find((p) => p.id === 'tl-bacoor')
const BOSS = ALL.find((p) => p.id === 'boss')
/** The Bacoor TL's user id, from the session the QA sign-in cached in .auth/ (git-ignored); null if never signed in. */
const tlUserId = () => {
  try { return JSON.parse(fs.readFileSync(path.join('.auth', `${process.env.E2E_TARGET || 'local'}-tl.json`), 'utf8')).user.id } catch { return null }
}

async function eventually(read, ok, ms = 30_000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) { await new Promise((r) => setTimeout(r, 1500)); v = await read() }
  return v
}
const plateKey = (p) => String(p || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()

test.describe('maintenance visit (live, Bacoor) @journey @desktop-only', () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.skip(!PHONE, 'set E2E_CUSTOMER_PHONE in .env.local')
  test.describe.configure({ mode: 'default' })
  let schedule = null
  let before = null
  const mine = async () => {
    const list = (await maintenanceSchedulesForPhone(PHONE)).filter((s) => s.branch_slug === 'bacoor')
    expect(list.length, "the owner's car is enrolled at Bacoor").toBeGreaterThan(0)
    return list[0]
  }
  const ticket = async (tlUserId) =>
    (await bookingsSince({ plate: plateKey(schedule.plate_number), branch: 'bacoor', sinceIso: SINCE }))
      .find((b) => b.created_by === tlUserId || b.team_lead_id === tlUserId)

  test.describe('Team Lead', () => {
  test.use({ profile: TL.profile, persona: TL })

  test('Arrive: one waiting ticket on the owner, told once by SMS @p:tl-bacoor', async ({ page, backend }) => {
    schedule = await mine()
    before = await maintenanceSchedule(schedule.id)
    const board = new DetailingBoardPage(page)
    await board.open()
    await board.arriveForMaintenance(schedule.plate_number)
    const t = await eventually(() => ticket(backend.session.user.id), Boolean)
    expect(t, 'ticket saved').toBeTruthy()
    expect(t.status).toBe('waiting')
    expect(phoneKey(t.customer_phone), "ticket carries the owner's phone").toBe(phoneKey(PHONE))
    const svc = await serviceById((await booking(t.id)).service_id)
    expect(svc.is_active && !svc.is_archived, `booked on a service on sale, not the retired one (got ${svc.slug})`).toBe(true)
    const sms = await eventually(() => smsFor(t.id), (r) => r.length >= 1)
    expect(sms, 'exactly one SMS for "waiting"').toHaveLength(1)
    expect(sms[0].status, `BusyBee accepted it (${String(sms[0].provider_response || '').slice(0, 120)})`).toBe('sent')
    expect(phoneKey(sms[0].phone), "sent to the owner's number only").toBe(phoneKey(PHONE))
  })

  test('in progress, then final checking: one SMS each @p:tl-bacoor', async ({ page, backend }) => {
    test.skip(!schedule, 'Arrive did not run')
    const t = await ticket(backend.session.user.id)
    test.skip(!t || t.status !== 'waiting', 'no waiting ticket from the Arrive step')
    const move = async (status, extra = {}) => {
      const r = await page.request.post('/api/booking-status', {
        headers: { Authorization: `Bearer ${backend.session.access_token}`, 'Content-Type': 'application/json' },
        data: { booking_id: t.id, status, ...extra },
      })
      expect(r.status(), `${status}: ${(await r.text()).slice(0, 200)}`).toBe(200)
    }
    await move('in_progress')
    let sms = await eventually(() => smsFor(t.id), (r) => r.length >= 2)
    expect(sms.map((s) => s.status)).toEqual(['sent', 'sent'])
    await move('final_checking', { completion_outcome: 'no_issues' })
    sms = await eventually(() => smsFor(t.id), (r) => r.length >= 3)
    expect(sms.map((s) => s.status), 'waiting, in progress, final checking').toEqual(['sent', 'sent', 'sent'])
    expect(sms.every((s) => phoneKey(s.phone) === phoneKey(PHONE))).toBe(true)
    expect((await booking(t.id)).status).toBe('final_checking')
  })

  })

  test.describe('Owner', () => {
  test.use({ profile: BOSS.profile, persona: BOSS })

  test('cancels it on the screen; no sale; the schedule is untouched @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars
    schedule ||= await mine()
    before ||= await maintenanceSchedule(schedule.id)
    const tl = tlUserId()
    test.skip(!tl, 'the Team Lead never signed in, so it made no ticket')
    const sixHoursAgo = new Date(Date.now() - 6 * 3600_000).toISOString()
    const open = (await bookingsSince({ plate: plateKey(schedule.plate_number), branch: 'bacoor', sinceIso: sixHoursAgo }))
      .filter((b) => !['cancelled', 'completed', 'no_show'].includes(b.status) && b.created_by === tl)
    test.skip(!open.length, 'nothing to cancel')
    const board = new DetailingBoardPage(page)
    for (const t of open) await board.cancelBooking(t.id, `[E2E] ${RUN} automated maintenance test visit, not a real visit`)
    const b = await eventually(() => booking(open[0].id), (row) => row?.status === 'cancelled')
    expect(b.status).toBe('cancelled')
    expect(b.cancellation_reason).toContain(RUN)
    expect(await salesForBooking(b.id)).toEqual([])
    const after = await maintenanceSchedule(schedule.id)
    for (const k of ['status', 'next_due_at', 'last_maintenance_at', 'coated_at', 'booking_id']) expect(after[k], k).toEqual(before[k])
    const sms = await smsFor(b.id)
    test.info().annotations.push({ type: 'note', description: `SMS rows after cancel: ${sms.length} (a detailing cancel tells the customer; a carwash TL cancel does not, D-037)` })
  })
  })
})
