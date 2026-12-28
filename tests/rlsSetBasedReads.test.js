import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

// Live finding (26 Dec 2026, real QA sessions, D-048): a Team Lead's crew_kpi_summary read took 8.1 s and hit the
// 8 s statement limit (so it failed), queue_assignments 5 s, staff_attendance 1.7 s; an investor's crew KPI 3.7 s.
// Cause: three read policies still call a function once PER ROW (can_read_queue_assignment(staff_id, booking_id),
// staff_is_assigned_to_booking(id), user_has_branch_access(branch), can_manage_branch(branch_slug)), each of which
// looks up staff_profiles again (13.9 million scans of a 53-row table). This guards the set-based rewrite.
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'supabase', 'migrations')
const file = readdirSync(dir).find((f) => f.endsWith('_rls_set_based_reads.sql'))
const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
const policies = [...sql.matchAll(/alter\s+policy\s+("[^"]+"|\w+)\s+on\s+public\.(\w+)\s+using\s*\(([\s\S]*?)\);\s*(?=\n|$)/gi)]
  .map((m) => ({ name: m[1].replace(/"/g, ''), table: m[2], body: m[3] }))
const body = (t) => policies.find((p) => p.table === t)?.body || ''

describe('set-based RLS reads migration (D-048)', () => {
  it('exists and runs as one transaction', () => {
    assert.ok(file, 'no *_rls_set_based_reads.sql migration found')
    assert.match(sql, /^\s*begin;/im)
    assert.match(sql, /commit;\s*$/i)
  })

  it('rewrites exactly the three slow read policies and nothing else', () => {
    assert.deepEqual(policies.map((p) => `${p.table}.${p.name}`).sort(), [
      'bookings.bookings_select',
      'queue_assignments.Authorized users can read queue assignments',
      'staff_attendance.staff_attendance_select',
    ])
    assert.doesNotMatch(sql, /with\s+check/i)
    assert.doesNotMatch(sql, /drop\s+policy/i)
  })

  it('refuses to run unless each policy still has the exact text it was written against', () => {
    for (const md5 of ['0c5c0cc15f44a14d75adaf3aa660151c', '64870c54fb9b18cd8eb4fb45ba023b8e', '465ff407e3f13e52ff7c914c1481874f']) assert.ok(sql.includes(md5), md5)
    assert.match(sql, /raise exception/)
  })

  it('no rewritten policy calls a helper once per row', () => {
    for (const { table, body: b } of policies) {
      assert.doesNotMatch(b, /can_read_queue_assignment\(/, table)
      assert.doesNotMatch(b, /staff_is_assigned_to_booking\(/, table)
      assert.doesNotMatch(b, /user_has_branch_access\(/, table)
      assert.doesNotMatch(b, /can_manage_branch\(/, table)
    }
  })

  it('keeps every access rule', () => {
    assert.match(body('bookings'), /customer_id = \(select auth\.uid\(\)\)/)
    assert.match(body('bookings'), /'admin'::text, 'team_lead'::text, 'marketing'::text, 'sales'::text/)
    assert.match(body('bookings'), /'staff'::text, 'detailer'::text, 'video_editor'::text/)
    assert.match(body('bookings'), /manageable_branch_slugs\(\)/)
    assert.match(body('bookings'), /id in \(select public\.my_active_assignment_booking_ids\(\)\)/)
    assert.match(body('bookings'), /\(select is_investor\(\)\) and \(branch = any \(\(select accessible_branch_slugs\(\)\)::text\[\]\)\)/)
    assert.match(body('queue_assignments'), /staff_id = \(select auth\.uid\(\)\)/)
    assert.match(body('queue_assignments'), /\(select is_team_lead\(\)\)\s+and exists \(\s*select 1 from public\.bookings b\s+where b\.id = queue_assignments\.booking_id\s+and b\.branch = \(select current_user_branch\(\)\)/)
    assert.match(body('staff_attendance'), /staff_id = \(select auth\.uid\(\)\)/)
    assert.match(body('staff_attendance'), /branch_slug = any \(\(select manageable_branch_slugs\(\)\)::text\[\]\)/)
  })

  it('the new helper returns only the caller\'s own open assignments and is not callable signed out', () => {
    const fn = sql.match(/create or replace function public\.my_active_assignment_booking_ids\(\)[\s\S]*?\$\$;/i)?.[0] || ''
    assert.match(fn, /returns setof uuid/i)
    assert.match(fn, /stable/i)
    assert.match(fn, /security definer/i)
    assert.match(fn, /set search_path/i)
    assert.match(fn, /qa\.staff_id = \(select auth\.uid\(\)\)/)
    assert.match(fn, /qa\.status in \('pending', 'active'\)/)
    assert.match(sql, /revoke all on function public\.my_active_assignment_booking_ids\(\) from public, anon;/i)
    assert.match(sql, /grant execute on function public\.my_active_assignment_booking_ids\(\) to authenticated;/i)
  })
})
