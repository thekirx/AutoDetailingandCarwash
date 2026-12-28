/**
 * The written money rules must stay the rules the code runs.
 *
 * docs/OPS/MONEY-CONTRACT.md holds the drawer formula the owner signed off
 * (21 Oct 2026). This test runs that formula block, line by line, against
 * computeSheetTotals on many generated days. If either side changes alone,
 * this fails. docs/system/FINANCE.md must describe every Finance tab.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { computeSheetTotals, summarizeSheetSales } from '../src/lib/dailySheet.js'
import { FINANCE_TABS } from '../src/lib/financeData.js'
import { visibleFinanceTabs } from '../src/lib/financeCorporate.js'

const contract = readFileSync('docs/OPS/MONEY-CONTRACT.md', 'utf8')

function drawerFormulaLines() {
  const section = contract.split('## Drawer formula (locked)')[1]
  assert.ok(section, 'MONEY-CONTRACT.md has a "Drawer formula (locked)" section')
  const block = section.split('```')[1]
  return block
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [name, expr] = l.split('=').map((s) => s.trim())
      return { name, expr }
    })
}

// Contract name → computeSheetTotals field.
const OUTPUT = {
  total_cash_transaction: 'cashTransactionMinor',
  total_gcash_transaction: 'gcashTransactionMinor',
  cash_left: 'cashLeftMinor',
  gcash_left: 'gcashLeftMinor',
  expected_cash: 'expectedCashMinor',
  over_short: 'overShortMinor',
  total_sales: 'totalSalesMinor',
  total_expenses: 'totalExpensesMinor',
  net_profit: 'netProfitMinor',
  credit_debit: 'creditDebitMinor',
}

function rng(seed) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

function makeDay(seed) {
  const r = rng(seed)
  const peso = (max) => Math.round(r() * max) * 100
  const methods = ['cash', 'gcash', 'card', 'debit', 'bank', 'split', '']
  const sales = Array.from({ length: 1 + Math.floor(r() * 8) }, (_, i) => {
    const total = peso(3000) + 100
    const method = methods[Math.floor(r() * methods.length)]
    const cash = method === 'split' ? Math.round(total * r()) : null
    return {
      id: `s${i}`,
      status: 'paid',
      total_minor: total,
      discount_minor: r() < 0.3 ? peso(200) : 0,
      payment_method: method,
      cash_minor: cash,
      gcash_minor: method === 'split' ? total - cash : null,
    }
  })
  const kinds = ['expense', 'salary', 'ca_release', 'ca_repay']
  const lines = Array.from({ length: Math.floor(r() * 8) }, () => ({
    kind: kinds[Math.floor(r() * kinds.length)],
    amount_minor: peso(1500),
    paid_from: r() < 0.5 ? 'cash' : 'gcash',
  }))
  return { sales, lines, counted: peso(20000) }
}

function contractInputs({ sales, lines, counted }) {
  const s = summarizeSheetSales(sales)
  const sum = (kind, ch) =>
    lines
      .filter((l) => l.kind === kind && (!ch || l.paid_from === ch))
      .reduce((a, l) => a + l.amount_minor, 0)
  return {
    pos_cash: s.byMethod.cash,
    pos_gcash: s.byMethod.gcash,
    pos_sales: s.netMinor,
    credit_card: s.byMethod.card,
    debit_card: s.byMethod.debit,
    bank_transfer: s.byMethod.bank,
    salaries: sum('salary'),
    salaries_cash: sum('salary', 'cash'),
    salaries_gcash: sum('salary', 'gcash'),
    daily_expenses: sum('expense'),
    expenses_cash: sum('expense', 'cash'),
    expenses_gcash: sum('expense', 'gcash'),
    cash_advances_given: sum('ca_release'),
    ca_released_cash: sum('ca_release', 'cash'),
    ca_released_gcash: sum('ca_release', 'gcash'),
    ca_repaid_cash: sum('ca_repay', 'cash'),
    ca_repaid_gcash: sum('ca_repay', 'gcash'),
    counted_cash: counted,
  }
}

function runContract(vars) {
  const env = { ...vars }
  for (const { name, expr } of drawerFormulaLines()) {
    const js = expr.replace(/−/g, '-')
    const names = Object.keys(env)
    env[name] = new Function(...names, `return (${js})`)(...names.map((n) => env[n]))
  }
  return env
}

test('every line of the written drawer formula is one the code computes', () => {
  const names = drawerFormulaLines().map((l) => l.name)
  assert.deepEqual([...names].sort(), Object.keys(OUTPUT).sort())
})

test('the written drawer formula and computeSheetTotals agree on 300 generated days', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const day = makeDay(seed)
    const want = runContract(contractInputs(day))
    const got = computeSheetTotals({ sales: day.sales, lines: day.lines, countedCashMinor: day.counted })
    for (const [doc, field] of Object.entries(OUTPUT)) {
      assert.equal(got[field], want[doc], `day ${seed}: ${doc} (doc) vs ${field} (code)`)
    }
  }
})

function latestMigrationDefining(fn) {
  const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
  const re = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\s*\\(`, 'i')
  return files.filter((f) => re.test(readFileSync(`supabase/migrations/${f}`, 'utf8'))).at(-1)
}

test('the contract names the migration that currently defines the server twin', () => {
  const latest = latestMigrationDefining('daily_sheet_server_totals')
  assert.ok(latest, 'some migration defines daily_sheet_server_totals')
  assert.ok(
    contract.includes(latest),
    `MONEY-CONTRACT.md should cite ${latest}, the latest definition of daily_sheet_server_totals`,
  )
})

test('every file the contract links to exists', () => {
  for (const [, href] of contract.matchAll(/\]\((\.\.\/[^)#]+)\)/g)) {
    assert.ok(existsSync(new URL(href, new URL('../docs/OPS/', import.meta.url))), `missing ${href}`)
  }
})

test('the client sheet keeps gross − discounts − refunds = net', () => {
  const s = summarizeSheetSales([
    { status: 'paid', total_minor: 50000, discount_minor: 5000, payment_method: 'cash' },
    { status: 'refunded', total_minor: 20000, discount_minor: 0, payment_method: 'cash' },
  ])
  assert.equal(s.grossMinor - s.discountsMinor - s.refundsMinor, s.netMinor)
})

test(
  'the server twin counts refunded tickets in gross and discounts the same way the screen does (D-055)',
  () => {
    const sql = readFileSync(`supabase/migrations/${latestMigrationDefining('daily_sheet_server_totals')}`, 'utf8')
    const fn = sql.split(/create\s+or\s+replace\s+function\s+public\.daily_sheet_server_totals/i)[1]
    const grossLine = fn.split('\n').find((l) => /total_minor \+ coalesce\(discount_minor, 0\)/.test(l))
    assert.ok(grossLine, 'server gross line found')
    assert.match(grossLine, /status in \('paid', 'refunded'\)/, `server gross is: ${grossLine.trim()}`)
    const discLine = fn.split('\n').find((l) => /^\s*coalesce\(sum\(coalesce\(discount_minor, 0\)\)/.test(l))
    assert.ok(discLine, 'server discounts line found')
    assert.match(discLine, /status in \('paid', 'refunded'\)/, `server discounts is: ${discLine.trim()}`)
  },
)

const PERSONAS = {
  Owner: { role: 'BossMich' },
  ASA: { role: 'assistant_super_admin', full_name: 'QA Assistant', permission_grants: {} },
  'ASA+write': { role: 'assistant_super_admin', full_name: 'QA Assistant', permission_grants: { finance_write: true } },
  BA: { role: 'admin', branches: ['bacoor'] },
  OL: { role: 'operations_lead' },
  Inv: { role: 'investor', branches: ['bacoor'] },
}

test('FINANCE.md "Who sees it" matches the tabs each role is shown', () => {
  const doc = readFileSync('docs/system/FINANCE.md', 'utf8')
  for (const t of FINANCE_TABS) {
    const row = doc.split('\n').find((l) => l.startsWith(`| \`${t.id}\` |`))
    assert.ok(row, `row for ${t.id}`)
    const written = row.split('|')[3].split('·').map((s) => s.trim()).filter(Boolean).sort()
    const actual = Object.entries(PERSONAS)
      .filter(([, p]) => visibleFinanceTabs(p).some((v) => v.id === t.id))
      .map(([k]) => k)
      .sort()
    assert.deepEqual(written, actual, `tab ${t.id}`)
  }
  for (const role of ['team_lead', 'staff', 'detailer', 'sales', 'marketing', 'video_editor']) {
    assert.deepEqual(visibleFinanceTabs({ role }), [], `${role} gets no Finance`)
  }
})

test('docs/system/FINANCE.md has a row for every Finance tab', () => {
  assert.ok(existsSync('docs/system/FINANCE.md'), 'docs/system/FINANCE.md exists')
  const doc = readFileSync('docs/system/FINANCE.md', 'utf8')
  for (const t of FINANCE_TABS) {
    assert.match(doc, new RegExp(`\\| \`${t.id}\` \\|`), `FINANCE.md is missing a row for tab "${t.id}" (${t.label})`)
  }
})
