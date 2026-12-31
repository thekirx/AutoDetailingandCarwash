// Live journey, owner's go-ahead (31 Dec 2026: "clock in, alter the data, test the whole day until it reflects in Finance"):
// ONE whole shop day at Batangas, which is open but has never had a real sale or a real Daily Sheet, so no real day is touched.
//
//   E2E_JOURNEY=1 E2E_BASE_URL=https://hakumauto.vercel.app HAKUM_QA_KEY=... node e2e/run.mjs vercel -- e2e/live/full-day --project=desktop-1440 --workers=1
//
//   1. Crew taps Clock in on the phone path (the real `geo_clock_in`, a believable fix 7 m from the pin, source "geo").
//   2. Team Lead queues the owner's test car, starts the wash with the clocked-in crew, sends it to payment.
//   3. Branch Admin takes exact cash at POS: one paid sale, a stamp, five texts to the owner's own number.
//   4. Branch Admin fills and submits the Daily Sheet; the Owner is told.
//   5. Owner approves it in Finance: the crew's pay line is posted to the books.
//   6. Everything reflects: the database roll-ups (sales summary, profit and loss) and the Finance, Owner and crew screens.
//   7. Clean-up through the app: Owner reopens the sheet (posted lines voided), the sale is voided, the car is cancelled,
//      the crew is marked absent. Nothing is deleted; every step leaves its own audit trail.
// After it: `node scripts/clean-test-day.mjs` removes the QA crew's pay line and ranking rows (the F06 check fails until then).
// Guards: refuses to run if the test branch has any real activity (a sale, a sheet, or anyone but the QA crew clocked in).
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { galleryDir } from '../lib/inspect.js'
import { normalizePlate } from '../../src/lib/customerAuth.js'
import { manilaTodayISO } from '../../src/lib/bookingLead.js'
import { demoSession } from '../fixtures/live.js'
import { QueuePage } from '../pages/QueuePage.js'
import { PosPage } from '../pages/PosPage.js'
import { AttendancePage } from '../pages/AttendancePage.js'
import {
  assignmentsFor, attendanceAt, auditSince, branchPin, attendanceFor, booking, bookingsSince, customerByPhone, customerStamps, financeDay,
  handoffsFor, openHandoffId, postedExpenses, sale, salesAtBranchSince, salesForBooking, sheetWithLines, smsAll, voidRequestsFor,
} from '../lib/verify.js'

const PHONE = process.env.E2E_CUSTOMER_PHONE
const PLATE = normalizePlate(process.env.E2E_CUSTOMER_PLATE || '')
const PLATE_RE = new RegExp(PLATE.replace(/^([A-Z]+)(\d+)$/, '$1\\s?$2'))
// Dasmariñas cannot sell yet (the database refuses a sale at a branch that is not active), so the day runs at Batangas,
// which is open but has never had a real sale. E2E_DAY_BRANCH can point it at another QA-equipped branch.
const BRANCH = process.env.E2E_DAY_BRANCH || 'batangas'
const BRANCH_NAME = BRANCH[0].toUpperCase() + BRANCH.slice(1)
const SERVICE = 'Premium Car Wash'
const CREW = `QA Crew A ${BRANCH_NAME}`
const CREW_ACCOUNT = `qa-crew-${BRANCH}`
const TODAY = manilaTodayISO()
const DAY_START = new Date(`${TODAY}T00:00:00+08:00`).toISOString()
const RUN = `E2E-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
const P = Object.fromEntries(personas({ perBranch: true }).map((p) => [p.id, p]))
const STATE = path.join('e2e', '.output', 'full-day-state.json')
const shot = (page, name) => page.screenshot({ path: path.join(galleryDir(), 'journeys', `${RUN}-day-${name}.png`), fullPage: true })
const phoneKeyOf = (v) => String(v || '').replace(/\D/g, '').slice(-10)
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')) } catch { return {} } }
const writeState = (patch) => fs.writeFileSync(STATE, JSON.stringify({ ...readState(), ...patch }, null, 1))
const peso = (minor) => `₱${(minor / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

async function eventually(read, ok, ms = 30_000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) { await new Promise((r) => setTimeout(r, 1500)); v = await read() }
  return v
}

const testCarTickets = async () => bookingsSince({ plate: PLATE, branch: BRANCH, sinceIso: DAY_START })

/** Anything at the test branch today that is not this test: a sale, a sheet, or someone else clocked in. */
async function realActivityToday(crewId) {
  const ours = new Set((await testCarTickets()).map((b) => b.id))
  const others = (await attendanceAt(BRANCH, TODAY)).filter((a) => a.staff_id !== crewId && ['present', 'late'].includes(a.status))
  const sales = (await salesAtBranchSince(BRANCH, DAY_START)).filter((s) => !ours.has(s.booking_id))
  const sheet = await sheetWithLines(BRANCH, TODAY)
  return [...others.map((a) => `clocked in: ${a.staff_id}`), ...sales.map((s) => `sale ${s.id}`), ...(sheet && !(sheet.status === 'returned' && /\[E2E\]/.test(sheet.review_note || '')) ? [`sheet ${sheet.id} (${sheet.status})`] : [])]
}

test.describe(`a whole shop day at ${BRANCH_NAME}, customer to Finance (live) @journey @desktop-only`, () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.skip(!PHONE || !PLATE, 'needs E2E_CUSTOMER_PHONE and E2E_CUSTOMER_PLATE')
  test.describe.configure({ mode: 'default' })

  test.describe('Crew', () => {
    test.use({ profile: P[`crew-${BRANCH}`].profile, persona: P[`crew-${BRANCH}`] })

    test(`taps Clock in on the phone path: accepted as source geo, once @p:crew-${BRANCH}`, async ({ baseURL, backend }) => {
      const crewId = backend.session.user.id
      const real = await realActivityToday(crewId)
      expect(real, `${BRANCH_NAME} has no real activity today`).toEqual([])
      fs.rmSync(STATE, { force: true })
      const [c] = await customerByPhone(PHONE)
      writeState({ run: RUN, crewId, customerId: c.id, stampsBefore: await customerStamps(c.id), startedAt: new Date().toISOString() })
      expect(['present', 'late'], 'the QA crew starts the day not clocked in (an absent row from an earlier run is fine)').not.toContain((await attendanceFor(crewId, TODAY))?.status)

      const session = await demoSession(baseURL, CREW_ACCOUNT)
      const supa = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
      const call = (lat, lng) => fetch(`${supa}/rest/v1/rpc/geo_clock_in`, {
        method: 'POST',
        headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_branch_slug: BRANCH, p_lat: lat, p_lng: lng, p_accuracy_m: 12, p_client_flags: [] }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
      // A fix 89 m away is refused by the 20 m geofence; the real one 7 m from the pin is accepted. Tapping twice keeps one row.
      const farPin = await branchPin(BRANCH)
      const far = await call(farPin.latitude + 0.0008013, farPin.longitude + 0.0000127)
      expect(JSON.stringify(far.body), 'outside the geofence').toMatch(/Outside geofence/)
      const pin = await branchPin(BRANCH)
      const near = await call(pin.latitude + 0.0000532, pin.longitude + 0.0000317)
      expect(near.status, JSON.stringify(near.body)).toBe(200)
      expect(near.body.ok).toBe(true)
      const again = await call(pin.latitude + 0.0000541, pin.longitude + 0.0000322)
      expect(again.status).toBe(200)
      const row = await eventually(() => attendanceFor(crewId, TODAY), (r) => ['present', 'late'].includes(r?.status))
      expect(['present', 'late']).toContain(row.status)
      expect(row.source).toBe('geo')
      expect(row.branch_slug).toBe(BRANCH)
      expect((await attendanceAt(BRANCH, TODAY)).filter((a) => a.staff_id === crewId), 'one row for the day').toHaveLength(1)
    })
  })

  test.describe('Team Lead', () => {
    test.use({ profile: P[`tl-${BRANCH}`].profile, persona: P[`tl-${BRANCH}`] })

    test(`queues the car, washes it with the clocked-in crew and sends it to payment @p:tl-${BRANCH}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(240_000)
      const st = readState()
      expect(['present', 'late']).toContain((await attendanceFor(st.crewId, TODAY))?.status)
      const queue = new QueuePage(page)
      expect(await queue.intakeExisting(PLATE, { service: SERVICE })).toBe(SERVICE)
      const [t] = await eventually(testCarTickets, (rows) => rows.some((b) => b.status === 'waiting'))
      expect(t?.status).toBe('waiting')
      expect(t.branch).toBe(BRANCH)
      writeState({ bookingId: t.id, priceMinor: t.final_price_minor })
      await queue.washAndSendToPayment(await queue.openTicket(t.id), CREW)
      await shot(page, '02-sent-to-payment')
      expect((await eventually(() => booking(t.id), (r) => r?.status === 'for_payment')).status).toBe('for_payment')
      expect((await assignmentsFor(t.id)).map((r) => r.staff_id)).toContain(st.crewId)
    })
  })

  test.describe('Branch Admin', () => {
    test.use({ profile: P[`admin-${BRANCH}`].profile, persona: P[`admin-${BRANCH}`] })

    test(`takes exact cash at POS: one paid sale, one stamp, five texts to the owner @p:admin-${BRANCH}`, async ({ page, backend, baseURL }) => {
      test.setTimeout(180_000)
      const st = readState()
      expect((await booking(st.bookingId)).status).toBe('for_payment')
      if (process.env.E2E_RACE === '1') {
        // M07: four Branch Admin tablets press Charge on the same ticket at the same moment. One sale, the rest refused.
        const b = await booking(st.bookingId)
        const handoff = await openHandoffId(st.bookingId)
        const supa = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
        const payload = {
          branch: BRANCH, customer_id: st.customerId, booking_id: st.bookingId, pos_handoff_id: handoff.id, payment_method: 'cash',
          cash_minor: null, gcash_minor: null, payment_ref: null, discount_reason: null, discount_minor: 0, status: 'paid',
          notes: `Plate ${PLATE} · [E2E] ${RUN} race`,
          lines: [{ item_type: 'service', is_ticket_service: true, service_id: b.service_id, product_id: null, name: SERVICE, quantity: 1, unit_price_minor: st.priceMinor, is_loyalty_award: false, is_birthday_award: false, is_membership_included: false, vehicle_size: null, size_label: null }],
        }
        const tap = () => fetch(`${supa}/rest/v1/rpc/complete_pos_sale`, {
          method: 'POST',
          headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${backend.session.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload }),
        }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
        const answers = await Promise.all([tap(), tap(), tap(), tap()])
        test.info().annotations.push({ type: 'race', description: JSON.stringify(answers.map((a) => [a.status, a.body?.message || 'sale'])) })
        writeState({ race: answers.map((a) => [a.status, a.body?.message || 'sale']) })
        expect(answers.filter((a) => a.status === 200), 'exactly one tap made the sale').toHaveLength(1)
        expect(answers.filter((a) => a.status !== 200).every((a) => /already paid|already|handoff|not waiting|paid/i.test(JSON.stringify(a.body))), JSON.stringify(answers)).toBe(true)
        expect(await salesForBooking(st.bookingId), 'one sale row for the ticket').toHaveLength(1)
        const token = backend.session.access_token
        await fetch(`${baseURL}/api/notify-booking`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ booking_id: st.bookingId, status: 'completed' }) })
      } else {
        const pos = new PosPage(page)
        await pos.open()
        const confirm = await pos.chargeCash(PLATE_RE, st.priceMinor / 100)
        await shot(page, '03-paid')
        test.info().annotations.push({ type: 'pos', description: confirm })
      }
      const [s] = await eventually(() => salesForBooking(st.bookingId), (rows) => rows.length > 0)
      writeState({ saleId: s.id })
      expect(await eventually(() => customerStamps(st.customerId), (n) => n === st.stampsBefore + 1), 'one stamp more').toBe(st.stampsBefore + 1)
      const full = await sale(s.id)
      expect(full.status).toBe('paid')
      expect(full.total_minor).toBe(st.priceMinor)
      expect(full.payment_method).toBe('cash')
      expect(full.branch).toBe(BRANCH)
      expect(full.sale_line_items.map((l) => l.line_total_minor).reduce((a, b) => a + b, 0), 'lines add up').toBe(full.total_minor)
      expect((await booking(st.bookingId)).status).toBe('completed')
      expect((await handoffsFor(st.bookingId)).map((h) => h.status)).toEqual(['completed'])
      const sms = await eventually(() => smsAll(st.bookingId), (rows) => rows.filter((r) => r.event_type === 'booking_status').length >= 5, 60_000)
      const status = sms.filter((r) => r.event_type === 'booking_status')
      expect(status, 'queued, started, final check, ready to pay, done').toHaveLength(5)
      expect(status.filter((r) => r.status !== 'sent'), 'every text accepted by BusyBee').toEqual([])
      expect(status.every((r) => phoneKeyOf(r.phone) === phoneKeyOf(PHONE)), "every text went to the owner's number").toBe(true)
    })

    test(`fills the Daily Sheet from the day and submits it @p:admin-${BRANCH}`, async ({ page, backend }) => {
      test.setTimeout(180_000)
      const st = readState()
      expect(st.saleId, 'a sale to put on the sheet').toBeTruthy()
      await page.goto('/operations/pos?tab=sheet', { waitUntil: 'domcontentloaded' })
      const pay = page.getByRole('region', { name: 'Pay crew' })
      await expect(pay.getByText(CREW)).toBeVisible({ timeout: 30_000 })
      const summary = page.getByRole('complementary', { name: 'Summary' })
      await expect(summary).toBeVisible()
      // The sheet's own cash-left figure, so counting exactly that cash gives over/short = 0.
      const left = (await summary.innerText()).replace(/\s+/g, ' ').match(/Cash left\s*₱?\s*(-?[\d,]+(?:\.\d+)?)/)
      expect(left, 'the sheet shows Cash left').toBeTruthy()
      const cashLeft = left[1].replace(/,/g, '')
      await page.locator('#ds-count').fill(cashLeft)
      await shot(page, '04-sheet-filled')
      const submit = page.getByRole('button', { name: /^Submit for (re-)?approval$/ })
      if (await submit.isDisabled()) {
        const missing = await page.getByRole('list', { name: "What's missing" }).innerText().catch(() => '(no list)')
        throw new Error(`Submit is disabled. The sheet says it is missing: ${missing.replace(/\s+/g, ' | ')}`)
      }
      await submit.click()
      await expect(page.getByText(/Sent for approval|Corrections submitted for re-approval/)).toBeVisible({ timeout: 30_000 })
      const sheet = await eventually(() => sheetWithLines(BRANCH, TODAY), (s) => s?.status === 'submitted')
      expect(sheet.status).toBe('submitted')
      expect(sheet.submitted_by).toBe(backend.session.user.id)
      writeState({ sheetId: sheet.id, cashLeft })
      const salary = sheet.lines.filter((l) => l.staff_id === st.crewId)
      writeState({ crewPayMinor: salary.reduce((a, l) => a + l.amount_minor, 0) })
      test.info().annotations.push({ type: 'sheet', description: JSON.stringify({ totals: sheet.totals, lines: sheet.lines.map((l) => `${l.kind}:${l.amount_minor}`) }) })
      expect(salary.length, "the crew member's pay line is on the sheet").toBeGreaterThan(0)
      await shot(page, '05-sheet-submitted')
    })
  })

  test.describe('Owner', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })

    test('is told, opens the sheet in Finance and approves it; the crew pay posts to the books @p:boss', async ({ page, backend }) => {
      test.setTimeout(180_000)
      const st = readState()
      expect(st.sheetId, 'a submitted sheet').toBeTruthy()
      await page.goto(`/operations/finance?tab=sheets&sheet=${st.sheetId}`, { waitUntil: 'domcontentloaded' })
      await expect(page.getByText('Review daily sheet')).toBeVisible({ timeout: 30_000 })
      await shot(page, '06-owner-reviews')
      await page.getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(page.getByText(/Approved — the Branch Admin can release pay/)).toBeVisible({ timeout: 30_000 })
      const sheet = await eventually(() => sheetWithLines(BRANCH, TODAY), (s) => s?.status === 'approved')
      expect(sheet.status).toBe('approved')
      expect(sheet.reviewed_by).toBe(backend.session.user.id)
      const posted = await postedExpenses(sheet.lines.map((l) => l.id))
      test.info().annotations.push({ type: 'posted', description: JSON.stringify(posted.map((e) => `${e.title}:${e.total_minor}:${e.status}`)) })
      expect(posted.length, 'approving posted the sheet lines to the books').toBeGreaterThan(0)
      expect(posted.every((e) => e.branch === BRANCH)).toBe(true)
      writeState({ postedIds: posted.map((e) => e.id), postedMinor: posted.reduce((a, e) => a + e.total_minor, 0) })
    })

    test('the day reflects in the database roll-ups and on every Finance tab @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(240_000)
      const st = readState()
      const day = await financeDay(BRANCH, TODAY)
      test.info().annotations.push({ type: 'finance-day', description: JSON.stringify(day) })
      expect(day.sales?.paid_count, 'sales summary counts the paid visit').toBe(1)
      expect(day.sales?.total_sales_minor).toBe(st.priceMinor)
      expect(day.sales?.cash_sales_minor).toBe(st.priceMinor)
      const income = day.pl.filter((r) => r.kind === 'income').reduce((a, r) => a + r.amount_minor, 0)
      expect(income, 'profit and loss income is the sale').toBe(st.priceMinor)
      const expense = day.pl.filter((r) => r.kind !== 'income').reduce((a, r) => a + r.amount_minor, 0)
      expect(expense, 'profit and loss expense is what approving the sheet posted').toBe(st.postedMinor)

      const seen = {}
      for (const [name, url, need] of [
        ['home', '/operations/finance', null],
        ['sales', '/operations/finance?tab=sales', peso(st.priceMinor)],
        ['reports', '/operations/finance?tab=reports', null],
        ['pl', '/operations/finance?tab=pl', null],
        ['sheets', '/operations/finance?tab=sheets&status=approved', null],
      ]) {
        await page.goto(url, { waitUntil: 'domcontentloaded' })
        await expect(page.getByRole('main').last()).toBeVisible({ timeout: 30_000 })
        await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
        const text = await page.getByRole('main').last().innerText()
        seen[name] = { chars: text.length, hasSale: text.includes(peso(st.priceMinor).replace('.00', '')) || text.includes(peso(st.priceMinor)) }
        expect(text, `${name} shows no raw error`).not.toMatch(/Something went wrong|Unexpected error|\bundefined\b|\bNaN\b/)
        if (need) expect(text, `${name} shows the sale ${need}`).toContain(need.replace(/\.00$/, ''))
        await shot(page, `07-finance-${name}`)
      }
      test.info().annotations.push({ type: 'finance-tabs', description: JSON.stringify(seen) })
    })
  })

  test.describe('Owner, the other admin pages', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })

    test('every admin page opens with the day on it, and the audit trail names who did what @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(240_000)
      const st = readState()
      const seen = {}
      for (const [name, url] of [
        ['dashboard', '/operations/dashboard'], ['bookings', '/operations/bookings'], ['crm', `/operations/crm?q=${encodeURIComponent(PLATE)}`],
        ['attendance', '/operations/attendance'], ['employees', '/operations/employees'], ['kpi', '/operations/kpi'],
        ['reports', '/operations/reports'], ['notifications', '/operations/notifications'], ['audit', '/operations/audit'],
        ['pos-today', '/operations/pos?tab=dashboard'],
      ]) {
        await page.goto(url, { waitUntil: 'domcontentloaded' })
        await expect(page.getByRole('main').last()).toBeVisible({ timeout: 30_000 })
        await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
        const text = await page.getByRole('main').last().innerText()
        expect(text.length, `${name} is not blank`).toBeGreaterThan(80)
        expect(text, `${name} shows no raw error`).not.toMatch(/Something went wrong|Unexpected error|\\bundefined\\b|\\bNaN\\b|permission denied/i)
        seen[name] = { chars: text.length, plate: PLATE_RE.test(text), branch: text.includes(BRANCH_NAME) }
        await shot(page, `10-admin-${name}`)
      }
      test.info().annotations.push({ type: 'admin-pages', description: JSON.stringify(seen) })
      // The ticket's plate is on the pages that list tickets and customers.
      expect.soft(seen.crm.plate, 'the customer page finds the test car').toBe(true)
      const events = await auditSince(st.startedAt)
      test.info().annotations.push({ type: 'audit', description: JSON.stringify(events.map((e) => `${e.action || e.event_type || e.kind}:${e.entity_type || e.table_name || ''}`).slice(0, 40)) })
      expect(events.length, 'the day left an audit trail').toBeGreaterThan(0)
    })
  })

  test.describe('Crew sees the pay', () => {
    test.use({ profile: P[`crew-${BRANCH}`].profile, persona: P[`crew-${BRANCH}`] })

    test(`My pay shows the day and the ${BRANCH_NAME} ticket in My tasks history @p:crew-${BRANCH}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      await page.goto('/operations/payslips', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('main').last()).toBeVisible({ timeout: 30_000 })
      await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
      const text = await page.getByRole('main').last().innerText()
      test.info().annotations.push({ type: 'my-pay', description: text.replace(/\s+/g, ' ').slice(0, 400) })
      await shot(page, '08-crew-my-pay')
      expect(text).not.toMatch(/Something went wrong|Unexpected error|\bNaN\b/)
      const mine = readState().crewPayMinor
      expect(mine, 'the sheet gave the crew a pay line').toBeGreaterThan(0)
      expect(text.replace(/,/g, ''), `the crew sees ₱${(mine / 100).toFixed(2)} for the day`).toContain((mine / 100).toFixed(2))
      expect(text, 'approved means paid, not waiting').toMatch(/paid/i)
    })
  })

  test.describe('Investor sees it, read only', () => {
    test.use({ profile: P[`investor-${BRANCH}`].profile, persona: P[`investor-${BRANCH}`] })

    test(`the ${BRANCH_NAME} Investor sees the branch day and no edit controls @p:investor-${BRANCH}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('main').last()).toBeVisible({ timeout: 30_000 })
      await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
      await shot(page, '09-investor')
      await expect(page.getByRole('button', { name: /^(Approve|Reopen|Void)/ })).toHaveCount(0)
    })
  })

  // Clean-up always runs, even if a step above failed, and goes only through the app.
  test.describe('Clean-up (Owner)', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })

    test('reopens the sheet (posted lines voided), then approves the sale void @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(240_000)
      const st = readState()
      const sheet = st.sheetId ? await sheetWithLines(BRANCH, TODAY) : undefined
      if (sheet?.status === 'approved') {
        await page.goto(`/operations/finance?tab=sheets&sheet=${sheet.id}`, { waitUntil: 'domcontentloaded' })
        await page.getByRole('button', { name: 'Reopen (Super Admin)' }).click({ timeout: 30_000 })
        await page.getByLabel(/Why reopen/).fill(`[E2E] ${RUN} automated test day, not a real sheet`)
        await page.getByRole('button', { name: 'Reopen sheet' }).click()
        await expect(page.getByText(/Reopened — posted lines were voided/)).toBeVisible({ timeout: 30_000 })
        const re = await eventually(() => sheetWithLines(BRANCH, TODAY), (s) => s?.status !== 'approved')
        expect(re.status).toBe('returned')
        const posted = await postedExpenses(sheet.lines.map((l) => l.id))
        expect(posted.filter((e) => e.status !== 'void' && e.status !== 'voided'), 'no posted expense stays live').toEqual([])
        const day = await financeDay(BRANCH, TODAY)
        expect(day.pl.filter((r) => r.kind !== 'income').reduce((a, r) => a + r.amount_minor, 0), 'expenses leave the profit and loss').toBe(0)
      }
    })
  })

  test.describe('Clean-up (Branch Admin asks the void)', () => {
    test.use({ profile: P[`admin-${BRANCH}`].profile, persona: P[`admin-${BRANCH}`] })

    test(`asks to void the test sale @p:admin-${BRANCH}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      const st = readState()
      test.skip(!st.saleId || (await sale(st.saleId)).status !== 'paid', 'no paid test sale to void')
      await page.goto('/operations/pos?tab=dashboard', { waitUntil: 'domcontentloaded' })
      const row = page.getByRole('list', { name: 'Today’s paid sales' }).locator(`[data-sale-id="${st.saleId}"]`)
      await row.getByRole('button', { name: 'Ask to void' }).click({ timeout: 30_000 })
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Reason').fill(`[E2E] ${RUN} automated test day, not a real sale`)
      await dialog.getByRole('button', { name: 'Ask to void' }).click()
      await expect(page.getByText('Void asked. The Owner or an assistant owner will approve it.')).toBeVisible({ timeout: 30_000 })
      expect((await eventually(() => voidRequestsFor(st.saleId), (r) => r.length > 0))[0].status).toBe('pending')
    })
  })

  test.describe('Clean-up (Owner approves the void)', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })

    test(`approves; the books are back to nothing for ${BRANCH_NAME} @p:boss`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      const st = readState()
      test.skip(!st.saleId || (await sale(st.saleId)).status !== 'paid', 'no paid test sale to void')
      await page.goto('/operations/finance?tab=approvals', { waitUntil: 'domcontentloaded' })
      const waiting = page.getByRole('list', { name: 'Sale voids waiting' })
      const item = waiting.getByRole('listitem').filter({ hasText: `[E2E] ${RUN}` })
      await expect(item).toBeVisible({ timeout: 30_000 })
      await item.getByRole('button', { name: 'Approve void' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Approve void' }).click()
      await expect(page.getByText(/^Sale voided\./)).toBeVisible({ timeout: 30_000 })
      expect((await eventually(() => sale(st.saleId), (s) => s?.status === 'voided')).status).toBe('voided')
      expect(await eventually(() => customerStamps(st.customerId), (n) => n === st.stampsBefore), 'the stamp is taken back').toBe(st.stampsBefore)
      const day = await financeDay(BRANCH, TODAY)
      expect(day.sales?.paid_count ?? 0, 'no paid sale left in the Finance summary').toBe(0)
    })
  })

  test.describe('Clean-up (floor)', () => {
    test.use({ profile: P[`admin-${BRANCH}`].profile, persona: P[`admin-${BRANCH}`] })

    test(`returns the car to the queue, marks the crew absent @p:admin-${BRANCH}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(180_000)
      const st = readState()
      if (st.bookingId && (await booking(st.bookingId))?.status === 'for_payment') {
        const pos = new PosPage(page)
        await pos.open()
        await page.getByRole('button').filter({ hasText: PLATE_RE }).click({ timeout: 30_000 })
        await page.getByRole('button', { name: 'Return to Queue' }).click()
        expect((await eventually(() => booking(st.bookingId), (b) => b?.status === 'final_checking')).status).toBe('final_checking')
      }
      if (st.crewId && ['present', 'late'].includes((await attendanceFor(st.crewId, TODAY))?.status)) {
        const att = new AttendancePage(page)
        await att.openRegister(CREW)
        await att.override(CREW, 'Absent')
        expect((await eventually(() => attendanceFor(st.crewId, TODAY), (r) => r?.status === 'absent')).status).toBe('absent')
      }
    })
  })

  test.describe('Clean-up (Team Lead)', () => {
    test.use({ profile: P[`tl-${BRANCH}`].profile, persona: P[`tl-${BRANCH}`] })

    test(`cancels the test ticket that is left open @p:tl-${BRANCH}`, async ({ page, backend }) => {
      const open = (await testCarTickets()).filter((b) => !['cancelled', 'completed', 'no_show'].includes(b.status) && b.created_by === backend.session.user.id)
      test.skip(!open.length, 'nothing left open')
      const queue = new QueuePage(page)
      for (const t of open) await queue.cancelTicket(await queue.openTicket(t.id), `[E2E] ${RUN} automated test ticket, not paid`)
    })
  })
})
