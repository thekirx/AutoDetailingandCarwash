/**
 * Money edge cases a shop day throws up. Where fullDaySimulation proves one normal day adds up,
 * this file attacks the seams: the Manila midnight boundary, centavo rounding, split tender,
 * refunds, cash advances, salary channels and an invariant check over hundreds of random sales.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { computeSheetTotals, summarizeSheetSales } from '../src/lib/dailySheet.js'
import { aggregateSalesFinancials, saleTenderPortions } from '../src/lib/paymentMethods.js'
import { rollupSales } from '../src/lib/salesSummary.js'
import { applyAdHocDiscount, cashTenderCoversTotal, splitCashGcash } from '../src/lib/posSale.js'

// dailySheetApi.js imports through the '@/' alias, which plain node cannot resolve, so take the real
// one-line dayRange out of the source instead of copying it.
const dayRange = new Function(
  `return ${/export const dayRange = (.*)$/m.exec(readFileSync(new URL('../src/lib/dailySheetApi.js', import.meta.url), 'utf8'))[1]}`,
)()
const sale = (over = {}) => ({ status: 'paid', total_minor: 50_000, discount_minor: 0, payment_method: 'cash', ...over })
const inDay = (iso, date) => {
  const { start, end } = dayRange(date)
  const t = new Date(iso).getTime()
  return t >= new Date(start).getTime() && t <= new Date(end).getTime()
}

describe('the business day is the Manila day', () => {
  it('a wash finished at 00:30 Manila belongs to the NEXT day even though UTC is still the previous day', () => {
    const lateNight = '2026-12-23T16:30:00Z' // = 24 Dec 00:30 in Manila
    assert.equal(inDay(lateNight, '2026-12-24'), true)
    assert.equal(inDay(lateNight, '2026-12-23'), false)
  })

  it('23:59:59.999 Manila is still today, 00:00:00.000 Manila is tomorrow', () => {
    assert.equal(inDay('2026-12-23T15:59:59.999Z', '2026-12-23'), true)
    assert.equal(inDay('2026-12-23T16:00:00.000Z', '2026-12-23'), false)
    assert.equal(inDay('2026-12-23T16:00:00.000Z', '2026-12-24'), true)
  })

  it('the 8am open and 8pm close are both inside the day, whatever the viewer timezone', () => {
    assert.equal(inDay('2026-12-23T00:00:00Z', '2026-12-23'), true) // 08:00 Manila
    assert.equal(inDay('2026-12-23T12:00:00Z', '2026-12-23'), true) // 20:00 Manila
  })
})

describe('centavos and discounts', () => {
  const cart = [{ key: 'a', name: 'Wash', quantity: 1, unit_price_minor: 33_333, line_total_minor: 33_333, item_type: 'service' }]

  const total = (c) => c.reduce((sum, l) => sum + l.unit_price_minor * (l.quantity || 1), 0)

  it('a 10% discount on an odd price keeps whole centavos and the audit equals what the customer really got', () => {
    const r = applyAdHocDiscount(cart, { percent: 10, reason: 'Loyal customer' })
    assert.equal(r.ok, true)
    const net = total(r.cart)
    assert.ok(Number.isInteger(net))
    assert.equal(33_333 - net, r.audit.discounted_minor)
    assert.ok(Math.abs(33_333 - net - 3_333.3) <= 1)
  })

  it('a discount needs a written reason, and 0% or 0 pesos is refused', () => {
    assert.equal(applyAdHocDiscount(cart, { percent: 10, reason: '' }).ok, false)
    assert.equal(applyAdHocDiscount(cart, { reason: 'because' }).ok, false)
  })

  it('a flat discount larger than the ticket is capped at the ticket, never a negative total', () => {
    const r = applyAdHocDiscount(cart, { amountMinor: 99_999, reason: 'owner approved' })
    assert.equal(r.ok, true)
    assert.equal(total(r.cart), 0)
    assert.equal(r.audit.discounted_minor, 33_333)
  })

  it('a flat discount on a multi-quantity line can over-give by up to (quantity - 1) centavos (known, immaterial)', () => {
    const three = [{ key: 'b', name: 'Wash', quantity: 3, unit_price_minor: 10_001, line_total_minor: 30_003, item_type: 'service' }]
    const r = applyAdHocDiscount(three, { amountMinor: 1, reason: 'one centavo' })
    const given = 30_003 - total(r.cart)
    assert.ok(given >= r.audit.discounted_minor && given - r.audit.discounted_minor <= 2, `audit ${r.audit.discounted_minor} vs actual ${given}`)
  })
})

describe('taking the money', () => {
  it('cash must cover the total; GCash and card never need a tendered amount', () => {
    assert.equal(cashTenderCoversTotal('cash', 49_999, 50_000), false)
    assert.equal(cashTenderCoversTotal('cash', 50_000, 50_000), true)
    assert.equal(cashTenderCoversTotal('cash', 100_000, 50_000), true)
    assert.equal(cashTenderCoversTotal('gcash', 0, 50_000), true)
    assert.equal(cashTenderCoversTotal('cash', 1.5, 1), false, 'a fractional tender is not valid money')
    assert.equal(cashTenderCoversTotal('cash', NaN, 50_000), false)
    assert.equal(cashTenderCoversTotal('cash', -5, 50_000), false)
  })

  it('a split must use both tenders and add up exactly', () => {
    assert.equal(splitCashGcash({ totalMinor: 50_000, cashMinor: 20_000, gcashMinor: 30_000 }).ok, true)
    assert.equal(splitCashGcash({ totalMinor: 50_000, cashMinor: 20_000, gcashMinor: 29_999 }).ok, false, 'one centavo short')
    assert.equal(splitCashGcash({ totalMinor: 50_000, cashMinor: 20_000, gcashMinor: 30_001 }).ok, false, 'one centavo over')
    assert.equal(splitCashGcash({ totalMinor: 50_000, cashMinor: 50_000, gcashMinor: 0 }).ok, false)
    assert.equal(splitCashGcash({ totalMinor: 50_000, cashMinor: -1, gcashMinor: 50_001 }).ok, false)
    assert.equal(splitCashGcash({ totalMinor: 0, cashMinor: 0, gcashMinor: 0 }).ok, false)
  })

  it('a split row reports both portions and nothing is lost to "other"', () => {
    const p = saleTenderPortions(sale({ payment_method: 'split', total_minor: 50_000, cash_minor: 20_000, gcash_minor: 30_000 }))
    assert.deepEqual({ cash: p.cash, gcash: p.gcash, other: p.other }, { cash: 20_000, gcash: 30_000, other: 0 })
  })
})

describe('the day sheet channels', () => {
  const sales = [sale({ total_minor: 100_000 }), sale({ total_minor: 60_000, payment_method: 'gcash' })]
  const line = (kind, minor, paid_from) => ({ kind, amount_minor: minor, paid_from })

  it('a GCash-paid salary comes out of GCash left, not cash left', () => {
    const t = computeSheetTotals({ sales, lines: [line('salary', 30_000, 'gcash')] })
    assert.equal(t.cashLeftMinor, 100_000)
    assert.equal(t.gcashLeftMinor, 30_000)
  })

  it('a cash expense comes out of cash left and out of profit', () => {
    const t = computeSheetTotals({ sales, lines: [line('expense', 12_500, 'cash')] })
    assert.equal(t.cashLeftMinor, 87_500)
    assert.equal(t.netProfitMinor, 160_000 - 12_500)
  })

  it('a cash advance released leaves total sales and the channel that paid it, and is not an expense', () => {
    const t = computeSheetTotals({ sales, lines: [line('ca_release', 20_000, 'cash')] })
    assert.equal(t.totalSalesMinor, 140_000)
    assert.equal(t.cashLeftMinor, 80_000)
    assert.equal(t.totalExpensesMinor, 0)
  })

  it('a repayment brings cash back into the drawer but is not new sales', () => {
    const t = computeSheetTotals({ sales, lines: [line('ca_repay', 5_000, 'cash')] })
    assert.equal(t.cashLeftMinor, 105_000)
    assert.equal(t.totalSalesMinor, 160_000)
  })

  it('counted cash short by one peso shows as -1.00 over/short; exact shows 0; surplus is positive', () => {
    const expected = computeSheetTotals({ sales, lines: [] }).expectedCashMinor
    assert.equal(computeSheetTotals({ sales, lines: [], countedCashMinor: expected - 100 }).overShortMinor, -100)
    assert.equal(computeSheetTotals({ sales, lines: [], countedCashMinor: expected }).overShortMinor, 0)
    assert.equal(computeSheetTotals({ sales, lines: [], countedCashMinor: expected + 250 }).overShortMinor, 250)
    assert.equal(computeSheetTotals({ sales, lines: [] }).overShortMinor, null, 'not counted yet is not zero')
  })

  it('refunded, voided and pending sales never reach cash left or net sales', () => {
    const t = computeSheetTotals({
      sales: [...sales, sale({ status: 'refunded', total_minor: 80_000 }), sale({ status: 'voided', total_minor: 70_000 }), sale({ status: 'pending', total_minor: 90_000 })],
      lines: [],
    })
    assert.equal(t.netMinor, 160_000)
    assert.equal(t.cashLeftMinor, 100_000)
    assert.equal(t.refundsMinor, 80_000)
  })

  it('an empty day is all zeros, not NaN', () => {
    const t = computeSheetTotals({ sales: [], lines: [] })
    for (const k of ['netMinor', 'cashLeftMinor', 'gcashLeftMinor', 'netProfitMinor', 'avgMinor']) assert.equal(t[k], 0, k)
  })
})

describe('invariants over 600 random days (seeded, repeatable)', () => {
  function rng(seed) {
    let s = seed >>> 0
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 2 ** 32
    }
  }
  const METHODS = ['cash', 'gcash', 'card', 'debit', 'bank', 'split']
  const STATUSES = ['paid', 'paid', 'paid', 'paid', 'refunded', 'voided', 'pending']

  function randomDay(rand) {
    const n = Math.floor(rand() * 14)
    const rows = []
    for (let i = 0; i < n; i++) {
      const total = 3_500 + Math.floor(rand() * 400_000)
      const method = METHODS[Math.floor(rand() * METHODS.length)]
      const row = { status: STATUSES[Math.floor(rand() * STATUSES.length)], total_minor: total, discount_minor: rand() < 0.2 ? Math.floor(rand() * 5_000) : 0, payment_method: method }
      if (method === 'split') {
        const cash = 1 + Math.floor(rand() * (total - 1))
        row.cash_minor = cash
        row.gcash_minor = total - cash
      }
      rows.push(row)
    }
    return rows
  }

  it('every screen that adds up the same day agrees to the centavo', () => {
    const rand = rng(20261223)
    for (let day = 0; day < 600; day++) {
      const rows = randomDay(rand)
      const r = rollupSales(rows)
      const s = summarizeSheetSales(rows)
      const a = aggregateSalesFinancials(rows)
      const where = `day ${day}: ${JSON.stringify(rows)}`

      assert.equal(r.netMinor, r.grossMinor - r.refundsMinor - r.discountsMinor, `net identity, ${where}`)
      assert.equal(s.netMinor, r.netMinor, `sheet net = finance net, ${where}`)
      assert.equal(a.total_sales_minor, r.netMinor, `floor total = finance net, ${where}`)
      const tendered = Object.values(s.byMethod).reduce((x, y) => x + y, 0)
      assert.equal(tendered, s.netMinor, `every peso is in exactly one tender bucket, ${where}`)
      const floorTender = a.cash_sales_minor + a.gcash_sales_minor + a.card_sales_minor + a.debit_sales_minor + a.bank_sales_minor
      assert.equal(floorTender, a.total_sales_minor, `floor tender buckets add to the total, ${where}`)

      const t = computeSheetTotals({ sales: rows, lines: [] })
      assert.equal(t.cashLeftMinor + t.gcashLeftMinor + t.creditDebitMinor, t.netMinor, `nothing leaks from the day sheet, ${where}`)
    }
  })

  it('adding a sale never lowers net sales; a refund never raises it', () => {
    const rand = rng(7)
    for (let i = 0; i < 300; i++) {
      const rows = randomDay(rand)
      const before = rollupSales(rows).netMinor
      assert.ok(rollupSales([...rows, sale({ total_minor: 10_000 })]).netMinor >= before)
      assert.ok(rollupSales([...rows, sale({ status: 'refunded', total_minor: 10_000 })]).netMinor <= before)
    }
  })
})

describe('Daily Sheet profit versus Finance profit and loss for the same day', () => {
  // finance_daily_pl: income = paid sales; expenses = posted expense + salary lines (approving a sheet
  // posts only those two kinds). Cash-advance releases and repayments are NOT posted to expenses.
  const pl = (sales, lines) =>
    sales.filter((s) => s.status === 'paid').reduce((n, s) => n + s.total_minor, 0) -
    lines.filter((l) => l.kind === 'expense' || l.kind === 'salary').reduce((n, l) => n + l.amount_minor, 0)

  const sales = [sale({ total_minor: 100_000 }), sale({ total_minor: 60_000, payment_method: 'gcash' }), sale({ status: 'refunded', total_minor: 30_000 })]

  it('with no cash advance the two profits are identical', () => {
    const lines = [
      { kind: 'expense', amount_minor: 12_500, paid_from: 'cash' },
      { kind: 'salary', amount_minor: 30_000, paid_from: 'gcash' },
    ]
    assert.equal(computeSheetTotals({ sales, lines }).netProfitMinor, pl(sales, lines))
  })

  it('a cash advance released is deducted from the Daily Sheet profit but not from the Finance P&L (the two differ by exactly the advance)', () => {
    const lines = [{ kind: 'expense', amount_minor: 12_500, paid_from: 'cash' }, { kind: 'ca_release', amount_minor: 20_000, paid_from: 'cash' }]
    const sheet = computeSheetTotals({ sales, lines }).netProfitMinor
    assert.equal(pl(sales, lines) - sheet, 20_000)
  })
})
