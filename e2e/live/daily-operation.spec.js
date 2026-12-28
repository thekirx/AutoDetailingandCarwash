// Live journey: one car through the front of the shop day, at every open branch, on the real system.
//
//   E2E_JOURNEY=1 npm run e2e:local -- e2e/live/daily-operation --project=desktop-1440 --workers=1
//
// What it does (all through the real screens, each role with its own session, so RLS is exercised):
//   1. Owner links the test car (E2E_CUSTOMER_PLATE) to the owner's own customer account in CRM (once).
//   2. Per open branch: the Team Lead adds the car to the queue → the ticket exists with the right branch and
//      customer → the customer is told exactly once (SMS log + in-app inbox) → the car is on the shop TV.
//   3. The Team Lead cancels it with an "[E2E] <run id>" reason. Nothing is deleted, no sale exists.
//
// What it deliberately does NOT do live (and why), see docs/system/FLOWS.md:
//   - start washing: needs a crew member clocked in, which would put a real attendance day into payroll;
//   - take payment: the app has no void/refund (D-036), so a test sale could never be taken back out of the
//     real books. Both are covered end to end on the mocked backend (e2e/mock/whole-system.spec.js).
//
// Real SMS go only to E2E_CUSTOMER_PHONE (the owner's own number, .env.local, git-ignored).
import path from 'node:path'
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { galleryDir } from '../lib/inspect.js'
import { normalizePlate } from '../../src/lib/customerAuth.js'
import { CrmPage } from '../pages/CrmPage.js'
import { QueuePage } from '../pages/QueuePage.js'
import { customerByPhone, vehiclesByPlate, bookingsSince, booking, smsFor, inboxFor, salesForBooking, hasLogin } from '../lib/verify.js'

const PHONE = process.env.E2E_CUSTOMER_PHONE
const PLATE = normalizePlate(process.env.E2E_CUSTOMER_PLATE || '')
const RUN = `E2E-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
const SINCE = new Date(Date.now() - 60_000).toISOString()
const P = Object.fromEntries(personas({ perBranch: true }).map((p) => [p.id, p]))
const OPEN_BRANCHES = ['bacoor', 'batangas']
const shot = (page, name) => page.screenshot({ path: path.join(galleryDir(), 'journeys', `${RUN}-${name}.png`), fullPage: true })

/** Polls a read until `ok(value)` or the time runs out; returns the last value either way. */
async function eventually(read, ok, ms = 30_000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) { await new Promise((r) => setTimeout(r, 1500)); v = await read() }
  return v
}

test.describe('daily operation (live, open branches) @journey @desktop-only', () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.skip(!PHONE || !PLATE, 'set E2E_CUSTOMER_PHONE and E2E_CUSTOMER_PLATE in .env.local')
  // In order, one worker. Not 'serial': a failed step must not skip the cancel step that cleans up after it.
  test.describe.configure({ mode: 'default' })

  const customer = async () => {
    const [c, ...others] = await customerByPhone(PHONE)
    expect(c, 'the owner\'s customer account exists').toBeTruthy()
    expect(others, 'exactly one active customer has this phone').toEqual([])
    return c
  }
  /** Open test-car tickets this Team Lead made at this branch in the last 3 hours (only ours, never a real visit). */
  const openTestTickets = async (branch, tlUserId) =>
    (await bookingsSince({ plate: PLATE, branch, sinceIso: new Date(Date.now() - 3 * 3600_000).toISOString() }))
      .filter((b) => !['cancelled', 'completed', 'no_show'].includes(b.status) && b.created_by === tlUserId)

  test.describe('Owner', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })
    test(`links the test car to the customer's account in CRM @p:boss`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars
      const c = await customer()
      const cars = (await vehiclesByPlate(PLATE)).filter((v) => !v.is_archived)
      if (cars.some((v) => v.customer_id === c.id)) {
        test.info().annotations.push({ type: 'note', description: `${PLATE} already on the account` })
        return
      }
      expect(cars, `${PLATE} is not on someone else's account`).toEqual([])
      const crm = new CrmPage(page)
      await crm.open()
      await crm.openCustomer(PHONE, c.full_name)
      await crm.addVehicle({ plate: PLATE, color: 'QA' })
      const after = (await vehiclesByPlate(PLATE)).filter((v) => !v.is_archived)
      expect(after.map((v) => v.customer_id), 'car saved on this customer').toEqual([c.id])
      await shot(page, '01-owner-crm-car-linked')
    })
  })

  for (const branch of OPEN_BRANCHES) {
    const tl = P[`tl-${branch}`]
    test.describe(`${branch}: Team Lead`, () => {
      test.use({ profile: tl.profile, persona: tl })

      test(`adds the car to the queue; the customer is told once; the TV shows it @p:${tl.id}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars
        const c = await customer()
        expect((await vehiclesByPlate(PLATE)).some((v) => v.customer_id === c.id && !v.is_archived), 'Owner step linked the car').toBe(true)
        const open = (await bookingsSince({ plate: PLATE, branch, sinceIso: new Date(Date.now() - 18 * 3600_000).toISOString() }))
          .filter((b) => !['cancelled', 'completed', 'no_show'].includes(b.status))
        expect(open, `no open ${PLATE} ticket at ${branch} already (the app allows one per car)`).toEqual([])

        const queue = new QueuePage(page)
        const service = await queue.intakeExisting(PLATE)
        const [ticket] = await eventually(() => bookingsSince({ plate: PLATE, branch, sinceIso: SINCE }), (rows) => rows.length > 0)
        expect(ticket, 'ticket saved').toBeTruthy()
        expect(ticket.status).toBe('waiting')
        expect(ticket.branch).toBe(branch)
        expect(ticket.customer_id, 'ticket belongs to the customer (so they get told)').toBe(c.id)
        expect(ticket.final_price_minor, `priced from "${service}"`).toBeGreaterThan(0)
        await shot(page, `02-${branch}-queued`)

        // Told exactly once: one SMS attempt, accepted by BusyBee; and an inbox row for the bell / push.
        const sms = await eventually(() => smsFor(ticket.id), (rows) => rows.length >= 1)
        test.info().annotations.push({ type: 'sms', description: JSON.stringify(sms.map((s) => ({ type: s.event_type, status: s.status, provider: String(s.provider_response || '').slice(0, 120) }))) })
        expect(sms, 'exactly one SMS for "queued"').toHaveLength(1)
        expect(sms[0].status, `SMS accepted by BusyBee (got: ${String(sms[0].provider_response || '').slice(0, 160)})`).toBe('sent')
        // In-app notice + push need a login. A customer created at the counter has none until they sign up (D-045).
        if (await hasLogin(c.id)) {
          const inbox = await eventually(() => inboxFor(c.id, SINCE), (rows) => rows.some((r) => JSON.stringify(r).includes(ticket.id)))
          expect(inbox.filter((r) => JSON.stringify(r).includes(ticket.id)), 'one in-app notice for this ticket').toHaveLength(1)
        } else {
          test.info().annotations.push({ type: 'note', description: 'customer has no login yet: SMS only (no in-app notice / push possible)' })
        }

        // The shop TV (public, no sign-in) lists the car.
        const tv = await page.context().newPage()
        await tv.goto(`/queue/${branch}/tv`, { waitUntil: 'domcontentloaded' })
        await expect(tv.locator('.tv-card-plate', { hasText: new RegExp(PLATE.replace(/^([A-Z]+)(\d+)$/, '$1\\s?$2')) }).first()).toBeVisible({ timeout: 30_000 })
        await shot(tv, `03-${branch}-tv`)
        await tv.close()
      })

      test(`cancels it with a tagged reason; nothing is deleted and no sale exists @p:${tl.id}`, async ({ page, backend }) => {  
        // Also the clean-up: cancels every open test-car ticket this Team Lead made here, even if a step failed.
        const open = await openTestTickets(branch, backend.session.user.id)
        test.skip(!open.length, 'no open test ticket to cancel (the add step did not create one)')
        const queue = new QueuePage(page)
        for (const t of open) {
          const dialog = await queue.openTicket(t.id)
          if (t === open[0]) await shot(page, `04-${branch}-ticket-open`)
          await queue.cancelTicket(dialog, `[E2E] ${RUN} automated test ticket, not a real visit`)
        }
        const id = open[0].id
        const b = await eventually(() => booking(id), (row) => row?.status === 'cancelled')
        expect(b.status).toBe('cancelled')
        expect(b.cancellation_reason).toContain(RUN)
        expect(await salesForBooking(id), 'no sale for a cancelled test ticket').toEqual([])
        // Current behaviour (D-037, owner decision): a Team Lead cancel does not message the customer.
        const sms = await smsFor(id)
        test.info().annotations.push({ type: 'note', description: `SMS rows after cancel: ${sms.length}` })
        expect(sms.length, 'still the one "queued" SMS').toBe(1)
      })
    })
  }
})
