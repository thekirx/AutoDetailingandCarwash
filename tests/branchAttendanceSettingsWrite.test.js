import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { requireChangedRows } from '../src/lib/checkedWrite.js'
import { auditTable } from '../scripts/qa/frontend-write-policy-audit.mjs'

// Live finding (27 Dec 2026, D-094, frontend write audit against production): the Owner's
// "network geofence and shifts" save (Crew → Attendance settings) runs
// `update public.branches ...`, but signed-in users have no UPDATE right on branches and there is no
// UPDATE policy, so the save always fails with "permission denied for table branches".
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'supabase', 'migrations')
const file = readdirSync(dir).find((f) => f.endsWith('_branch_attendance_settings_write.sql'))
const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
const flat = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase()

describe('Owner can save network geofence and shifts (D-094)', () => {
  it('has a one-transaction migration', () => {
    assert.ok(file, 'no *_branch_attendance_settings_write.sql migration found')
    assert.match(flat, /^\s*begin;/)
    assert.match(flat, /commit;\s*$/)
  })

  it('grants UPDATE on only the four attendance columns, to signed-in users only', () => {
    assert.match(flat, /grant update \(geofence_radius_m, shift_start, shift_end, updated_at\) on public\.branches to authenticated;/)
    assert.doesNotMatch(flat, /grant update on (table )?public\.branches/, 'no table-wide UPDATE grant')
    assert.doesNotMatch(flat, /to (anon|public)\b/, 'nothing for anonymous callers')
    assert.doesNotMatch(flat, /security definer/, 'no new function that skips row-level security')
  })

  it('limits the update to the Owner or an ASA with the branches grant, on both the old and the new row', () => {
    const policy = flat.match(/create policy branches_update_attendance_settings on public\.branches for update to authenticated using \((.*?)\) with check \((.*?)\);/)
    assert.ok(policy, 'missing UPDATE policy with USING and WITH CHECK')
    for (const part of [policy[1], policy[2]]) {
      assert.match(part, /is_super_admin\(\)/)
      assert.match(part, /asa_has_grant\('branches'\)/)
    }
  })
})

describe('requireChangedRows: an update that RLS filters to 0 rows is an error, not a success', () => {
  it('returns the rows when something changed', () => {
    assert.deepEqual(requireChangedRows([{ slug: 'bacoor' }], 'nothing saved'), [{ slug: 'bacoor' }])
  })

  it('throws the given message when no row changed', () => {
    assert.throws(() => requireChangedRows([], 'Nothing was saved: you may not change these branches.'), /Nothing was saved/)
    assert.throws(() => requireChangedRows(null, 'Nothing was saved'), /Nothing was saved/)
  })
})

describe('frontend write audit rules', () => {
  const rel = { kind: 'r', rls: true, can_select: true, can_insert: true, can_update: true, can_delete: true }
  const use = (ops, readBack = false) => ({ ops: new Set(ops), readBack, sites: [] })
  const pol = (cmd, roles = ['authenticated']) => ({ cmd, roles })

  it('flags a write the role has no right to (the branches case)', () => {
    const kinds = auditTable('branches', use(['update'], true), { ...rel, can_update: false }, [pol('SELECT')]).map((f) => f.kind)
    assert.deepEqual(kinds, ['no-update-grant'])
  })

  it('flags an update with no SELECT policy (silently 0 rows)', () => {
    const kinds = auditTable('t', use(['update']), rel, [pol('UPDATE')]).map((f) => f.kind)
    assert.deepEqual(kinds, ['no-select-policy'])
  })

  it('flags an upsert missing its UPDATE policy', () => {
    const kinds = auditTable('t', use(['upsert']), rel, [pol('INSERT'), pol('SELECT')]).map((f) => f.kind)
    assert.deepEqual(kinds, ['no-update-policy'])
  })

  it('passes a write covered by an ALL policy', () => {
    assert.deepEqual(auditTable('t', use(['insert', 'update', 'delete'], true), rel, [pol('ALL')]), [])
  })

  it('flags RLS turned off', () => {
    assert.ok(auditTable('t', use(['insert']), { ...rel, rls: false }, []).some((f) => f.kind === 'rls-off'))
  })
})
