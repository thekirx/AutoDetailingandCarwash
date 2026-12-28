import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'

// D-105: "full audit for the owner". The database records every change a signed-in person makes to the money,
// pay, rights and settings tables. Live proof (rolled back): scripts/qa/prove-sensitive-change-audit.mjs.
const sql = fs.readFileSync(new URL('../supabase/migrations/20261228140000_sensitive_change_audit.sql', import.meta.url), 'utf8')
const revert = fs.readFileSync(new URL('../scripts/rollback/20261228140000_sensitive_change_audit.revert.sql', import.meta.url), 'utf8')
const watched = [...sql.matchAll(/create trigger audit_sensitive_change after [a-z ]+ on public\.([a-z_]+)/g)].map((m) => m[1])

describe('change audit migration (D-105)', () => {
  it('watches every area the assistant owners were given (D-104)', () => {
    for (const t of ['app_settings', 'vehicle_catalog', 'expense_reports', 'expenses', 'payslips', 'payroll_period_locks',
      'compensation_settings', 'loyalty_program_settings', 'referral_program_settings', 'tint_finder_settings',
      'notification_settings', 'notification_templates', 'role_definitions', 'staff_role_overrides', 'staff_profiles']) {
      assert.ok(watched.includes(t), `${t} is not watched`)
    }
  })

  it('records only signed-in people, and never blocks the change', () => {
    assert.match(sql, /v_uid uuid := auth\.uid\(\);[\s\S]*if v_uid is null then\s+return null;/)
    assert.match(sql, /exception when others then\s+raise warning/)
  })

  it('runs with a fixed search path and cannot be called from the browser', () => {
    assert.match(sql, /security definer\s+set search_path = public, pg_temp/)
    assert.match(sql, /revoke all on function public\.audit_sensitive_change\(\) from public, anon, authenticated;/)
  })

  it('keeps phone and birthday out of the staff record', () => {
    const args = sql.match(/on public\.staff_profiles for each row execute function public\.audit_sensitive_change\(([\s\S]*?)\);/)?.[1] || ''
    assert.match(args, /'permission_grants'/)
    assert.match(args, /'monthly_salary_minor'/)
    assert.doesNotMatch(args, /phone|date_of_birth/)
  })

  it('records booked money only when it is edited or deleted', () => {
    assert.match(sql, /after update or delete on public\.expenses /)
    assert.match(sql, /after update or delete on public\.payslips /)
  })

  it('the undo script drops every trigger it adds, and the function', () => {
    for (const t of watched) assert.match(revert, new RegExp(`drop trigger if exists audit_sensitive_change on public\\.${t};`))
    assert.match(revert, /drop function if exists public\.audit_sensitive_change\(\);/)
  })
})
