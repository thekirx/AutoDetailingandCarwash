// Live, read-only (J27): the Owner dashboard (Floor Insight, /operations/dashboard for the Owner and ASA) shows
// (an assistant owner sees it too since 28 Dec) Gross sales, Net sales and Transactions that equal the sales rows they come from. The screen adds the rows up
// in the browser (floorMoneyBreakdown); this test sums the same `sales` rows itself, with the same signed-in
// account (row-level security applies to both), for the same Manila date range, and also checks Net sales
// against the daily_sales_summary view that the other staff dashboards read. Only the Branch and Timeline
// filters are changed; nothing is written.
//
//   node e2e/run.mjs vercel -- e2e/live/dashboard-numbers --project=desktop-1440 --workers=1
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'

const LIVE = (process.env.E2E_TARGET || 'mock') !== 'mock'
const all = personas({ perBranch: false })
const people = all.filter((p) => p.id === 'boss')
// Floor Insight is Owner-only (canAccessFloorBoard; OWNER_ONLY_ROUTES in tests/assistantGrantsEditor.test.js).
const asa = all.find((p) => p.id === 'asa')

const manilaToday = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
const digits = (s) => String(s || '').replace(/[^\d]/g, '')
const peso = (minor) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)

async function readAll(request, token, path, params) {
  const headers = { apikey: process.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }
  const rows = []
  for (let from = 0; ; from += 1000) {
    const res = await request.get(`${process.env.VITE_SUPABASE_URL}/rest/v1/${path}?${params}`, { headers: { ...headers, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } })
    expect(res.ok(), `${path} read ${res.status()}`).toBeTruthy()
    const page = await res.json()
    rows.push(...page)
    if (page.length < 1000) break
  }
  return rows
}

// Independent truth from the raw rows (same rules as rollupSales: refunded sales count in gross, not in net).
async function truthFor(request, token, { start, end, branch }) {
  const q = new URLSearchParams({ select: 'status,total_minor,discount_minor', status: 'in.(paid,refunded)', and: `(occurred_at.gte.${start}T00:00:00+08:00,occurred_at.lte.${end}T23:59:59.999+08:00)`, order: 'id' })
  if (branch !== 'all') q.set('branch', `eq.${branch}`)
  const rows = await readAll(request, token, 'sales', q)
  const paid = rows.filter((r) => r.status === 'paid')
  const v = new URLSearchParams({ select: 'total_sales_minor,paid_count', and: `(sale_date.gte.${start},sale_date.lte.${end})` })
  if (branch !== 'all') v.set('branch', `eq.${branch}`)
  const view = await readAll(request, token, 'daily_sales_summary', v)
  return {
    gross: rows.reduce((s, r) => s + Number(r.total_minor || 0) + Number(r.discount_minor || 0), 0),
    net: paid.reduce((s, r) => s + Number(r.total_minor || 0), 0),
    count: paid.length,
    refunds: rows.length - paid.length,
    discounts: rows.reduce((s, r) => s + Number(r.discount_minor || 0), 0),
    viewNet: view.reduce((s, r) => s + Number(r.total_sales_minor || 0), 0),
    viewCount: view.reduce((s, r) => s + Number(r.paid_count || 0), 0),
  }
}

const kpi = (page, label) => page.locator('p', { hasText: new RegExp(`^${label}$`) }).first().locator('xpath=..').locator('p.tabular-nums').first()

test.describe('Owner dashboard numbers match their sales (J27) @journey @desktop-only', () => {
  test.skip(!LIVE, 'live data check: run against a live target')
  test.use({ timezoneId: 'Asia/Manila' })

  for (const persona of people) {
    test.describe(persona.id, () => {
      test.use({ profile: persona.profile, persona })

      test(`${persona.id}: this month and 1 Sep to 30 Nov, all branches and Bacoor @p:${persona.id}`, async ({ page, backend }) => {
        test.setTimeout(300_000)
        await page.goto('/operations/dashboard')
        await expect(page.getByRole('heading', { name: 'Floor Insight', level: 1 })).toBeVisible({ timeout: 90_000 })
        const token = backend.session.access_token
        const timeline = page.getByRole('combobox', { name: 'Timeline', exact: true })
        const today = manilaToday()
        // "This month" (live, small) and a fixed past range with many sales, refunds and discounts.
        const ranges = [
          { name: 'month', start: `${today.slice(0, 8)}01`, end: today },
          { name: 'custom', start: '2026-09-01', end: '2026-11-30' },
        ]
        for (const r of ranges) {
          await timeline.selectOption(r.name)
          if (r.name === 'custom') {
            await page.getByLabel('From', { exact: true }).fill(r.start)
            await page.getByLabel('To', { exact: true }).fill(r.end)
          }
          for (const branch of ['all', 'bacoor']) {
            await page.getByRole('combobox', { name: 'Branch', exact: true }).selectOption(branch)
            const t = await truthFor(page.request, token, { start: r.start, end: r.end, branch })
            // The two read paths agree before the screen is judged.
            expect(t.viewNet, `${branch}: daily_sales_summary net = sales rows net`).toBe(t.net)
            expect(t.viewCount, `${branch}: daily_sales_summary paid count = sales rows`).toBe(t.count)
            for (const [label, want] of [['Gross sales', digits(peso(t.gross))], ['Net sales', digits(peso(t.net))], ['Transactions', String(t.count)]]) {
              await expect.poll(async () => digits(await kpi(page, label).textContent({ timeout: 5_000 }).catch(() => '')), { message: `${r.start}..${r.end} ${branch}: ${label}`, timeout: 60_000 }).toBe(want)
            }
            test.info().annotations.push({ type: 'checked', description: `${branch} ${r.start}..${r.end}: gross ${peso(t.gross)}, net ${peso(t.net)}, ${t.count} paid, ${t.refunds} refunded, discounts ${peso(t.discounts)}` })
          }
        }
        await page.screenshot({ path: test.info().outputPath('floor-insight-month.png'), fullPage: false })
      })
    })
  }

  test.describe('asa', () => {
    test.use({ profile: asa.profile, persona: asa })
    // Owner decision 28 Dec 2026 (tests/rbacMatrix.test.js): an assistant owner sees Floor Insight while the Month KPI grant
    // (kpi_all) is on, which is the default. The refusal when that grant is off is proven in tests/rbacMatrix.test.js.
    test('asa: sees Floor Insight with its sales cards while kpi_all is on (28 Dec decision) @p:asa', async ({ page, backend }) => {
      expect(backend.session?.access_token, 'ASA signed in').toBeTruthy()
      await page.goto('/operations/dashboard')
      await expect(page.getByRole('heading', { name: 'Floor Insight', level: 1 })).toBeVisible({ timeout: 60_000 })
      await expect(page.getByText('Gross sales', { exact: true })).toBeVisible({ timeout: 60_000 })
      await expect(page.getByRole('heading', { name: 'Lane closed' })).toHaveCount(0)
    })
  })
})
