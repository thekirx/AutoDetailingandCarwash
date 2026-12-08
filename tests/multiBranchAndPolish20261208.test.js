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
})
