/**
 * Crew, Team Leads and detailers are paid per day on the Daily Sheet. Until 24 Dec 2026 they could
 * not see that pay anywhere: Daily Sheets are hidden from them by the database rules and the
 * Payslips page is for monthly staff. loadMyDayPay reads, with the server's key, only the signed-in
 * person's own salary lines, and only from sheets that were submitted or approved.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startFakeBackend } from './helpers/fakeBackend.js'

let fake
let db
let loadMyDayPay

const sheet = (id, business_date, status, branch = 'bacoor') => ({ id, branch, business_date, status })
const salary = (id, sheet_id, staff_id, amount_minor, extra = {}) => ({
  id, sheet_id, staff_id, kind: 'salary', amount_minor, suggested_minor: amount_minor, reason: null, paid_from: 'cash', ...extra,
})

before(async () => {
  fake = await startFakeBackend({ tables: {} })
  db = createClient(fake.url, 'fake-service-key', { auth: { persistSession: false, autoRefreshToken: false } })
  ;({ loadMyDayPay } = await import('../server/myDayPayApi.mjs'))
})
after(async () => fake?.close())
beforeEach(() => {
  fake.state.tables = {
    daily_sheets: [
      sheet('s-20', '2026-12-20', 'approved'),
      sheet('s-21', '2026-12-21', 'approved'),
      sheet('s-22', '2026-12-22', 'submitted'),
      sheet('s-23', '2026-12-23', 'draft'),
      sheet('s-24', '2026-12-24', 'returned'),
      sheet('s-bat', '2026-12-21', 'approved', 'batangas'),
    ],
    daily_sheet_lines: [
      salary('l1', 's-20', 'crew-1', 155000),
      salary('l2', 's-21', 'crew-1', 120000, { suggested_minor: 150000, reason: 'Left at 2 pm', paid_from: 'gcash' }),
      salary('l3', 's-22', 'crew-1', 160000),
      salary('l4', 's-23', 'crew-1', 999900),
      salary('l5', 's-24', 'crew-1', 888800),
      salary('l6', 's-21', 'crew-2', 150000),
      salary('l7', 's-bat', 'crew-1', 70000),
      { id: 'l8', sheet_id: 's-21', staff_id: 'crew-1', kind: 'ca_release', amount_minor: 50000, paid_from: 'cash' },
    ],
  }
})

describe('My pay for day crew', () => {
  it('lists only my own salary lines from approved and submitted sheets, newest first', async () => {
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-12-01' })
    assert.deepEqual(
      out.days.map((d) => [d.business_date, d.branch, d.amount_minor, d.state]),
      [
        ['2026-12-22', 'bacoor', 160000, 'waiting'],
        ['2026-12-21', 'bacoor', 120000, 'paid'],
        ['2026-12-21', 'batangas', 70000, 'paid'],
        ['2026-12-20', 'bacoor', 155000, 'paid'],
      ],
    )
  })

  it('never shows a draft or returned sheet: the Branch Admin may still change those amounts', async () => {
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-12-01' })
    assert.ok(!out.days.some((d) => [999900, 888800].includes(d.amount_minor)))
  })

  it('totals what was approved (paid) apart from what waits for approval', async () => {
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-12-01' })
    assert.equal(out.paid_minor, 155000 + 120000 + 70000)
    assert.equal(out.waiting_minor, 160000)
  })

  it('shows a changed amount with the suggestion and the reason, and how it was paid', async () => {
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-12-01' })
    const changed = out.days.find((d) => d.business_date === '2026-12-21' && d.branch === 'bacoor')
    assert.equal(changed.suggested_minor, 150000)
    assert.equal(changed.reason, 'Left at 2 pm')
    assert.equal(changed.paid_from, 'gcash')
  })

  it('a cash advance on the same sheet is not pay', async () => {
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-12-01' })
    assert.ok(!out.days.some((d) => d.amount_minor === 50000))
  })

  it('someone with no lines gets an empty list, not an error', async () => {
    const out = await loadMyDayPay(db, 'nobody', { since: '2026-12-01' })
    assert.deepEqual(out, { days: [], paid_minor: 0, waiting_minor: 0, since: '2026-12-01' })
  })

  it('respects the start date', async () => {
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-12-21' })
    assert.ok(out.days.every((d) => d.business_date >= '2026-12-21'))
    assert.equal(out.days.length, 3)
  })
})

describe('My pay stays fast and within URL limits as history grows', () => {
  it('a year of daily pay at several branches loads with short requests and only recent days', async () => {
    const sheets = []
    const lines = []
    for (let i = 0; i < 400; i++) {
      const d = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10)
      for (const branch of ['bacoor', 'batangas', 'dasma', 'imus']) {
        const id = `00000000-0000-4000-8000-${String(i).padStart(6, '0')}${branch.slice(0, 6).padEnd(6, '0')}`
        sheets.push(sheet(id, d, 'approved', branch))
        if (branch === 'bacoor') lines.push(salary(`l-${i}`, id, 'crew-1', 150000))
      }
    }
    fake.state.tables = { daily_sheets: sheets, daily_sheet_lines: lines }
    fake.state.requests = []
    const out = await loadMyDayPay(db, 'crew-1', { since: '2026-11-10' })
    const expected = sheets.filter((s) => s.branch === 'bacoor' && s.business_date >= '2026-11-10').length
    assert.equal(out.days.length, expected)
    assert.equal(out.paid_minor, expected * 150000)
    const longest = Math.max(...fake.state.requests.map((r) => r.urlLength))
    assert.ok(longest < 6000, `longest request URL was ${longest} characters`)
  })
})
