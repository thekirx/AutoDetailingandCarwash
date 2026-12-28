import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

// Owner decision 28 Dec 2026: assistant owners (ASA: Lucy, Robert, B...) have the Owner's access. The migration
// widens every database rule that let in only the Owner, each through the grant of its area, so the Owner can
// still switch one off per person. The live proof: scripts/qa/prove-assistant-owner-parity.mjs (rolled back).
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const name = '20261228130000_assistant_owner_parity.sql'
const file = join(root, 'supabase', 'migrations', name)
const sql = existsSync(file) ? readFileSync(file, 'utf8') : ''
const flat = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')
const fnBody = (sig) => {
  const start = flat.indexOf(`CREATE OR REPLACE FUNCTION public.${sig}`)
  return start < 0 ? '' : flat.slice(start, flat.indexOf('$function$;', start))
}

describe('Assistant owners have the Owner’s access (owner decision 28 Dec 2026)', () => {
  it('is one guarded transaction with an exact undo', () => {
    assert.ok(sql, `${name} missing`)
    assert.match(flat, /^\s*begin;/)
    assert.match(flat, /commit;\s*$/)
    assert.ok(existsSync(join(root, 'scripts', 'rollback', name.replace(/\.sql$/, '.revert.sql'))))
    // One fingerprint guard per replaced function and per widened policy.
    assert.equal((flat.match(/md5\(pg_get_functiondef/g) || []).length, 7)
    assert.equal((flat.match(/from pg_policies where/g) || []).length, 26)
  })

  for (const [sig, grant] of [
    ['guard_finished_ticket()', 'pos'],
    ['guard_inventory_crud_lock()', 'services_merch'],
    ['guard_plan_card_assignee_self_update()', 'planning_edit'],
    ['reopen_daily_sheet(payload jsonb)', 'finance_write'],
    ['review_daily_sheet(payload jsonb)', 'finance_write'],
    ['review_expense_report(payload jsonb)', 'finance_write'],
  ]) {
    it(`${sig.split('(')[0]} lets an assistant owner in through ${grant}`, () => {
      const body = fnBody(sig)
      assert.ok(body, `${sig} not replaced`)
      assert.match(body, new RegExp(`asa_has_grant\\('${grant}'\\)`))
      assert.doesNotMatch(body, /is distinct from 'BossMich'/)
    })
  }

  it('transition_expense lets an assistant owner change a locked expense through finance_write', () => {
    const body = fnBody('transition_expense(')
    assert.match(body, /select public\.is_super_admin\(\) or public\.asa_has_grant\('finance_write'\)/)
    assert.doesNotMatch(body, /current_user_role\(\) = 'BossMich'/)
  })

  it('records the real role when a sheet is reopened, not "BossMich" for everyone', () => {
    assert.match(fnBody('reopen_daily_sheet('), /values \(caller, public\.current_user_role\(\),/)
  })

  it('widens the 22 Owner-only table rules, keeping each one’s other conditions', () => {
    const alters = (sql.match(/^alter policy .*$/gm) || []).filter((line) => !line.includes('is_staff() OR is_admin()'))
    assert.equal(alters.length, 22)
    for (const line of alters) {
      assert.match(line, /is_super_admin\(\) OR (asa_has_grant\('\w+'::text\)|is_assistant_super_admin\(\))/, line)
    }
    assert.match(sql, /alter policy shift_close_reports_insert .*current_user_role\(\) = 'admin'::text\) AND user_has_branch_access\(branch\)/)
  })

  it('lets the Owner and assistant owners read the 4 tables whose read rule was is_staff() alone', () => {
    for (const table of ['shift_close_field_config', 'customer_referral_rewards', 'customer_referrals', 'referral_credits']) {
      const line = (sql.match(new RegExp(`^alter policy \\w+_select on public\\.${table} .*$`, 'm')) || [''])[0]
      assert.ok(line.includes('is_staff() OR is_admin()'), table)
    }
  })
})
