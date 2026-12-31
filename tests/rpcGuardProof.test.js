import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CUSTOMER_MAY_CALL, TARGETED_EXPECT, rpcGuardVerdict } from '../scripts/qa/rpcGuardProof.mjs'

const allTargeted = (override = {}) =>
  Object.entries(TARGETED_EXPECT).flatMap(([who, calls]) =>
    Object.entries(calls).map(([call, want]) => {
      const st = override[`${who}.${call}`] ?? (want === 'allowed' ? 'ok' : '42501')
      return [who, call, st, st === 'ok' ? 'row' : 'refused']
    }))

describe('the RPC guard proof', () => {
  it('passes when customers only reach the listed helpers and every targeted call behaves', () => {
    const v = rpcGuardVerdict({ sweep: [['customer', 'is_staff', 'ok', 'false'], ['customer', 'save_daily_sheet', '42501', 'no']], targeted: allTargeted() })
    assert.equal(v.ok, true, JSON.stringify(v.failed))
  })
  it('fails on a new function that answers a customer and is not on the list (no role check)', () => {
    const v = rpcGuardVerdict({ sweep: [['customer', 'sync_product_stock_group', 'ok', '']], targeted: allTargeted() })
    assert.equal(v.ok, false)
    assert.deepEqual(v.failed.map((c) => c.key), ['no_unguarded_function_for_customers'])
  })
  it('fails when a Branch Admin can archive another branch (D-122)', () => {
    const v = rpcGuardVerdict({ sweep: [['customer', 'is_staff', 'ok', '']], targeted: allTargeted({ 'admin_dasmarinas.archive_batangas': 'ok' }) })
    assert.deepEqual(v.failed.map((c) => c.key), ['admin_dasmarinas.archive_batangas'])
  })
  it('fails when a customer can write the audit log (D-123)', () => {
    const v = rpcGuardVerdict({ sweep: [['customer', 'is_staff', 'ok', '']], targeted: allTargeted({ 'customer.audit_write': 'ok' }) })
    assert.deepEqual(v.failed.map((c) => c.key), ['customer.audit_write'])
  })
  it('fails when the Owner loses what the screen gives them', () => {
    const v = rpcGuardVerdict({ sweep: [['customer', 'is_staff', 'ok', '']], targeted: allTargeted({ 'owner.reopen_imus': '42501' }) })
    assert.deepEqual(v.failed.map((c) => c.key), ['owner.reopen_imus'])
  })
  it('an unexpected error is not counted as a refusal, and a missing call fails', () => {
    const rows = allTargeted({ 'crew.sheet_save_bacoor': '22P02' }).filter(([w, c]) => !(w === 'owner' && c === 'archive_batangas'))
    const v = rpcGuardVerdict({ sweep: [['customer', 'is_staff', 'ok', '']], targeted: rows })
    assert.deepEqual(v.failed.map((c) => c.key).sort(), ['crew.sheet_save_bacoor', 'owner.archive_batangas'])
  })
  it('an empty sweep proves nothing', () => {
    assert.equal(rpcGuardVerdict({ sweep: [], targeted: allTargeted() }).ok, false)
  })
  it('the list holds no function that changes data', () => {
    for (const fn of ['sync_product_stock_group', 'write_audit_event', 'archive_branch', 'reactivate_branch', 'save_daily_sheet']) assert.ok(!CUSTOMER_MAY_CALL.has(fn), fn)
  })
})
