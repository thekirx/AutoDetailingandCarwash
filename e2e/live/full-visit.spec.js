// Live journey, with the owner's go-ahead (24 Dec 2026): ONE complete paid carwash visit on the owner's test car.
//
//   E2E_JOURNEY=1 npm run e2e:local -- e2e/live/full-visit --project=desktop-1440 --workers=1
//
// Unlike the other live journeys this one is NOT reversible, by design:
//   - Branch Admin clocks the test crew member (Crew One, Bacoor) in through Attendance → Override (the app's own
//     manager path; saved with source "admin" and who marked it; no faked location);
//   - Team Lead queues the car (Premium Car Wash), assigns Crew One, starts, final check, sends to payment;
//   - Branch Admin takes cash at POS: a real ₱ sale on Bacoor's books (the app has no void, D-036), one loyalty stamp;
//   - Branch Admin opens today's Daily Sheet (read only, never saved or submitted) and sees the sale and Crew One's
//     suggested pay; then marks Crew One absent, so no pay is suggested for the test crew member.
// Guards: it refuses to run when Bacoor has real activity today (anyone else clocked in, or a sale that is not this
// test car's), so it never changes a real crew member's pay or a real cash count.
// Real SMS go only to E2E_CUSTOMER_PHONE (the owner's own number).
//
// 28 Dec 2026 (owner: "ensure busybee sms is working on my number on all status, the voice with the real script,
// push and the correct notifications for all users"), so the journey now also checks, live:
//   - the counter voice: a Branch Admin POS screen with the announcer on hears the car when the Team Lead sends it
//     to payment, with the script buildPaymentAnnouncement() makes (AI clip from /api/pos-announce, else the
//     browser voice);
//   - every notice: the customer's text and app notice for each status, the staff bell for each status going to
//     exactly the people the routing rules name (role, branch, a landing page they may open), Crew One's
//     "New car assigned";
//   - the void (D-036): the Branch Admin asks, the Owner approves, the sale leaves the books, the stamp is taken
//     back; POS Return to Queue, then the Team Lead cancels. Nothing paid is left on Bacoor's books.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { galleryDir } from '../lib/inspect.js'
import { normalizePlate } from '../../src/lib/customerAuth.js'
import { manilaTodayISO } from '../../src/lib/bookingLead.js'
import { formatAccounting, suggestSalaries } from '../../src/lib/dailySheet.js'
import { buildPaymentAnnouncement } from '../../src/lib/paymentAnnouncement.js'
import { NOTIFY_EVENTS, planStaffRecipients } from '../../src/lib/notifyRouting.js'
import { demoSession } from '../fixtures/live.js'
import { liveAccountFor } from '../lib/liveAccounts.js'
import { AttendancePage } from '../pages/AttendancePage.js'
import { QueuePage } from '../pages/QueuePage.js'
import { PosPage } from '../pages/PosPage.js'
import {
  assignmentsFor, attendanceAt, attendanceFor, booking, bookingsSince, compensationSettings, customerByPhone, customerStamps,
  dailySheetFor, handoffsFor, sale, salesAtBranchSince, salesForBooking, smsAll,
  activeStaff, hasLogin, inboxByTagPrefix, voidRequestsFor,
} from '../lib/verify.js'

const PHONE = process.env.E2E_CUSTOMER_PHONE
const PLATE = normalizePlate(process.env.E2E_CUSTOMER_PLATE || '')
const PLATE_RE = new RegExp(PLATE.replace(/^([A-Z]+)(\d+)$/, '$1\\s?$2'))
const BRANCH = 'bacoor'
const SERVICE = 'Premium Car Wash'
const CREW = 'Crew One'
const TODAY = manilaTodayISO()
const DAY_START = new Date(`${TODAY}T00:00:00+08:00`).toISOString()
const RUN = `E2E-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
const P = Object.fromEntries(personas({ perBranch: true }).map((p) => [p.id, p]))
const STATE = path.join('e2e', '.output', 'full-visit-state.json')
const shot = (page, name) => page.screenshot({ path: path.join(galleryDir(), 'journeys', `${RUN}-visit-${name}.png`), fullPage: true })
const phoneKeyOf = (v) => String(v || '').replace(/\D/g, '').slice(-10)
const sessionUserId = (id) => { try { return JSON.parse(fs.readFileSync(path.join('.auth', `${process.env.E2E_TARGET || 'local'}-${id}.json`), 'utf8')).user.id } catch { return null } }
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')) } catch { return {} } }
const writeState = (patch) => fs.writeFileSync(STATE, JSON.stringify({ ...readState(), ...patch }, null, 1))

async function eventually(read, ok, ms = 30_000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) { await new Promise((r) => setTimeout(r, 1500)); v = await read() }
  return v
}

const CREW_ID = sessionUserId('crew1')
const testCarTickets = async () => (await bookingsSince({ plate: PLATE, branch: BRANCH, sinceIso: DAY_START }))
/** Real activity at Bacoor today: anyone but the test crew clocked in, or a sale that is not on the test car. */
async function realActivityToday() {
  const ours = new Set((await testCarTickets()).map((b) => b.id))
  const others = (await attendanceAt(BRANCH, TODAY)).filter((a) => a.staff_id !== CREW_ID && ['present', 'late'].includes(a.status))
  const sales = (await salesAtBranchSince(BRANCH, DAY_START)).filter((s) => !ours.has(s.booking_id))
  return [...others.map((a) => `clocked in: ${a.staff_id}`), ...sales.map((s) => `sale ${s.id}`)]
}

test.describe('full paid visit (live, Bacoor, irreversible) @journey @desktop-only', () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.skip(!PHONE || !PLATE || !CREW_ID, 'needs E2E_CUSTOMER_PHONE, E2E_CUSTOMER_PLATE and a cached crew1 session')
  test.describe.configure({ mode: 'default' })

  test.describe('Branch Admin', () => {
    test.use({ profile: P['admin-bacoor'].profile, persona: P['admin-bacoor'] })

    test('clocks the test crew member in through Attendance → Override @p:admin-bacoor', async ({ page, backend }) => {
      const real = await realActivityToday()
      expect(real, 'Bacoor has no real activity today (else a test sale would change real pay / cash)').toEqual([])
      const open = (await testCarTickets()).filter((b) => !['cancelled', 'completed', 'no_show'].includes(b.status))
      expect(open, 'no open test-car ticket at Bacoor').toEqual([])
      const [c] = await customerByPhone(PHONE)
      fs.rmSync(STATE, { force: true }) // a fresh run never reuses an earlier run's ticket
      // The owner agreed to ONE paid visit. If today's is already on the books, re-runs only re-check it.
      const paid = []
      for (const t of (await testCarTickets()).filter((b) => b.status === 'completed')) {
        const [sl] = (await salesForBooking(t.id)).filter((x) => x.status === 'paid')
        if (sl) paid.push({ bookingId: t.id, saleId: sl.id, priceMinor: t.final_price_minor })
      }
      expect(paid.length, 'at most one paid test visit today').toBeLessThanOrEqual(1)
      writeState({ run: RUN, customerId: c.id, stampsBefore: await customerStamps(c.id), startedAt: new Date().toISOString(), ...(paid[0] ? { ...paid[0], alreadyPaid: true } : {}) })

      const att = new AttendancePage(page)
      await att.openRegister(CREW)
      await att.override(CREW, 'Clocked in')
      const row = await eventually(() => attendanceFor(CREW_ID, TODAY), (r) => ['present', 'late'].includes(r?.status))
      expect(['present', 'late']).toContain(row?.status)
      expect(row.source).toBe('admin')
      expect(row.marked_by, 'saved with who marked it').toBe(backend.session.user.id)
      expect(row.branch_slug).toBe(BRANCH)
      await shot(page, '01-crew-clocked-in')
    })
  })

  test.describe('Team Lead', () => {
    test.use({ profile: P['tl-bacoor'].profile, persona: P['tl-bacoor'] })

    test('queues the car, washes it with the clocked-in crew and sends it to payment; the counter speaker says it @p:tl-bacoor', async ({ page, backend, browser, baseURL }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(240_000)
      test.skip(Boolean(readState().alreadyPaid), "today's one paid test visit is already done")
      expect(['present', 'late'], 'Crew One is clocked in (step 1)').toContain((await attendanceFor(CREW_ID, TODAY))?.status)
      // The counter tablet: Branch Admin on POS, announcer on. Speech and audio are recorded, not played.
      const counter = await browser.newContext({ baseURL })
      const adminSession = await demoSession(baseURL, liveAccountFor(P['admin-bacoor']))
      const authKey = `sb-${new URL(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL).hostname.split('.')[0]}-auth-token`
      await counter.addInitScript(({ key, session }) => {
        localStorage.setItem(key, JSON.stringify(session))
        localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
        localStorage.setItem('hakum.pos.announcer', '1')
        window.__spoken = []
        window.__clips = []
        if (window.speechSynthesis) window.speechSynthesis.speak = (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend?.(), 10) }
        window.HTMLMediaElement.prototype.play = function play() { window.__clips.push(this.src); setTimeout(() => this.onended?.(), 10); return Promise.resolve() }
      }, { key: authKey, session: adminSession })
      const announce = []
      counter.on('response', (r) => { if (r.url().includes('/api/pos-announce')) announce.push({ status: r.status(), type: r.headers()['content-type'] || '' }) })
      const pos = await counter.newPage()
      await new PosPage(pos).open()
      const queue = new QueuePage(page)
      const picked = await queue.intakeExisting(PLATE, { service: SERVICE })
      expect(picked).toBe(SERVICE)
      const [t] = await eventually(testCarTickets, (rows) => rows.some((b) => b.status === 'waiting'))
      expect(t?.status).toBe('waiting')
      writeState({ bookingId: t.id, priceMinor: t.final_price_minor })
      const dialog = await queue.openTicket(t.id)
      await queue.washAndSendToPayment(dialog, CREW)
      await shot(page, '02-sent-to-payment')
      const b = await eventually(() => booking(t.id), (r) => r?.status === 'for_payment')
      expect(b.status).toBe('for_payment')
      const crew = await assignmentsFor(t.id)
      test.info().annotations.push({ type: 'crew', description: JSON.stringify(crew.map((r) => ({ staff: r.staff_id, status: r.status }))) })
      expect(crew.map((r) => r.staff_id), 'Crew One is on the ticket').toContain(CREW_ID)

      // The counter speaker: chime, then "<make> <model>, plate …, is ready for payment."
      const script = buildPaymentAnnouncement({ make: b.vehicle_make, model: b.vehicle_model, plate: b.vehicle_plate })
      await expect.poll(async () => pos.evaluate(() => window.__spoken.length + window.__clips.length), { timeout: 30_000, message: 'the counter speaker announced the car' }).toBeGreaterThan(0)
      const heard = await pos.evaluate(() => ({ spoken: window.__spoken, clips: window.__clips.length }))
      const ai = announce.find((a) => a.status === 200 && a.type.startsWith('audio/'))
      test.info().annotations.push({ type: 'voice', description: JSON.stringify({ script, ai: ai ? 'AI clip' : announce, heard }) })
      writeState({ voice: { script, ai: Boolean(ai), announce, heard } })
      if (ai) expect(heard.clips, 'the AI clip was played').toBeGreaterThan(0)
      else expect(heard.spoken, 'the browser voice read the real script').toContain(script)
      await pos.screenshot({ path: path.join(galleryDir(), 'journeys', `${RUN}-visit-02b-counter-announced.png`), fullPage: true })
      await counter.close()
    })
  })

  test.describe('Branch Admin at POS', () => {
    test.use({ profile: P['admin-bacoor'].profile, persona: P['admin-bacoor'] })

    test('takes cash at POS; one more stamp @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      const st = readState()
      test.skip(!st.bookingId || st.alreadyPaid, st.alreadyPaid ? 'already paid today' : 'no test ticket was sent to payment')
      expect((await booking(st.bookingId)).status).toBe('for_payment')
      const pos = new PosPage(page)
      await pos.open()
      const confirm = await pos.chargeCash(PLATE_RE, st.priceMinor / 100)
      await shot(page, '03-paid')
      test.info().annotations.push({ type: 'pos', description: confirm })

      const [s] = await eventually(() => salesForBooking(st.bookingId), (rows) => rows.length > 0)
      writeState({ saleId: s.id })
      expect(await eventually(() => customerStamps(st.customerId), (n) => n === st.stampsBefore + 1), 'one stamp more').toBe(st.stampsBefore + 1)
    })

    test('the paid visit is on the books: one cash sale, visit complete, crew times in order, customer told @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- read-only checks
      const st = readState()
      test.skip(!st.saleId, 'no test sale')
      const sales = await salesForBooking(st.bookingId)
      expect(sales, 'exactly one sale for the visit').toHaveLength(1)
      const full = await sale(st.saleId)
      test.info().annotations.push({ type: 'sale', description: `${full.id} ₱${full.total_minor / 100} ${full.payment_method} ${full.branch}` })
      expect(full.status).toBe('paid')
      expect(full.total_minor).toBe(st.priceMinor)
      expect(full.payment_method).toBe('cash')
      expect(full.branch).toBe(BRANCH)
      expect(full.sale_line_items.map((l) => l.line_total_minor).reduce((a, b) => a + b, 0), 'lines add up to the total').toBe(full.total_minor)
      expect((await booking(st.bookingId)).status).toBe('completed')
      expect((await handoffsFor(st.bookingId)).map((h) => h.status), 'POS hand-off closed').toEqual(['completed'])
      const [crew] = await assignmentsFor(st.bookingId)
      expect(crew.staff_id).toBe(CREW_ID)
      expect(new Date(crew.completed_at) >= new Date(crew.started_at), 'crew finished after starting (D-064)').toBe(true)

      const sms = await eventually(() => smsAll(st.bookingId), (rows) => rows.filter((r) => r.event_type === 'booking_status').length >= 5, 45_000)
      const status = sms.filter((r) => r.event_type === 'booking_status')
      test.info().annotations.push({ type: 'sms', description: JSON.stringify(sms.map((r) => ({ type: r.event_type, status: r.status, text: String(r.message || '').slice(0, 50) }))) })
      expect(status, 'queued, started, final check, ready to pay, done').toHaveLength(5)
      expect(status.filter((r) => r.status !== 'sent'), 'every text accepted by BusyBee').toEqual([])
      // D-066 (fixed 27 Dec): the old database rule that logged a never-sent "twilio" row is gone, so nothing else is logged.
      expect(sms.filter((r) => r.event_type !== 'booking_status').map((r) => `${r.event_type}/${r.provider}/${r.status}`)).toEqual([])
      expect(status.every((r) => phoneKeyOf(r.phone) === phoneKeyOf(PHONE)), 'every text went to the owner\'s number').toBe(true)
    })

    test('every status reached the right people: customer app notice, staff bell by role and branch, crew assignment @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- read-only checks
      const st = readState()
      test.skip(!st.saleId, 'no test sale')
      const steps = ['waiting', 'in_progress', 'final_checking', 'for_payment', 'completed']
      // Customer: one app notice per status (bell + push), when the owner's customer record has a login.
      if (await hasLogin(st.customerId)) {
        const mine = await inboxByTagPrefix(`booking-${st.bookingId}-`)
        test.info().annotations.push({ type: 'customer-inbox', description: JSON.stringify(mine.map((r) => `${r.tag.split('-').pop()}: ${r.title} → ${r.url}`)) })
        for (const step of steps) expect(mine.filter((r) => r.tag === `booking-${st.bookingId}-${step}` && r.user_id === st.customerId), `customer notice for ${step}`).toHaveLength(1)
        expect(mine.filter((r) => r.tag.endsWith('-for_payment'))[0].url).toBe('/account/queue')
      } else {
        test.info().annotations.push({ type: 'customer-inbox', description: 'the owner\'s customer record has no login: SMS only (D-045)' })
      }
      // Staff: each status goes to exactly the people the routing rules name, each with a page they may open.
      const staff = await activeStaff()
      const byId = new Map(staff.map((p) => [p.id, p]))
      const ops = await inboxByTagPrefix(`ops-booking-${st.bookingId}-`)
      const summary = {}
      for (const step of steps) {
        const event = step === 'for_payment' ? 'booking_payment' : 'booking_floor'
        const rule = { ...NOTIFY_EVENTS[event], roles: NOTIFY_EVENTS[event].roles.filter((r) => r !== 'detailer'), branch: BRANCH, excludeId: st.customerId }
        const want = planStaffRecipients(staff, rule).map((r) => `${r.id} ${r.url}`).sort()
        const got = ops.filter((r) => r.tag === `ops-booking-${st.bookingId}-${step}`).map((r) => `${r.user_id} ${r.url}`).sort()
        summary[step] = got.reduce((m, line) => { const role = byId.get(line.split(' ')[0])?.role || '?'; m[role] = (m[role] || 0) + 1; return m }, {})
        expect(got, `staff bell for ${step}: the people the rules name, each landing on a page they may open`).toEqual(want)
      }
      test.info().annotations.push({ type: 'staff-bell', description: JSON.stringify(summary) })
      // No crew member, Marketing or Customer Rep hears about every car; crew hear about their own.
      const roles = new Set(ops.map((r) => byId.get(r.user_id)?.role))
      for (const r of ['staff', 'marketing', 'sales', 'video_editor', 'investor']) expect(roles.has(r), `${r} gets no floor bell`).toBe(false)
      const assigned = await inboxByTagPrefix(`crew-${st.bookingId}`)
      expect(assigned.map((r) => r.user_id), 'Crew One was told "New car assigned"').toContain(CREW_ID)
      expect(assigned.find((r) => r.user_id === CREW_ID).url).toBe('/operations/my-tasks')
    })

    test("today's Daily Sheet shows the sale and Crew One's suggested pay; nothing is saved @p:admin-bacoor", async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      const st = readState()
      test.skip(!st.saleId, 'no test sale')
      await page.goto('/operations/pos?tab=sheet', { waitUntil: 'domcontentloaded' })
      const pay = page.getByRole('region', { name: 'Pay crew' })
      await expect(pay.getByText(CREW)).toBeVisible({ timeout: 30_000 })
      const line = (await pay.innerText()).replace(/\s+/g, ' ')
      test.info().annotations.push({ type: 'pay-crew', description: line.slice(0, 300) })
      // What the app's own pay rules give Crew One for today's sales (the test sale only: guard above).
      const att = await attendanceFor(CREW_ID, TODAY)
      const [want] = suggestSalaries({
        date: TODAY, branch: BRANCH, sales: [await sale(st.saleId)], rules: await compensationSettings(),
        attendance: [{ staff_id: CREW_ID, full_name: CREW, role: 'staff', status: att.status, checked_in_at: att.checked_in_at }],
      })
      test.info().annotations.push({ type: 'expected-pay', description: JSON.stringify(want) })
      expect(want.suggested_minor, 'the sale pays the crew something').toBeGreaterThan(0)
      expect(line, `Crew One suggested ${formatAccounting(want.suggested_minor)}`).toContain(`Suggested ${formatAccounting(want.suggested_minor)}`)
      await shot(page, '04-daily-sheet')
      await page.waitForTimeout(2500) // longer than the sheet's 1.5 s autosave: proves opening it saves nothing
      expect(await dailySheetFor(BRANCH, TODAY), 'no Daily Sheet saved by opening it').toBeUndefined()
    })

    test('asks to void the test sale with a reason (D-036) @p:admin-bacoor', async ({ page, backend }) => {
      const st = readState()
      test.skip(!st.saleId || st.alreadyPaid, 'no test sale from this run')
      await page.goto('/operations/pos?tab=dashboard', { waitUntil: 'domcontentloaded' })
      const row = page.getByRole('list', { name: 'Today’s paid sales' }).locator(`[data-sale-id="${st.saleId}"]`)
      await row.getByRole('button', { name: 'Ask to void' }).click({ timeout: 30_000 })
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Reason').fill(`[E2E] ${RUN} automated test visit, not a real sale`)
      await dialog.getByRole('button', { name: 'Ask to void' }).click()
      await expect(page.getByText('Void asked. The Owner or an assistant owner will approve it.')).toBeVisible({ timeout: 30_000 })
      await expect(row.getByText('Void asked · waiting for approval')).toBeVisible()
      await shot(page, '04b-void-asked')
      const [req] = await eventually(() => voidRequestsFor(st.saleId), (r) => r.length > 0)
      expect(req.status).toBe('pending')
      expect(req.requested_by).toBe(backend.session.user.id)
      expect((await sale(st.saleId)).status, 'asking alone changes nothing').toBe('paid')
    })
  })

  test.describe('Owner approves the void', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })

    test('approves; the sale leaves the books, the stamp comes back off, the car returns to For payment @p:boss', async ({ page, backend }) => {
      const st = readState()
      test.skip(!st.saleId || st.alreadyPaid, 'no test sale from this run')
      await page.goto('/operations/finance?tab=approvals', { waitUntil: 'domcontentloaded' })
      const waiting = page.getByRole('list', { name: 'Sale voids waiting' })
      await expect(waiting.getByText(`[E2E] ${RUN}`, { exact: false })).toBeVisible({ timeout: 30_000 })
      await shot(page, '04c-void-waiting')
      const item = waiting.getByRole('listitem').filter({ hasText: `[E2E] ${RUN}` })
      await item.getByRole('button', { name: 'Approve void' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Approve void' }).click()
      await expect(page.getByText(/^Sale voided\./)).toBeVisible({ timeout: 30_000 })
      await shot(page, '04d-void-approved')
      const [req] = await eventually(() => voidRequestsFor(st.saleId), (r) => r[0]?.status === 'approved')
      expect(req.decided_by).toBe(backend.session.user.id)
      expect((await sale(st.saleId)).status).toBe('voided')
      expect(await eventually(() => customerStamps(st.customerId), (n) => n === st.stampsBefore), 'the stamp is taken back').toBe(st.stampsBefore)
      expect((await eventually(() => booking(st.bookingId), (b) => b?.status === 'for_payment')).status, 'the car is back at For payment').toBe('for_payment')
      expect((await salesAtBranchSince(BRANCH, DAY_START)).filter((x) => x.status === 'paid'), 'nothing paid left on Bacoor\'s books today').toEqual([])
    })
  })

  test.describe('Branch Admin clean-up', () => {
    test.use({ profile: P['admin-bacoor'].profile, persona: P['admin-bacoor'] })

    test('returns the voided car to the queue from POS @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      const st = readState()
      test.skip(!st.bookingId || (await booking(st.bookingId))?.status !== 'for_payment', 'the test car is not waiting to pay')
      const pos = new PosPage(page)
      await pos.open()
      await page.getByRole('button').filter({ hasText: PLATE_RE }).click({ timeout: 30_000 })
      await page.getByRole('button', { name: 'Return to Queue' }).click()
      expect((await eventually(() => booking(st.bookingId), (b) => b?.status === 'final_checking')).status).toBe('final_checking')
    })

    test('marks the test crew member absent again; no pay is suggested for them @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      // Always runs (clean-up), even if a step above failed.
      if (!['present', 'late'].includes((await attendanceFor(CREW_ID, TODAY))?.status)) test.skip(true, 'Crew One is not clocked in')
      const att = new AttendancePage(page)
      await att.openRegister(CREW)
      await att.override(CREW, 'Absent')
      const row = await eventually(() => attendanceFor(CREW_ID, TODAY), (r) => r?.status === 'absent')
      expect(row.status).toBe('absent')
      expect(row.checked_in_at).toBeNull()
      await page.goto('/operations/pos?tab=sheet', { waitUntil: 'domcontentloaded' })
      await expect(page.getByText('Net sales').first()).toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole('region', { name: 'Pay crew' }).getByText(CREW)).toHaveCount(0)
      await shot(page, '05-crew-absent')
      expect(await dailySheetFor(BRANCH, TODAY)).toBeUndefined()
    })
  })

  test.describe('Team Lead clean-up', () => {
    test.use({ profile: P['tl-bacoor'].profile, persona: P['tl-bacoor'] })

    test('cancels the test ticket only if it never got paid, or its sale was voided @p:tl-bacoor', async ({ page, backend }) => {
      const open = (await testCarTickets()).filter((b) => !['cancelled', 'completed', 'no_show'].includes(b.status) && b.created_by === backend.session.user.id)
      test.skip(!open.length, 'nothing left open')
      const queue = new QueuePage(page)
      for (const t of open) await queue.cancelTicket(await queue.openTicket(t.id), `[E2E] ${RUN} automated test ticket, not paid`)
    })
  })
})
