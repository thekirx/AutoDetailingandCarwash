/**
 * One full branch day, chained through the real library seams (no browser, no network):
 *
 *   crew clock in -> Team Lead opens tickets -> customer-facing views (stepper, TV, SMS)
 *   -> ticket sent to POS -> paid sales (cash / GCash / split / discount / refund)
 *   -> end-of-day sheet (expenses, salaries, cash advances, counted cash)
 *   -> Daily close report + sales roll-up + payroll suggestion
 *   -> sheet submitted, then approved -> each person's My pay shows what the sheet paid them
 *
 * Every figure is derived from the same list of sales, then cross-checked, so any seam that
 * disagrees about a peso shows up here. Day data is deliberately mixed: a late crew member, an
 * absent one, a refund, a split tender, a discount and a ceramic job.
 */
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'
import { loadMyDayPay } from '../server/myDayPayApi.mjs'

import { buildVisitProgress, canTransitionQueueStatus, getCrewAttendanceModel, buildPublicQueueModel, buildPublicTvBoardModel, isAssignableAttendanceStatus } from '../src/queue/queueLogic.js'
import { isLateVsShift } from '../src/lib/attendanceGeo.js'
import { renderQueueStatusSms } from '../src/lib/queueStatusSms.js'
import {
  buildHandoffCartLine,
  summarizePosCart,
  buildPosSalePayload,
  applyAdHocDiscount,
  splitCashGcash,
  cashTenderCoversTotal,
} from '../src/lib/posSale.js'
import { computeSheetTotals, summarizeSheetSales, suggestSalaries, sheetChecklist, closeOfDaySlip } from '../src/lib/dailySheet.js'
import { aggregateSalesFinancials } from '../src/lib/paymentMethods.js'
import { rollupSales } from '../src/lib/salesSummary.js'

const DAY = '2026-12-22'
const BRANCH = 'bacoor'

// ---------------------------------------------------------------- 1. crew clock in
const STAFF = [
  { id: 'c1', full_name: 'Ana Reyes', role: 'staff', branch_slug: BRANCH },
  { id: 'c2', full_name: 'Ben Cruz', role: 'staff', branch_slug: BRANCH },
  { id: 'c3', full_name: 'Carl Diaz', role: 'staff', branch_slug: BRANCH },
  { id: 'c4', full_name: 'Dan Lim', role: 'staff', branch_slug: BRANCH },
]
const ATTENDANCE = [
  { staff_id: 'c1', status: 'present' },
  { staff_id: 'c2', status: 'late' },
  { staff_id: 'c3', status: 'absent' },
  { staff_id: 'c4', status: 'present' },
]

// ---------------------------------------------------------------- 2. tickets the Team Lead opens
const WASH = { id: 'svc-wash', name: 'Premium Car Wash', price_minor: 50_000, pay_category: 'carwash' }
const BASIC = { id: 'svc-basic', name: 'Basic Wash', price_minor: 35_000, pay_category: 'carwash' }
const CERAMIC = { id: 'svc-cer', name: 'Ceramic Coating', price_minor: 1_000_000, pay_category: 'detailing' }
const SERVICES = [WASH, BASIC, CERAMIC]

const ticket = (n, plate, svc, status, extra = {}) => ({
  id: `b${n}`,
  branch: BRANCH,
  queue_number: n,
  vehicle_plate: plate,
  vehicle_make: 'Toyota',
  vehicle_model: 'Veloz',
  service_id: svc.id,
  service_name: svc.name,
  service_pay_category: svc.pay_category,
  status,
  customer_name: n === 1 ? 'Joax Cuady' : 'Walk-in',
  ...extra,
})

const TICKETS = [
  ticket(1, 'DB4135', WASH, 'for_payment'),
  ticket(2, 'ABC1234', BASIC, 'for_payment'),
  ticket(3, 'XYZ9876', WASH, 'for_payment'),
  ticket(4, 'LMN5555', WASH, 'for_payment'),
  ticket(5, 'QRS2468', BASIC, 'for_payment'),
  ticket(6, 'TUV1357', WASH, 'in_progress', { crew_names: 'Ana Reyes' }),
  ticket(7, 'WXY1122', BASIC, 'waiting'),
  ticket(8, 'CER0001', CERAMIC, 'completed', { id: 'b8' }),
]

const handoffFor = (t, svc) => ({ id: `h${t.queue_number}`, booking_id: t.id, bookings: { ...t, service_id: svc.id, services: svc } })
const lineFor = (t, svc) => buildHandoffCartLine({ handoff: handoffFor(t, svc), services: SERVICES })

/** Mirror what the server stores for a paid POS sale. */
function serverSale(id, payload, atHour) {
  const gross = payload.lines.reduce((s, l) => s + l.unit_price_minor * l.quantity, 0)
  const total = gross - payload.discount_minor
  return {
    id,
    branch: BRANCH,
    status: 'paid',
    payment_method: payload.payment_method,
    cash_minor: payload.cash_minor,
    gcash_minor: payload.gcash_minor,
    discount_minor: payload.discount_minor,
    total_minor: total,
    occurred_at: `${DAY}T${String(atHour).padStart(2, '0')}:15:00+08:00`,
    pos_handoff_id: payload.pos_handoff_id,
    sale_line_items: payload.lines.map((l) => ({
      item_type: l.item_type,
      name: l.name,
      line_total_minor: l.unit_price_minor * l.quantity,
      services: SERVICES.find((s) => s.id === l.service_id) || null,
    })),
  }
}

// Sale A: Joax, DB4135 — Premium wash, cash.
const cartA = [lineFor(TICKETS[0], WASH)]
const saleA = serverSale('sA', buildPosSalePayload({ branch: BRANCH, paymentMethod: 'cash', cart: cartA, activeHandoff: handoffFor(TICKETS[0], WASH) }), 9)
// Sale B: Basic wash, GCash.
const cartB = [lineFor(TICKETS[1], BASIC)]
const saleB = serverSale('sB', buildPosSalePayload({ branch: BRANCH, paymentMethod: 'gcash', paymentRef: 'GC123456', cart: cartB, activeHandoff: handoffFor(TICKETS[1], BASIC) }), 10)
// Sale C: Premium wash, split cash 200 + GCash 300.
const cartC = [lineFor(TICKETS[2], WASH)]
const saleC = serverSale('sC', buildPosSalePayload({ branch: BRANCH, paymentMethod: 'split', paymentRef: 'GC777777', cashMinor: 20_000, gcashMinor: 30_000, cart: cartC, activeHandoff: handoffFor(TICKETS[2], WASH) }), 11)
// Sale D: Premium wash, P50 owner-approved discount, cash.
const cartD = [lineFor(TICKETS[3], WASH)]
const saleD = serverSale('sD', buildPosSalePayload({ branch: BRANCH, paymentMethod: 'cash', cart: cartD, activeHandoff: handoffFor(TICKETS[3], WASH), discountReason: 'Loyal customer', discountMinor: 5_000 }), 13)
// Sale E: Basic wash paid by card, later refunded.
const cartE = [lineFor(TICKETS[4], BASIC)]
const saleE = { ...serverSale('sE', buildPosSalePayload({ branch: BRANCH, paymentMethod: 'card', paymentRef: 'CARD9999', cart: cartE, activeHandoff: handoffFor(TICKETS[4], BASIC) }), 14), status: 'refunded' }
// Sale F: ceramic coating, GCash (booking, not a queue handoff).
const saleF = serverSale('sF', buildPosSalePayload({ branch: BRANCH, paymentMethod: 'gcash', paymentRef: 'GC888888', cart: [buildHandoffCartLine({ handoff: handoffFor(TICKETS[7], CERAMIC), services: SERVICES })], activeHandoff: null }), 15)

const SALES = [saleA, saleB, saleC, saleD, saleE, saleF]

describe('Day sim 1 — crew clock in', () => {
  it('only present and late crew can be put on a car; the absent one cannot', () => {
    const model = getCrewAttendanceModel({ staffPool: STAFF, attendance: ATTENDANCE, busyStaff: [{ staff_id: 'c1', booking_status: 'in_progress' }] })
    assert.equal(model.presentCount, 3)
    assert.deepEqual(model.availableStaff.map((s) => s.staff_id).sort(), ['c2', 'c4'], 'Ana is on a bay, Carl is absent')
    assert.equal(model.onBayCount, 1)
    assert.deepEqual(model.absentStaff.map((s) => s.staff_id), ['c3'])
    assert.equal(model.absentStaff[0].attendance_status, 'absent')
    for (const row of ATTENDANCE) assert.equal(isAssignableAttendanceStatus(row.status), row.status !== 'absent')
  })

  it('a crew member who has not clocked in at all is not assignable either', () => {
    const model = getCrewAttendanceModel({ staffPool: STAFF, attendance: [{ staff_id: 'c1', status: 'present' }] })
    assert.equal(model.presentCount, 1)
    assert.equal(model.absentStaff.find((s) => s.staff_id === 'c2').attendance_status, 'not_checked_in')
  })

  it('late is judged in Manila time with a 5-minute grace after the shift start', () => {
    assert.equal(isLateVsShift('08:00', new Date('2026-12-22T00:06:00Z')), true, '08:06 Manila is late')
    assert.equal(isLateVsShift('08:00', new Date('2026-12-22T00:05:00Z')), false, '08:05 is inside the grace')
    assert.equal(isLateVsShift('08:00', new Date('2026-12-21T23:55:00Z')), false, '07:55 Manila is on time')
  })
})

describe('Day sim 2 — tickets and what the customer sees', () => {
  it('a ticket only moves forward one legal step at a time; sending to POS is a separate action', () => {
    assert.equal(canTransitionQueueStatus('waiting', 'in_progress'), true)
    assert.equal(canTransitionQueueStatus('in_progress', 'final_checking'), true)
    assert.equal(canTransitionQueueStatus('waiting', 'final_checking'), false, 'cannot skip the wash')
    assert.equal(canTransitionQueueStatus('for_payment', 'in_progress'), false, 'once at the cashier it is locked')
    assert.equal(canTransitionQueueStatus('completed', 'waiting'), false)
  })

  it('the customer stepper follows the ticket and ends at Payment', () => {
    const labels = ['waiting', 'in_progress', 'final_checking', 'for_payment'].map((s) => buildVisitProgress(s).label)
    assert.deepEqual(labels, ['Queued', 'Washing', 'Checking', 'Payment'])
    assert.equal(buildVisitProgress('completed').isComplete, true)
    assert.equal(buildVisitProgress('in_progress').currentIndex, 1)
  })

  it('the public queue counts only open tickets and never shows a name or plate', () => {
    const model = buildPublicQueueModel(TICKETS, BRANCH)
    assert.equal(model.counts.waiting, 1)
    assert.equal(model.counts.in_progress, 1)
    assert.equal(JSON.stringify(model).includes('DB4135'), false)
    assert.equal(JSON.stringify(model).includes('Joax'), false)
  })

  it('the shop TV puts each open car in exactly one lane and leaks no customer name or phone', () => {
    const rows = TICKETS.map((t) => ({ ...t, booking_id: t.id, customer_phone: '+639625294043' }))
    const tv = buildPublicTvBoardModel(rows, BRANCH)
    const plates = Object.values(tv.lanes).flat().map((c) => c.plate)
    assert.equal(new Set(plates).size, plates.length, 'no car appears twice on the TV')
    assert.ok(plates.includes('DB4135'), 'a car waiting at the cashier is still on the TV')
    assert.ok(!plates.includes('CER0001'), 'a completed job leaves the TV')
    const blob = JSON.stringify(tv)
    assert.equal(blob.includes('Joax'), false)
    assert.equal(blob.includes('9625294043'), false)
    assert.equal(tv.counts.total, tv.lanes.waiting.length + tv.lanes.in_progress.length + tv.lanes.for_payment.length)
  })

  it('the customer SMS names the car and the first name; a walk-in gets no fake name', () => {
    const named = renderQueueStatusSms('for_payment', TICKETS[0], () => 0)
    assert.match(named, /Joax/)
    const walkIn = renderQueueStatusSms('for_payment', TICKETS[1], () => 0)
    assert.doesNotMatch(walkIn, /Walk-in/i)
    assert.doesNotMatch(walkIn, /\{(Name|Car)\}/)
  })
})

describe('Day sim 3 — Team Lead sends the ticket to POS', () => {
  it('each ticket lands in the cart as one line priced from the ticket', () => {
    const cart = [lineFor(TICKETS[0], WASH)]
    assert.equal(cart.length, 1)
    assert.equal(cart[0].from_handoff, true)
    assert.equal(cart[0].unit_price_minor, 50_000)
    assert.equal(summarizePosCart(cart).totalMinor, 50_000)
  })

  it('the sale carries the ticket id so the same ticket cannot be paid twice', () => {
    assert.equal(saleA.pos_handoff_id, 'h1')
    assert.equal(new Set(SALES.map((s) => s.pos_handoff_id).filter(Boolean)).size, SALES.filter((s) => s.pos_handoff_id).length)
  })

  it('cash must cover the total; a split must add up to the total exactly', () => {
    assert.equal(cashTenderCoversTotal('cash', 50_000, 50_000), true)
    assert.equal(cashTenderCoversTotal('cash', 40_000, 50_000), false)
    const split = splitCashGcash({ totalMinor: 50_000, cashMinor: 20_000, gcashMinor: 30_000 })
    assert.equal(split.ok, true)
    assert.equal(splitCashGcash({ totalMinor: 50_000, cashMinor: 20_000, gcashMinor: 20_000 }).ok, false, 'a split that does not add up is refused')
  })

  it('the cart-level ad hoc discount cannot quietly cut a Team Lead ticket price', () => {
    const r = applyAdHocDiscount([lineFor(TICKETS[0], WASH)], { amountMinor: 5_000, reason: 'Loyal customer' })
    assert.equal(r.ok, false)
    assert.equal(r.cart[0].unit_price_minor, 50_000)
  })

  it('the discount comes off the sale total, and the sale total is what the customer pays', () => {
    assert.equal(saleD.discount_minor, 5_000)
    assert.equal(saleD.total_minor, 45_000)
  })
})

describe('Day sim 4 — end of day sheet adds up', () => {
  const PAID = SALES.filter((s) => s.status === 'paid')
  const paidTotal = PAID.reduce((s, r) => s + r.total_minor, 0)

  it('net sales = every paid sale; the refund is not counted', () => {
    const s = summarizeSheetSales(SALES)
    assert.equal(s.count, PAID.length)
    assert.equal(s.netMinor, paidTotal)
    assert.equal(s.refundsMinor, saleE.total_minor)
    assert.equal(s.discountsMinor, 5_000)
    assert.equal(s.netMinor, 50_000 + 35_000 + 50_000 + 45_000 + 1_000_000)
  })

  it('every peso of net sales lands in exactly one payment method', () => {
    const s = summarizeSheetSales(SALES)
    assert.equal(Object.values(s.byMethod).reduce((a, b) => a + b, 0), s.netMinor)
    assert.equal(s.byMethod.cash, 50_000 + 20_000 + 45_000, 'cash sale + split cash part + discounted sale')
    assert.equal(s.byMethod.gcash, 35_000 + 30_000 + 1_000_000, 'GCash sale + split GCash part + ceramic')
    assert.equal(s.byMethod.card, 0, 'the card sale was refunded')
  })

  const attendance = ATTENDANCE.map((a) => ({ ...a, full_name: STAFF.find((s) => s.id === a.staff_id).full_name, role: 'staff' }))
  const suggestions = suggestSalaries({ date: DAY, branch: BRANCH, sales: SALES, attendance, rules: { wash_pool_pct: 35 }, dailyRates: { c1: 0, c2: 0, c4: 0 } })

  it('salary suggestions skip the absent crew member and pay the late one less than on-time crew', () => {
    const ids = suggestions.map((x) => x.staff_id).sort()
    assert.deepEqual(ids, ['c1', 'c2', 'c4'])
    const by = Object.fromEntries(suggestions.map((x) => [x.staff_id, x.suggested_minor]))
    assert.ok(by.c1 > 0, 'on-time crew earn a wash-pool share')
    assert.ok(Math.abs(by.c1 - by.c4) <= 1, 'two on-time crew share equally (within a centavo of rounding)')
    assert.ok(by.c2 <= by.c1, 'late crew never earn more than on-time crew')
  })

  it('the wash pool is the pool percentage of car-wash LINE totals, so an owner-approved discount does not shrink crew pay', () => {
    // Current rule (open owner decision D-028): the pool is taken before the ticket discount.
    const washLinesGross = 50_000 + 35_000 + 50_000 + 50_000
    const poolMinor = Math.round((washLinesGross * 35) / 100)
    const paidOut = suggestions.reduce((s, x) => s + x.parts.wash_minor, 0)
    assert.ok(Math.abs(paidOut - poolMinor) <= suggestions.length, `paid ${paidOut} vs pool ${poolMinor}`)
  })

  const lines = [
    { kind: 'expense', description: 'Soap', account_id: 'a12', amount_minor: 50_000, paid_from: 'cash' },
    { kind: 'expense', description: 'Load', account_id: 'a13', amount_minor: 10_000, paid_from: 'gcash' },
    ...suggestions.map((x) => ({ kind: 'salary', staff_id: x.staff_id, suggested_minor: x.suggested_minor, amount_minor: x.suggested_minor, paid_from: 'cash' })),
    { kind: 'ca_release', staff_id: 'c2', amount_minor: 100_000 - 100_000 + 30_000, paid_from: 'cash' },
    { kind: 'ca_repay', staff_id: 'c4', amount_minor: 10_000, paid_from: 'cash' },
  ]
  const salaryTotal = suggestions.reduce((s, x) => s + x.suggested_minor, 0)

  it('cash left = cash sales - cash expenses - cash salaries - cash advances given + advances repaid', () => {
    const t = computeSheetTotals({ sales: SALES, lines })
    const cashSales = 50_000 + 20_000 + 45_000
    assert.equal(t.expectedCashMinor, cashSales - 50_000 - salaryTotal - 30_000 + 10_000)
    assert.equal(t.cashLeftMinor, t.expectedCashMinor)
  })

  it('GCash left = GCash sales - GCash expenses', () => {
    const t = computeSheetTotals({ sales: SALES, lines })
    assert.equal(t.gcashLeftMinor, 35_000 + 30_000 + 1_000_000 - 10_000)
  })

  it('a salary paid from GCash comes off GCash and leaves the cash drawer alone', () => {
    const base = computeSheetTotals({ sales: SALES, lines })
    const withGcashSalary = computeSheetTotals({ sales: SALES, lines: [...lines, { kind: 'salary', staff_id: 'c1', suggested_minor: 12_300, amount_minor: 12_300, paid_from: 'gcash' }] })
    assert.equal(withGcashSalary.expectedCashMinor, base.expectedCashMinor)
    assert.equal(withGcashSalary.gcashLeftMinor, base.gcashLeftMinor - 12_300)
    assert.equal(withGcashSalary.totalExpensesMinor, base.totalExpensesMinor + 12_300)
  })

  it('profit = net sales - cash advances given - expenses - salaries; advances are not an expense', () => {
    const t = computeSheetTotals({ sales: SALES, lines })
    assert.equal(t.totalSalesMinor, paidTotal - 30_000)
    assert.equal(t.totalExpensesMinor, 60_000 + salaryTotal)
    assert.equal(t.netProfitMinor, paidTotal - 30_000 - 60_000 - salaryTotal)
  })

  it('counted cash reports over/short against the expected drawer', () => {
    const exact = computeSheetTotals({ sales: SALES, lines })
    const over = computeSheetTotals({ sales: SALES, lines, countedCashMinor: exact.expectedCashMinor + 2_000 })
    const short = computeSheetTotals({ sales: SALES, lines, countedCashMinor: exact.expectedCashMinor - 5_000 })
    assert.equal(over.overShortMinor, 2_000)
    assert.equal(short.overShortMinor, -5_000)
    assert.equal(computeSheetTotals({ sales: SALES, lines }).overShortMinor, null, 'not counted yet is not zero')
  })

  it('the three roll-ups agree: sheet, sales summary and the floor money panel', () => {
    const sheet = computeSheetTotals({ sales: SALES, lines })
    const rollup = rollupSales(SALES)
    assert.equal(sheet.netMinor, rollup.netMinor)
    assert.equal(sheet.discountsMinor, rollup.discountsMinor)
    assert.equal(sheet.refundsMinor, rollup.refundsMinor)
    const floor = aggregateSalesFinancials(SALES)
    assert.equal(floor.total_sales_minor, sheet.netMinor, 'floor money total matches the sheet')
    assert.equal(floor.cash_sales_minor, sheet.byMethod.cash, 'cash includes the split cash part')
    assert.equal(floor.gcash_sales_minor, sheet.byMethod.gcash, 'GCash includes the split GCash part')
    assert.equal(floor.paid_count, sheet.count)
  })

  it('the close slip and checklist can be produced for the day without NaN', () => {
    const slip = closeOfDaySlip({ sheet: { sheet_date: DAY, branch_slug: BRANCH, status: 'draft' }, lines, sales: SALES, branchLabel: 'Bacoor' })
    assert.ok(slip)
    assert.equal(JSON.stringify(slip).includes('NaN'), false)
    const checklist = sheetChecklist({ sheet: { sheet_date: DAY, branch_slug: BRANCH }, lines, sales: SALES })
    assert.ok(checklist)
  })

  it('an empty day (no sales, no lines) is all zeros', () => {
    const t = computeSheetTotals({ sales: [], lines: [] })
    for (const key of ['netMinor', 'totalSalesMinor', 'netProfitMinor', 'expectedCashMinor', 'cashLeftMinor', 'gcashLeftMinor']) assert.equal(t[key], 0, key)
  })
})

describe('Day sim 5 — the day reaches each person\'s My pay', () => {
  const TL = { id: 't1', full_name: 'Tess Lead', role: 'team_lead' }
  const attendance = [
    ...ATTENDANCE.map((a) => ({ ...a, full_name: STAFF.find((x) => x.id === a.staff_id).full_name, role: 'staff' })),
    { staff_id: TL.id, status: 'present', full_name: TL.full_name, role: TL.role },
  ]
  // A Team Lead is paid a daily rate; crew earn the wash pool.
  const suggestions = suggestSalaries({ date: DAY, branch: BRANCH, sales: SALES, attendance, rules: { wash_pool_pct: 35 }, dailyRates: { c1: 0, c2: 0, c4: 0, t1: 80_000 } })
  const by = Object.fromEntries(suggestions.map((x) => [x.staff_id, x.suggested_minor]))
  // The Branch Admin lowers Ben's pay with a reason; the rest stay as suggested.
  const lines = suggestions.map((x, i) => ({
    id: `line-${i}`, sheet_id: 'sheet-day', kind: 'salary', staff_id: x.staff_id, suggested_minor: x.suggested_minor,
    amount_minor: x.staff_id === 'c2' ? x.suggested_minor - 2_000 : x.suggested_minor,
    reason: x.staff_id === 'c2' ? 'Came in late' : null, paid_from: 'cash',
  }))
  lines.push({ id: 'line-ca', sheet_id: 'sheet-day', kind: 'ca_release', staff_id: 'c2', amount_minor: 30_000, paid_from: 'cash' })

  let fake
  let db
  before(async () => {
    fake = await startFakeBackend({ tables: { daily_sheets: [{ id: 'sheet-day', branch: BRANCH, business_date: DAY, status: 'draft' }], daily_sheet_lines: lines } })
    db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  })
  after(async () => fake?.close())
  const setStatus = (status) => { fake.state.tables.daily_sheets[0].status = status }

  it('while the Branch Admin is still writing the sheet, nobody sees an amount that may change', async () => {
    setStatus('draft')
    for (const id of ['c1', 'c2', 'c4', 't1']) assert.deepEqual((await loadMyDayPay(db, id, { since: DAY })).days, [], id)
  })

  it('once submitted, each person sees their own line as waiting for approval', async () => {
    setStatus('submitted')
    const ana = await loadMyDayPay(db, 'c1', { since: DAY })
    assert.equal(ana.days.length, 1)
    assert.equal(ana.days[0].state, 'waiting')
    assert.equal(ana.waiting_minor, by.c1)
    assert.equal(ana.paid_minor, 0)
  })

  it('once approved it is paid: crew get their pool share, the Team Lead the daily rate, the absent one nothing', async () => {
    setStatus('approved')
    for (const id of ['c1', 'c4', 't1']) {
      const me = await loadMyDayPay(db, id, { since: DAY })
      assert.equal(me.paid_minor, by[id], id)
      assert.equal(me.days[0].state, 'paid', id)
    }
    assert.equal(by.t1, 80_000 + (suggestions.find((x) => x.staff_id === 't1').parts.wash_minor), 'TL = daily rate + any pool share')
    assert.deepEqual((await loadMyDayPay(db, 'c3', { since: DAY })).days, [], 'absent: no pay line')
  })

  it('a lowered amount shows what was paid, the suggestion and the reason; a cash advance is not pay', async () => {
    const ben = await loadMyDayPay(db, 'c2', { since: DAY })
    assert.equal(ben.days.length, 1)
    assert.equal(ben.paid_minor, by.c2 - 2_000)
    assert.equal(ben.days[0].suggested_minor, by.c2)
    assert.equal(ben.days[0].reason, 'Came in late')
  })

  it('what everyone sees adds up to the salaries on the sheet, so My pay and the drawer agree', async () => {
    let seen = 0
    for (const id of ['c1', 'c2', 'c3', 'c4', 't1']) seen += (await loadMyDayPay(db, id, { since: DAY })).paid_minor
    const sheet = computeSheetTotals({ sales: SALES, lines })
    const salaries = lines.filter((l) => l.kind === 'salary').reduce((sum, l) => sum + l.amount_minor, 0)
    assert.equal(seen, salaries)
    assert.ok(sheet.totalExpensesMinor >= salaries, 'salaries are counted in the sheet expenses')
  })
})
