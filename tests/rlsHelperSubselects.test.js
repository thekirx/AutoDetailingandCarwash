import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

// Live finding (22 Dec 2026): `expenses` read as an investor took 4.5 s, `crew_kpi_summary`
// 9.3 s, because policies called STABLE role helpers once per row. `sales_select` already
// wraps them as `(select fn())` and reads in 13 ms. This file guards that the rewrite stays
// wrapped, keeps every access rule, and never touches a write policy.
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'supabase', 'migrations')
const file = readdirSync(dir).find((f) => f.endsWith('_rls_helper_subselects.sql'))
const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
const policyBodies = [...sql.matchAll(/alter\s+policy\s+("[^"]+"|\w+)\s+on\s+public\.(\w+)\s+using\s*\(([\s\S]*?)\);\s*(?=\n|$)/gi)]
  .map((m) => ({ name: m[1].replace(/"/g, ''), table: m[2], body: m[3] }))

describe('RLS helper sub-select migration', () => {
  it('exists', () => {
    assert.ok(file, 'no *_rls_helper_subselects.sql migration found')
  })

  it('rewrites exactly the read policies that were slow, and no write policy', () => {
    assert.deepEqual(
      policyBodies.map((p) => `${p.table}.${p.name}`).sort(),
      [
        'customers.customers_select',
        'expenses.expenses_select',
        'queue_assignments.Authorized users can read queue assignments',
        'queue_events.Queue managers can read branch events',
        'queue_events.queue_events_Operational staff select',
        'staff_profiles.Authorized users can read staff profiles',
        'user_notifications.user_notifications_select',
        'vehicles.vehicles_select',
      ],
    )
    assert.doesNotMatch(sql, /with\s+check/i, 'a read-policy rewrite must not change any WITH CHECK')
    assert.doesNotMatch(sql, /drop\s+policy/i, 'use ALTER POLICY so there is never a moment without a policy')
  })

  it('wraps every role helper in (select ...) so Postgres evaluates it once per query', () => {
    const helper = /(?<!select\s)(?<!\w)(is_super_admin|is_assistant_super_admin|is_admin|is_investor|is_team_lead|current_user_role|current_user_branch|asa_has_grant|accessible_branch_slugs|manageable_branch_slugs|is_operational_staff)\s*\(/gi
    for (const { name, table, body } of policyBodies) {
      for (const m of body.matchAll(helper)) {
        const before = body.slice(Math.max(0, m.index - 12), m.index)
        assert.match(before, /select\s+$/i, `${table}.${name}: ${m[1]}() is not wrapped in (select ...)`)
      }
    }
  })

  it('replaces the per-row branch check with the cached branch list', () => {
    for (const { name, table, body } of policyBodies) {
      assert.doesNotMatch(body, /user_has_branch_access\(/i, `${table}.${name} still calls user_has_branch_access per row`)
    }
    assert.match(sql, /accessible_branch_slugs\(\)/)
  })

  it('casts the cached branch lists to text[] so ANY() reads an array, not a row set', () => {
    // `= ANY ((select fn()))` fails with "operator does not exist: text = text[]". Caught by a
    // rolled-back run against production, so it is pinned here.
    assert.doesNotMatch(sql, /any\s*\(\(select\s+\w+_slugs\(\)\)\)/i)
    assert.match(sql, /any \(\(select accessible_branch_slugs\(\)\)::text\[\]\)/)
  })

  it('keeps the access rules: each policy still names the roles and grants it had', () => {
    const body = (t, n) => policyBodies.find((p) => p.table === t && p.name === n)?.body || ''
    assert.match(body('expenses', 'expenses_select'), /finance_view/)
    assert.match(body('expenses', 'expenses_select'), /'investor'/)
    assert.match(body('expenses', 'expenses_select'), /IS DISTINCT FROM 'hq'/)
    assert.match(body('vehicles', 'vehicles_select'), /staff_is_assigned_to_booking_vehicle\(id\)/)
    assert.match(body('customers', 'customers_select'), /'queue_all'/)
    assert.match(body('user_notifications', 'user_notifications_select'), /user_id = \(select auth\.uid\(\)\)/)
    assert.match(body('queue_assignments', 'Authorized users can read queue assignments'), /can_read_queue_assignment\(staff_id, booking_id\)/)
    assert.match(body('staff_profiles', 'Authorized users can read staff profiles'), /staff_branch_assignments/)
  })
})
