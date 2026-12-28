import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'
import * as provisionStaff from '../server/provisionStaff.mjs'

const root = resolve(import.meta.dirname, '..')
const read = (rel) => readFileSync(resolve(root, rel), 'utf8')

describe('2026-12-08 Multi-User, Multi-Branch & Frontend Polish Hardening', () => {
  it('provisionStaff exports multi-branch manager scope helpers and enforces assigned-branch boundaries', () => {
    assert.equal(typeof provisionStaff.resolveManagerBranches, 'function', 'resolveManagerBranches must be exported')
    assert.equal(typeof provisionStaff.resolveScopedTargetBranch, 'function', 'resolveScopedTargetBranch must be exported')

    const multiAdmin = { role: 'admin', branch_slug: 'bacoor', branch_slugs: ['bacoor', 'batangas'] }
    assert.deepEqual(provisionStaff.resolveManagerBranches(multiAdmin), ['bacoor', 'batangas'])
    assert.equal(provisionStaff.resolveScopedTargetBranch(multiAdmin, 'batangas'), 'batangas')
    assert.equal(provisionStaff.resolveScopedTargetBranch(multiAdmin, 'bacoor'), 'bacoor')
    assert.equal(provisionStaff.resolveScopedTargetBranch(multiAdmin, null), 'bacoor')
    assert.throws(
      () => provisionStaff.resolveScopedTargetBranch(multiAdmin, 'imus'),
      (err) => err?.status === 403,
    )

    const assignmentsOnlyAdmin = { role: 'admin', branch_slug: null, branch_slugs: ['batangas'] }
    assert.deepEqual(provisionStaff.resolveManagerBranches(assignmentsOnlyAdmin), ['batangas'])
    assert.equal(provisionStaff.resolveScopedTargetBranch(assignmentsOnlyAdmin, null), 'batangas')

    const singleTl = { role: 'team_lead', branch_slug: 'bacoor', branch_slugs: ['bacoor'] }
    assert.equal(provisionStaff.resolveScopedTargetBranch(singleTl, 'bacoor'), 'bacoor')
    assert.throws(
      () => provisionStaff.resolveScopedTargetBranch(singleTl, 'batangas'),
      (err) => err?.status === 403,
    )
  })

  it('server/provisionStaff.mjs uses requireActiveStaff (is_archived=false) and syncs detailer/investor assignments', () => {
    const src = read('server/provisionStaff.mjs')
    assert.match(src, /requireActiveStaff/, 'provisionStaff.mjs must delegate caller auth to requireActiveStaff')
    const constMatch = src.match(/SCOPED_STAFF_ASSIGNMENT_ROLES\s*=\s*\[([\s\S]*?)\]/)
    assert.ok(constMatch, 'SCOPED_STAFF_ASSIGNMENT_ROLES must be defined in provisionStaff.mjs')
    assert.match(constMatch[1], /detailer/, 'detailer must stay synced in staff_branch_assignments on branch update')
    assert.match(constMatch[1], /investor/, 'investor must stay synced in staff_branch_assignments on branch update')
    assert.match(
      src,
      /if\s*\(patch\.branch_slug\s*&&\s*SCOPED_STAFF_ASSIGNMENT_ROLES\.includes\(data\.role\)\)/,
      'updateStaffAccount must use SCOPED_STAFF_ASSIGNMENT_ROLES when syncing branch assignments',
    )
  })

  it('MyCashAdvancesPage respects getBranchScopeList for multi-branch staff without overriding branch choice or passing forbidden "all" to ledger RPC', () => {
    const src = read('src/pages/MyCashAdvancesPage.jsx')
    assert.match(src, /getBranchScopeList/, 'MyCashAdvancesPage must import and use getBranchScopeList')
    assert.doesNotMatch(
      src,
      /branch:\s*profile\?\.branch_slug\s*\|\|\s*branchChoice\s*\|\|\s*'bacoor'/,
      'MyCashAdvancesPage must not let profile.branch_slug override a multi-branch user branchChoice',
    )
    assert.doesNotMatch(
      src,
      /ledgerAll\s*\|\|\s*\(Array\.isArray\(scopedBranches\)/,
      'MyCashAdvancesPage must pass null (not forbidden "all") to cash_advance_ledger for multi-branch non-owner staff',
    )
  })

  it('OpsPageShell supports headingAs and KpiPage uses h2 when embedded inside SuperAdminFloorBoard', () => {
    const shell = read('src/components/ops/OpsPageShell.jsx')
    const kpi = read('src/pages/KpiPage.jsx')
    assert.match(shell, /headingAs\s*=\s*['"]h1['"]/, 'OpsPageShell must accept headingAs defaulting to h1')
    assert.match(kpi, /headingAs=\{embedded\s*\?\s*['"]h2['"]\s*:\s*['"]h1['"]\}/, 'KpiPage must render h2 when embedded')
  })

  it('PublicQueuePage and BookingPage reserve vertical space during async loading to prevent CLS', () => {
    const queue = read('src/pages/PublicQueuePage.jsx')
    const booking = read('src/pages/PublicUtilityPage.jsx')
    assert.match(queue, /lq-status-detail/, 'PublicQueuePage keeps lq-status-detail')
    assert.doesNotMatch(
      queue,
      /\{!loading && !error \? <p className="lq-status-detail">/,
      'PublicQueuePage should render lq-status-detail placeholder while loading instead of conditionally collapsing it',
    )
    assert.match(booking, /bk-opts[\s\S]{0,120}min-h-/, 'BookingPage .bk-opts should reserve minimum height while loading services')
  })

  it('loadScopedCashAdvanceLedger avoids forbidden "all" RPC calls for multi-branch admins and operations_lead', async () => {
    const mod = await import('../src/lib/cashAdvanceBalance.js')
    assert.equal(typeof mod.loadScopedCashAdvanceLedger, 'function', 'loadScopedCashAdvanceLedger must be exported')

    const calls = []
    const loadLedgerFn = async (b) => {
      calls.push(b)
      if (b === 'all' && calls.at(-1) === 'all') {
        return [{ staff_id: 'all-row', branch: 'all' }]
      }
      return [{ staff_id: `${b}-row`, branch: b }]
    }
    const listBranchesFn = async () => [{ slug: 'bacoor' }, { slug: 'batangas' }]

    // Multi-branch admin requesting 'all' must fan out to assigned branches, never call RPC('all')
    calls.length = 0
    const adminRows = await mod.loadScopedCashAdvanceLedger(
      'all',
      { id: 'u-adm', role: 'admin', branch_slug: 'bacoor', branch_slugs: ['bacoor', 'batangas'] },
      { loadLedgerFn, listBranchesFn },
    )
    assert.deepEqual(calls, ['bacoor', 'batangas'])
    assert.equal(adminRows.length, 2)

    // operations_lead requesting 'all' must enumerate branches and avoid forbidden 'all'
    calls.length = 0
    const opsRows = await mod.loadScopedCashAdvanceLedger(
      'all',
      { id: 'u-ops', role: 'operations_lead' },
      { loadLedgerFn, listBranchesFn },
    )
    assert.deepEqual(calls, ['bacoor', 'batangas'])
    assert.equal(opsRows.length, 2)

    // BossMich and ASA with branches_all may query 'all' directly
    calls.length = 0
    await mod.loadScopedCashAdvanceLedger('all', { id: 'u-boss', role: 'BossMich' }, { loadLedgerFn, listBranchesFn })
    assert.deepEqual(calls, ['all'])

    calls.length = 0
    await mod.loadScopedCashAdvanceLedger(
      'all',
      { id: 'u-asa', role: 'assistant_super_admin', permission_grants: { branches_all: true } },
      { loadLedgerFn, listBranchesFn },
    )
    assert.deepEqual(calls, ['all'])

    // PosCashAdvancePanel must use loadScopedCashAdvanceLedger
    const panelSrc = read('src/pages/pos/PosCashAdvancePanel.jsx')
    assert.match(panelSrc, /loadScopedCashAdvanceLedger/, 'PosCashAdvancePanel must use loadScopedCashAdvanceLedger')
  })

  it('cash advance branch lookup errors remain errors instead of reporting no debt', async () => {
    const { loadScopedCashAdvanceLedger } = await import('../src/lib/cashAdvanceBalance.js')
    let ledgerCalls = 0
    await assert.rejects(loadScopedCashAdvanceLedger('all', { role: 'operations_lead' }, {
      listBranchesFn: async () => { throw new Error('Branch lookup unavailable') },
      loadLedgerFn: async () => { ledgerCalls++; return [] },
    }), /Branch lookup unavailable/)
    assert.equal(ledgerCalls, 0)
  })

  it('CrmPage and dailySheetApi paged queries include deterministic .order("id") tie-breakers', () => {
    const crm = read('src/pages/CrmPage.jsx')
    assert.match(crm, /\.from\('customers'\)[\s\S]{0,260}\.order\('id'/, 'CrmPage customers collectPaged query must include .order("id") tie-breaker')
    assert.match(crm, /\.from\('vehicles'\)[\s\S]{0,260}\.order\('id'/, 'CrmPage vehicles collectPaged query must include .order("id") tie-breaker')
    const sheetApi = read('src/lib/dailySheetApi.js')
    assert.match(sheetApi, /function loadSalesBetween[\s\S]{0,420}\.order\('id'/, 'loadSalesBetween must include .order("id") tie-breaker')
    const ops = read('src/pages/OperationsPages.jsx')
    // D-065 (25 Dec): the old Crew screen (CrewPage) was unreachable and is removed; its checks went with it.
    assert.doesNotMatch(ops, /collectPaged\(async[\s\S]{0,360}\.from\('sales'\)(?![\s\S]{0,320}\.order\('id')/, 'any paged sales query must keep the .order("id") tie-breaker')
  })

  it('index.html preloads self-hosted display/body webfonts and .cookie-consent avoids webfont-swap CLS', () => {
    const html = read('index.html')
    assert.match(html, /rel="preload"[^>]*href="\/fonts\/benzin-extrabold\.woff2"[^>]*as="font"/, 'index.html should preload benzin-extrabold.woff2')
    assert.match(html, /rel="preload"[^>]*href="\/fonts\/gilmer-regular\.woff2"[^>]*as="font"/, 'index.html should preload gilmer-regular.woff2')

    const css = read('src/styles.css')
    const cookieRule = css.match(/\.cookie-consent\s*\{([^}]*)\}/)?.[1] || ''
    assert.match(cookieRule, /font-family\s*:[^;]*system-ui/, '.cookie-consent must use system-ui stack so font swaps do not shift its mobile height')
  })
})
