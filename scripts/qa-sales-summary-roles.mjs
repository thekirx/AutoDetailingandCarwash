/** Real Auth/PostgREST comparison of reporting view to each actor's own sales rows. Read only. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT } from '../src/lib/demoAccounts.js'

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
for (const [key, value] of Object.entries(env)) if (key.startsWith('VITE_DEMO_PASSWORD_')) process.env[key] = value
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
assert.ok(url && key, 'Supabase URL and public key required')
const before = process.env.QA_EXPECT_EXPOSURE === '1'
const out = `e2e-evidence/qa-2026-12-13/sales-summary-roles-${before ? 'before' : 'after'}.json`
mkdirSync('e2e-evidence/qa-2026-12-13', { recursive: true })
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const rows = []
const day = process.env.QA_REPORT_DAY || '2026-09-05'
const start = new Date(`${day}T00:00:00+08:00`)
assert.ok(Number.isFinite(start.getTime()), 'Invalid QA_REPORT_DAY')
const end = new Date(start.getTime() + 86400000)
const actors = [...OPS_DEMO_ACCOUNTS, { ...CUSTOMER_DEMO_ACCOUNT, id: 'customer' }]
const wanted = process.env.QA_PERSONAS?.split(',')
for (const actor of actors.filter(a => !wanted || wanted.includes(a.id))) {
  const row = { actor: actor.id, day }
  const sb = createClient(url, key, opts)
  try {
    const password = actor.id === 'customer' ? CUSTOMER_DEMO_ACCOUNT.password : actor.password
    assert.ok(password, 'Missing local QA account credential')
    const signed = await sb.auth.signInWithPassword({ email: actor.email, password })
    assert.equal(signed.error, null, 'QA actor sign-in failed')
    const sales = []
    for (let offset = 0; ; offset += 500) {
      assert.ok(offset < 10000, 'Fixture day is too large for this bounded comparison')
      const result = await sb.from('sales').select('id,branch,status,total_minor,occurred_at')
        .gte('occurred_at', start.toISOString()).lt('occurred_at', end.toISOString())
        .order('id').range(offset, offset + 499)
      assert.equal(result.error, null, 'Scoped sales read failed')
      sales.push(...result.data)
      if (result.data.length < 500) break
    }
    const expected = new Map()
    for (const sale of sales) {
      const aggregate = expected.get(sale.branch) || { branch: sale.branch, count: 0, paid: 0, total: 0 }
      aggregate.count++
      if (sale.status === 'paid') { aggregate.paid++; aggregate.total += Number(sale.total_minor) }
      expected.set(sale.branch, aggregate)
    }
    const summary = await sb.from('daily_sales_summary')
      .select('branch,transaction_count,paid_count,total_sales_minor').eq('sale_date', day).order('branch')
    assert.equal(summary.error, null, 'Reporting view failed for signed-in actor')
    const actual = summary.data.map(r => ({ branch: r.branch, count: Number(r.transaction_count), paid: Number(r.paid_count), total: Number(r.total_sales_minor) }))
    const allowed = [...expected.values()].sort((a,b) => a.branch.localeCompare(b.branch))
    row.visibleSales = sales.length
    row.allowedBranchCount = allowed.length
    row.summaryBranchCount = actual.length
    row.matchesScopedSales = JSON.stringify(actual) === JSON.stringify(allowed)
    if (!before) assert.deepEqual(actual, allowed, 'View exposed rows or changed totals relative to actor-scoped sales')
    row.result = 'Pass'
  } catch (error) { row.result = 'Fail'; row.error = error.message }
  finally { await sb.auth.signOut({ scope: 'local' }).catch(() => {}) }
  rows.push(row)
  writeFileSync(out, JSON.stringify(rows, null, 2))
  console.log(`${row.result}: ${actor.id}; parity=${row.matchesScopedSales ?? 'unverified'}`)
}
const anon = createClient(url, key, opts)
const anonymous = await anon.from('daily_sales_summary').select('branch').eq('sale_date', day).limit(1)
const anonRow = { actor: 'anonymous', denied: Boolean(anonymous.error), result: before || anonymous.error ? 'Pass' : 'Fail' }
rows.push(anonRow)
writeFileSync(out, JSON.stringify(rows, null, 2))
assert.ok(rows.every(r => r.result === 'Pass'), 'Reporting-role proof incomplete or failing; inspect redacted receipt')
assert.ok(rows.some(r => r.visibleSales > 0), 'Fixture day has no visible sales; an empty comparison is not parity evidence')
if (before) assert.ok(rows.some(r => r.matchesScopedSales === false) && !anonRow.denied, 'Expected exposure was not reproduced')
