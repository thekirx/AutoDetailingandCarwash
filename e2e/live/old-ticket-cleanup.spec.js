// Live clean-up, owner's go-ahead 24 Dec 2026 ("Cancel them"): queue tickets left open on earlier days (D-063, D-052).
//
//   E2E_JOURNEY=1 npm run e2e:local -- e2e/live/old-ticket-cleanup --project=desktop-1440 --workers=1
//
// Each branch's own Team Lead, through the ticket window:
//   - waiting / in progress / final check → Cancel ticket (a carwash cancel sends no text);
//   - redo / for payment → the Owner: "Back to Final Checking" (reason in the audit log), then cancel. A Team Lead's
//     window offers neither on a redo ticket when nobody is clocked in (only "Assign crew and restart").
//     That move notifies the customer, so it is done ONLY when nobody can be reached (no customer, or texts off
//     and no app login). Any other ticket is skipped and reported for the owner to decide.
// Nothing is deleted; every ticket keeps a "[E2E] old ticket clean-up" reason.
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { manilaTodayISO } from '../../src/lib/bookingLead.js'
import { QueuePage } from '../pages/QueuePage.js'
import { booking, openTicketsBefore, salesForBooking, smsAll } from '../lib/verify.js'

const TODAY = manilaTodayISO()
const RUN = `E2E-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
const P = Object.fromEntries(personas({ perBranch: true }).map((p) => [p.id, p]))
const CANCEL_DIRECT = new Set(['waiting', 'in_progress', 'final_checking'])
const reasonFor = (b) => `[E2E] old ticket clean-up ${RUN}: left open since ${b.queue_date}, owner approved 24 Dec`

test.describe('old open tickets (live clean-up) @journey @desktop-only', () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.describe.configure({ mode: 'default' })

  async function clean(page, { branches, moveBack }) {
    const queue = new QueuePage(page)
    const report = []
    for (const t of (await openTicketsBefore(TODAY)).filter((b) => branches.includes(b.branch))) {
      const now = await booking(t.id)
      if (['cancelled', 'completed'].includes(now.status)) { report.push(`${t.vehicle_plate} already ${now.status} (same visit)`); continue }
      const direct = CANCEL_DIRECT.has(now.status)
      if (direct === moveBack) continue
      const smsBefore = (await smsAll(t.id)).length
      if (!direct) {
        if (t.customer_has_login || t.customer_sms_on) { report.push(`SKIPPED ${t.vehicle_plate} ${now.status}: moving it would message the customer`); continue }
        await queue.moveBack(await queue.openTicket(t.id), 'Final Checking', reasonFor(t))
        await expect.poll(async () => (await booking(t.id)).status, { timeout: 30_000 }).toBe('final_checking')
      }
      await queue.cancelTicket(await queue.openTicket(t.id), reasonFor(t))
      await expect.poll(async () => (await booking(t.id)).status, { timeout: 30_000 }).toBe('cancelled')
      expect((await booking(t.id)).cancellation_reason).toContain(RUN)
      expect(await salesForBooking(t.id), 'no sale').toEqual([])
      const sms = await smsAll(t.id)
      expect(sms.slice(smsBefore).filter((r) => r.status === 'sent'), `no text reached anyone for ${t.vehicle_plate}`).toEqual([])
      report.push(`${t.vehicle_plate} ${now.status} → cancelled`)
    }
    test.info().annotations.push({ type: 'clean-up', description: report.join(' | ') || 'nothing open' })
    console.log(`[${branches.join(',')}${moveBack ? ' owner' : ''}] ${report.join(' | ') || 'nothing to do'}`)
  }

  test.describe('Owner', () => {
    test.use({ profile: P.boss.profile, persona: P.boss })
    test('moves redo / for-payment tickets back to final check, then cancels them @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
      test.setTimeout(10 * 60_000)
      await clean(page, { branches: ['bacoor', 'batangas'], moveBack: true })
    })
  })

  for (const branch of ['bacoor', 'batangas']) {
    const tl = P[`tl-${branch}`]
    test.describe(`${branch}: Team Lead`, () => {
      test.use({ profile: tl.profile, persona: tl })

      test(`cancels tickets left open on earlier days @p:${tl.id}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
        test.setTimeout(10 * 60_000)
        await clean(page, { branches: [branch], moveBack: false })
      })
    })
  }
})
