// Live journey: every floor status on the owner's car, and who hears about it. Reversible: no sale, no clock-in.
//
//   E2E_JOURNEY=1 npm run e2e:local -- e2e/live/status-notices --project=desktop-1440 --workers=1
//
// Owner, 28 Dec 2026: "ensure busybee sms is working on my number on all status and even the voice should work
// with the real script and push notifs and with the correct and complete notifications for all users are correct
// and rbac". This proves, on the real system (Bacoor):
//   Car wash  1. Team Lead queues the owner's car (Premium Car Wash) → "waiting".
//             2. Branch Admin's POS screen is open with the announcer on (the counter tablet). The Team Lead's
//                sign-in moves the car to in progress → final checking → for payment (/api/booking-status; the
//                screen would ask for clocked-in crew, which feeds payroll). The counter speaker says
//                "<car>, plate …, is ready for payment." with the script buildPaymentAnnouncement() makes.
//             3. Branch Admin: POS → Return to Queue (back to final checking). Team Lead cancels the ticket.
//   Detailing 4. Team Lead: Maintenance → Car arrived → waiting → in progress → final checking, then the Team Lead
//                cancels it on the detailing board (D-060).
//   Checks    every customer text went to the owner's number and BusyBee accepted it; every staff bell went to
//             exactly the people the routing rules name (role, branch), each landing on a page their role may open;
//             no crew, Marketing, Customer Rep, Video or Investor account hears about every car; detailers hear
//             about detailing only. Results: <gallery>/journeys/<run>-notices.json.
//
// Real texts go only to E2E_CUSTOMER_PHONE (.env.local). The owner's customer record has no login, so it gets
// texts, not app notices (D-045). "Done" (completed) needs a real sale: e2e/live/full-visit.spec.js, owner's yes.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { demoSession } from '../fixtures/live.js'
import { personas } from '../lib/personas.js'
import { liveAccountFor } from '../lib/liveAccounts.js'
import { galleryDir } from '../lib/inspect.js'
import { normalizePlate } from '../../src/lib/customerAuth.js'
import { buildPaymentAnnouncement } from '../../src/lib/paymentAnnouncement.js'
import { NOTIFY_EVENTS, bookingOpsEvent, planStaffRecipients } from '../../src/lib/notifyRouting.js'
import { opsRouteKeyFromPath } from '../../src/auth/authRedirect.js'
import { allowRoute } from '../../src/auth/permissions.js'
import { DetailingBoardPage } from '../pages/DetailingBoardPage.js'
import { QueuePage } from '../pages/QueuePage.js'
import { PosPage } from '../pages/PosPage.js'
import {
  activeStaff, booking, bookingsSince, hasLogin, inboxByTagPrefix, maintenanceSchedulesForPhone, phoneKey, salesForBooking, smsFor,
} from '../lib/verify.js'

const PHONE = process.env.E2E_CUSTOMER_PHONE
const PLATE = normalizePlate(process.env.E2E_CUSTOMER_PLATE || '')
const PLATE_RE = new RegExp(PLATE.replace(/^([A-Z]+)(\d+)$/, '$1\\s?$2'))
const BRANCH = 'bacoor'
const SERVICE = 'Premium Car Wash'
const RUN = `E2E-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
const SINCE = new Date(Date.now() - 60_000).toISOString()
const P = Object.fromEntries(personas({ perBranch: true }).map((p) => [p.id, p]))
const STATE = path.join('e2e', '.output', 'status-notices-state.json')
const OPEN = (b) => !['cancelled', 'completed', 'no_show'].includes(b.status)
const plateKey = (p) => String(p || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
const shot = (page, name) => page.screenshot({ path: path.join(galleryDir(), 'journeys', `${RUN}-notices-${name}.png`), fullPage: true })
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')) } catch { return {} } }
const writeState = (patch) => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ ...readState(), ...patch }, null, 2)) }

async function eventually(read, ok, ms = 30_000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) { await new Promise((r) => setTimeout(r, 1500)); v = await read() }
  return v
}

const timings = {} // per ticket: { [bookingId]: { [status]: ms } }, so one ticket never shows another's times
/** The server's status endpoint, as the Team Lead's screen calls it. It answers after the text and bells are sent. */
async function moveStatus(page, session, bookingId, status, extra = {}) {
  const t0 = Date.now()
  const r = await page.request.post('/api/booking-status', {
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    data: { booking_id: bookingId, status, ...extra },
    timeout: 60_000,
  })
  timings[bookingId] = { ...timings[bookingId], [status]: Date.now() - t0 }
  expect(r.status(), `${status}: ${(await r.text()).slice(0, 200)}`).toBe(200)
}

/** The texts for one ticket, one per status reached, each accepted by BusyBee and sent to the owner's number. */
async function expectTexts(bookingId, statuses) {
  const rows = await eventually(() => smsFor(bookingId), (r) => r.filter((x) => x.event_type === 'booking_status').length >= statuses.length, 45_000)
  const status = rows.filter((r) => r.event_type === 'booking_status')
  expect(status.length, `one text per status (${statuses.join(', ')})`).toBe(statuses.length)
  for (const r of status) {
    expect(r.status, `BusyBee accepted "${String(r.message).slice(0, 40)}…" (${String(r.provider_response || '').slice(0, 120)})`).toBe('sent')
    expect(phoneKey(r.phone), "sent to the owner's number only").toBe(phoneKey(PHONE))
    expect(String(r.message || '').length, 'a real message').toBeGreaterThan(20)
  }
  return status.map((r) => ({ status: r.status, text: r.message, at: r.created_at }))
}

/** Staff bells for one ticket and status: exactly the people the rules name, each on a page their role may open. */
function expectStaffBell({ staff, rows, bookingId, status, detailing, customerId }) {
  const rule = NOTIFY_EVENTS[bookingOpsEvent(status)]
  const roles = detailing ? rule.roles : rule.roles.filter((r) => r !== 'detailer')
  const want = planStaffRecipients(staff, { ...rule, roles, branch: BRANCH, excludeId: customerId }).map((r) => `${r.id} ${r.url}`).sort()
  const mine = rows.filter((r) => r.tag === `ops-booking-${bookingId}-${status}`)
  // A status reached twice (Return to Queue puts the car back at final check) rings twice: compare the people.
  expect([...new Set(mine.map((r) => `${r.user_id} ${r.url}`))].sort(), `${status}: the bell reached exactly the people the rules name`).toEqual(want)
  const byId = new Map(staff.map((p) => [p.id, p]))
  const tally = {}
  for (const r of mine) {
    const p = byId.get(r.user_id)
    tally[p.role] = (tally[p.role] || 0) + 1
    const key = opsRouteKeyFromPath(String(r.url).split('?')[0])
    expect(key && allowRoute(p, key), `${p.role} ${p.full_name} may open ${r.url}`).toBeTruthy()
    if (!['BossMich', 'assistant_super_admin', 'operations_lead', 'marketing'].includes(p.role)) {
      const branches = new Set([p.branch_slug, ...(p.branch_slugs || [])])
      expect(branches.has(BRANCH), `${p.role} ${p.full_name} works at Bacoor`).toBe(true)
    }
    for (const never of ['staff', 'marketing', 'sales', 'video_editor', 'investor', 'customer']) expect(p.role, `${never} gets no floor bell`).not.toBe(never)
    if (!detailing) expect(p.role, 'detailers hear about detailing only').not.toBe('detailer')
  }
  return { title: mine[0]?.title, body: mine[0]?.body, rings: mine.length, people: want.length, byRole: tally }
}

test.describe('every status, every notice (live, Bacoor, reversible) @journey @desktop-only', () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.skip(!PHONE || !PLATE, 'needs E2E_CUSTOMER_PHONE and E2E_CUSTOMER_PLATE (.env.local)')
  test.describe.configure({ mode: 'default' })

  test.describe('Team Lead, car wash', () => {
    test.use({ profile: P['tl-bacoor'].profile, persona: P['tl-bacoor'] })

    test('queues the car; moves it to payment while the counter speaker listens @p:tl-bacoor', async ({ page, backend, browser, baseURL }) => {
      test.setTimeout(240_000)
      fs.rmSync(STATE, { force: true })
      const sixHours = new Date(Date.now() - 6 * 3600_000).toISOString()
      const open = (await bookingsSince({ plate: PLATE, branch: BRANCH, sinceIso: sixHours })).filter(OPEN)
      expect(open, 'no open ticket on the test car at Bacoor').toEqual([])
      writeState({ run: RUN, tl: backend.session.user.id })

      const queue = new QueuePage(page)
      expect(await queue.intakeExisting(PLATE, { service: SERVICE })).toBe(SERVICE)
      const t = (await eventually(() => bookingsSince({ plate: PLATE, branch: BRANCH, sinceIso: SINCE }), (r) => r.some((b) => b.status === 'waiting' && b.created_by === backend.session.user.id)))
        .find((b) => b.status === 'waiting' && b.created_by === backend.session.user.id)
      expect(t, 'a waiting ticket').toBeTruthy()
      writeState({ wash: t.id, customerId: t.customer_id })
      await shot(page, '01-wash-queued')
      await expectTexts(t.id, ['waiting'])

      // The counter tablet: Branch Admin on POS, announcer on. Speech and audio are recorded, not played.
      const counter = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } })
      const adminSession = await demoSession(baseURL, liveAccountFor(P['admin-bacoor']))
      const authKey = `sb-${new URL(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL).hostname.split('.')[0]}-auth-token`
      await counter.addInitScript(({ key, session }) => {
        localStorage.setItem(key, JSON.stringify(session))
        localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
        localStorage.setItem('hakum.pos.announcer', '1')
        window.__spoken = []
        window.__clips = []
        if (window.speechSynthesis) window.speechSynthesis.speak = (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend?.(), 10) }
        window.HTMLMediaElement.prototype.play = function play() { window.__clips.push(String(this.src).slice(0, 20)); setTimeout(() => this.onended?.(), 10); return Promise.resolve() }
      }, { key: authKey, session: adminSession })
      const announce = []
      counter.on('response', (r) => { if (r.url().includes('/api/pos-announce')) announce.push({ status: r.status(), type: r.headers()['content-type'] || '' }) })
      const pos = await counter.newPage()
      await new PosPage(pos).open()
      await pos.waitForTimeout(3000) // the realtime channel subscribes after the first paint

      await moveStatus(page, backend.session, t.id, 'in_progress')
      await expectTexts(t.id, ['waiting', 'in_progress'])
      await moveStatus(page, backend.session, t.id, 'final_checking', { completion_outcome: 'no_issues' })
      await expectTexts(t.id, ['waiting', 'in_progress', 'final_checking'])
      await moveStatus(page, backend.session, t.id, 'for_payment')
      const texts = await expectTexts(t.id, ['waiting', 'in_progress', 'final_checking', 'for_payment'])
      const b = await booking(t.id)
      expect(b.status).toBe('for_payment')

      const script = buildPaymentAnnouncement({ make: b.vehicle_make, model: b.vehicle_model, plate: b.vehicle_plate })
      await expect.poll(() => pos.evaluate(() => window.__spoken.length + window.__clips.length), { timeout: 30_000, message: 'the counter speaker announced the car' }).toBeGreaterThan(0)
      const heard = await pos.evaluate(() => ({ spoken: window.__spoken, clips: window.__clips.length }))
      const ai = announce.some((a) => a.status === 200 && a.type.startsWith('audio/'))
      if (ai) expect(heard.clips, 'the AI voice clip was played').toBeGreaterThan(0)
      else expect(heard.spoken, 'the browser voice read the real script').toContain(script)
      await expect(pos.getByRole('button').filter({ hasText: PLATE_RE })).toHaveCount(1, { timeout: 30_000 })
      await pos.screenshot({ path: path.join(galleryDir(), 'journeys', `${RUN}-notices-02-counter-waiting-to-pay.png`), fullPage: true })
      await counter.close()
      writeState({ voice: { script, voice: ai ? 'AI clip (/api/pos-announce)' : 'browser voice', announce, heard }, washTexts: texts, washTimings: { ...timings[t.id] } })
      test.info().annotations.push({ type: 'voice', description: JSON.stringify({ script, ai, heard }) })
    })
  })

  test.describe('Branch Admin, car wash', () => {
    test.use({ profile: P['admin-bacoor'].profile, persona: P['admin-bacoor'] })

    test('POS → Return to Queue sends the car back to final check @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      const st = readState()
      test.skip(!st.wash || (await booking(st.wash))?.status !== 'for_payment', 'the test car is not waiting to pay')
      await new PosPage(page).open()
      await page.getByRole('button').filter({ hasText: PLATE_RE }).click({ timeout: 30_000 })
      await page.getByRole('button', { name: 'Return to Queue' }).click()
      expect((await eventually(() => booking(st.wash), (b) => b?.status === 'final_checking')).status).toBe('final_checking')
      await shot(page, '03-returned-to-queue')
      expect(await salesForBooking(st.wash), 'no sale').toEqual([])
    })
  })

  test.describe('Team Lead, clean-up and detailing', () => {
    test.use({ profile: P['tl-bacoor'].profile, persona: P['tl-bacoor'] })

    test('cancels the car wash ticket @p:tl-bacoor', async ({ page, backend }) => {
      const st = readState()
      const sixHours = new Date(Date.now() - 6 * 3600_000).toISOString()
      const open = (await bookingsSince({ plate: PLATE, branch: BRANCH, sinceIso: sixHours })).filter((b) => OPEN(b) && b.created_by === backend.session.user.id)
      test.skip(!open.length, 'nothing left open')
      const queue = new QueuePage(page)
      for (const t of open) await queue.cancelTicket(await queue.openTicket(t.id), `[E2E] ${RUN} automated notice test, not a real visit`)
      for (const t of open) expect((await eventually(() => booking(t.id), (b) => b?.status === 'cancelled')).status).toBe('cancelled')
      if (st.wash) expect(await salesForBooking(st.wash)).toEqual([])
    })

    test('detailing: Car arrived → in progress → final check, then the Team Lead cancels it (D-060) @p:tl-bacoor', async ({ page, backend }) => {
      test.setTimeout(180_000)
      const [schedule] = (await maintenanceSchedulesForPhone(PHONE)).filter((s) => s.branch_slug === BRANCH)
      test.skip(!schedule, "the owner's car is not enrolled for maintenance at Bacoor")
      const plate = plateKey(schedule.plate_number)
      const sixHours = new Date(Date.now() - 6 * 3600_000).toISOString()
      expect((await bookingsSince({ plate, branch: BRANCH, sinceIso: sixHours })).filter(OPEN), 'no open ticket on the maintenance car').toEqual([])
      const board = new DetailingBoardPage(page)
      await board.open()
      await board.arriveForMaintenance(schedule.plate_number)
      const t = (await eventually(() => bookingsSince({ plate, branch: BRANCH, sinceIso: SINCE }), (r) => r.some((b) => OPEN(b) && b.created_by === backend.session.user.id)))
        .find((b) => OPEN(b) && b.created_by === backend.session.user.id)
      expect(t?.status).toBe('waiting')
      writeState({ detail: t.id })
      await expectTexts(t.id, ['waiting'])
      await moveStatus(page, backend.session, t.id, 'in_progress')
      await expectTexts(t.id, ['waiting', 'in_progress'])
      await moveStatus(page, backend.session, t.id, 'final_checking', { completion_outcome: 'no_issues' })
      await expectTexts(t.id, ['waiting', 'in_progress', 'final_checking'])
      await board.cancelBooking(t.id, `[E2E] ${RUN} automated notice test, not a real visit`)
      expect((await eventually(() => booking(t.id), (b) => b?.status === 'cancelled')).status, 'a Team Lead can cancel a detailing booking (D-060)').toBe('cancelled')
      await shot(page, '04-detailing-cancelled')
      const texts = await expectTexts(t.id, ['waiting', 'in_progress', 'final_checking', 'cancelled'])
      writeState({ detailTexts: texts, detailTimings: { ...timings[t.id] } })
      expect(await salesForBooking(t.id)).toEqual([])
    })
  })

  test.describe('Owner reads the results', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })

    test('every staff bell went to the right people, on pages they may open; the customer got texts @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- read-only checks
      const st = readState()
      test.skip(!st.wash, 'the car wash part did not run')
      const staff = await activeStaff()
      const report = { run: st.run, voice: st.voice, wash: {}, detailing: {} }
      const wash = await inboxByTagPrefix(`ops-booking-${st.wash}-`)
      for (const status of ['waiting', 'in_progress', 'final_checking', 'for_payment']) {
        report.wash[status] = expectStaffBell({ staff, rows: wash, bookingId: st.wash, status, detailing: false, customerId: st.customerId })
      }
      // A Team Lead cancelling a queued car tells no one (D-037, decided 28 Dec): the customer is at the counter.
      expect(wash.filter((r) => r.tag.endsWith('-cancelled')), 'a queue cancel rings no bell (D-037)').toEqual([])
      expect((await smsFor(st.wash)).filter((r) => /cancel/i.test(r.message || '')), 'and sends no text (D-037)').toEqual([])
      report.wash.cancelled = 'silent by decision (D-037): no text, no bell; recorded in the audit log'
      report.timingsMs = { wash: st.washTimings, detailing: st.detailTimings }
      report.wash.texts = (await smsFor(st.wash)).map((r) => ({ type: r.event_type, status: r.status, text: r.message }))
      if (st.detail) {
        const det = await inboxByTagPrefix(`ops-booking-${st.detail}-`)
        for (const status of ['waiting', 'in_progress', 'final_checking', 'cancelled']) {
          report.detailing[status] = expectStaffBell({ staff, rows: det, bookingId: st.detail, status, detailing: true, customerId: st.customerId })
        }
        report.detailing.texts = (await smsFor(st.detail)).map((r) => ({ type: r.event_type, status: r.status, text: r.message }))
      }
      // The customer's own app notices: only when their record has a login (the owner's has none, D-045).
      const login = await hasLogin(st.customerId)
      const mine = await inboxByTagPrefix(`booking-${st.wash}-`)
      report.customerApp = login ? mine.map((r) => `${r.title} → ${r.url}`) : 'no login on this customer record: texts only (D-045)'
      if (login) expect(mine.length, 'one app notice per status').toBeGreaterThanOrEqual(4)
      else expect(mine, 'no app notice for a customer without a login').toEqual([])
      const out = path.join(galleryDir(), 'journeys', `${st.run}-notices.json`)
      fs.writeFileSync(out, JSON.stringify(report, null, 2))
      test.info().annotations.push({ type: 'report', description: out })
    })
  })
})
