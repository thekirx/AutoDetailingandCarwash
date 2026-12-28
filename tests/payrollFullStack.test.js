/**
 * Payroll lib + SQL history, and the retirement of the Payroll / My pay UI for the Daily Sheet.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { opsRouteKeyFromPath } from '../src/auth/authRedirect.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

describe('payroll frontend retired for the Daily Sheet', () => {
  it('Payroll, My pay and Payroll settings pages are gone; old links redirect', () => {
    for (const rel of [
      'src/pages/PayrollPage.jsx',
      'src/pages/MyPayPage.jsx',
      'src/pages/settings/PayrollSettingsPage.jsx',
      'src/components/PayrollCashAdvancesPanel.jsx',
      'src/components/ShiftCloseWizard.jsx',
    ]) {
      assert.equal(existsSync(join(root, rel)), false, rel)
    }
    const app = read('src/App.jsx')
    assert.match(app, /path="payroll" element=\{<Navigate to="\/operations\/monthly-payroll" replace \/>\}/)
    assert.match(app, /path="my-pay" element=\{<Navigate to="\/operations" replace \/>\}/)
    assert.match(app, /path="settings\/payroll" element=\{<Navigate to="\/operations\/settings\/daily-sheet" replace \/>\}/)
    assert.doesNotMatch(app, /gate\('payroll'|gate\('my-pay'/)
    assert.equal(opsRouteKeyFromPath('/operations/payroll'), null)
    assert.equal(opsRouteKeyFromPath('/operations/my-pay'), null)
  })

})

describe('payroll SQL / RPC contract', () => {
  it('RLS is authenticated-only; overlap and double-pay are named errors', () => {
    const sql = read('supabase/migrations/20260819100000_payroll_runs.sql')
    assert.match(sql, /revoke all on public\.payroll_runs from public, anon/)
    assert.match(sql, /grant select on public\.payroll_run_lines to authenticated/)
    assert.match(sql, /revoke all on function public\.run_payroll\(jsonb\) from public, anon/)
    assert.match(sql, /grant execute on function public\.run_payroll\(jsonb\) to authenticated/)
    assert.match(sql, /Overlapping payroll run already exists/)
    assert.match(sql, /sale already paid in another payroll run/)
    assert.match(sql, /finance_write/)
    assert.match(sql, /on public\.payroll_run_sales \(sale_id\)/)
  })
})

describe('one salary path — the Daily Sheet, not duplicate posters', () => {
  it('Crew estimate does not insert wash-pool expenses; Daily sheet rules own the settings', () => {
    const crew = read('src/pages/OperationsPages.jsx')
    assert.doesNotMatch(crew, /\.from\('expenses'\)\.insert\(pending\)/)
    assert.doesNotMatch(crew, /\/operations\/payroll/)
    // D-065 (25 Dec): the old Crew screen (CrewPage) was unreachable and is removed; its checks went with it.
    const rules = read('src/pages/settings/DailySheetRulesPage.jsx')
    assert.match(rules, /toCompensationSettingsRow/)
    const settings = read('src/pages/SettingsHubPage.jsx')
    assert.doesNotMatch(settings, /toCompensationSettingsRow/)
    assert.match(settings, /settings\/daily-sheet/)
    assert.doesNotMatch(settings, /payroll/i)
  })

  it('POS keeps ceramic drafts as proof and does not clone Inventory as POS tabs', () => {
    const pos = read('src/pages/PosPage.jsx')
    assert.match(pos, /buildCeramicCompensationExpenses/)
    assert.match(pos, /resolvePosShellTab/)
    assert.doesNotMatch(pos, /SHELL_TABS = \[[^\]]*'services'/)
    const products = read('src/pages/ProductsManagePage.jsx')
    assert.doesNotMatch(products, /\/operations\/pos\?tab=merch/)
    assert.match(products, /\/operations\/pos/)
  })

  it('Cash advances are released on the POS Daily sheet, not a separate tab', () => {
    const pos = read('src/pages/PosPage.jsx')
    assert.doesNotMatch(pos, /TabsTrigger value="cash-advance"/)
    const sheet = read('src/pages/pos/DailySheetPanel.jsx')
    assert.match(sheet, /aria-label="Cash advances"/)
  })
})
