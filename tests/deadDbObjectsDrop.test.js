// B-007: database functions and a table nothing uses are dropped (31 Dec 2026).
// Checked before dropping, on production (read-only): no app code, no other function, policy, view or trigger used
// any of them, and event_registrations was empty with nothing linking to it. reactivate_branch and
// sync_product_stock_group stay: both are role-checked, proven by scripts/prove-rpc-guards.mjs, and are the tools a
// future "reopen branch" or stock tidy-up would use.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MIGRATION = 'supabase/migrations/20261231140000_drop_unused_db_objects.sql'
const UNDO = 'scripts/rollback/20261231140000_drop_unused_db_objects.revert.sql'
const DROPPED_FUNCTIONS = [
  'get_my_queue_work()',
  'get_branch_throughput(date, date, text)',
  'get_public_queue_numbers(text)',
  'set_branch_hours(text, time without time zone, time without time zone, smallint[])',
  'current_user_branch_slug()',
  'current_user_branch_slugs()',
  'can_view_queue_branch(text)',
  'can_edit_queue_branch(text)',
]
const NAMES = [...DROPPED_FUNCTIONS.map((s) => s.slice(0, s.indexOf('('))), 'event_registrations']

const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const walk = (d) => readdirSync(d).flatMap((e) => {
  const f = join(d, e)
  return statSync(f).isDirectory() ? walk(f) : /\.(m?js|jsx|ts)$/.test(e) ? [f] : []
})

test('the migration drops exactly the unused functions and the empty table, and keeps the two guarded tools', () => {
  const sql = read(MIGRATION)
  for (const sig of DROPPED_FUNCTIONS) assert.ok(sql.includes(`drop function public.${sig};`), `missing drop of ${sig}`)
  assert.match(sql, /drop table public\.event_registrations;/)
  assert.doesNotMatch(sql, /drop function public\.(reactivate_branch|sync_product_stock_group)/)
  assert.doesNotMatch(sql, /\bcascade\b/i, 'a cascade could take something else with it')
})

test('the migration refuses to run if anything has started using them or the table holds rows', () => {
  const sql = read(MIGRATION)
  assert.match(sql, /from public\.event_registrations/)
  assert.match(sql, /pg_policy/)
  assert.match(sql, /prosrc/)
  assert.match(sql, /raise exception/)
})

test('the undo script recreates every dropped function and the table', () => {
  const sql = read(UNDO)
  for (const name of NAMES.slice(0, -1)) assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`))
  assert.match(sql, /create table public\.event_registrations/)
  assert.match(sql, /alter table public\.event_registrations enable row level security/)
})

test('no app, server or API code calls any of them', () => {
  const files = ['src', 'server', 'api'].flatMap(walk)
  const hits = []
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    for (const n of NAMES) if (new RegExp(`\\b${n}\\b`).test(text)) hits.push(`${f}: ${n}`)
  }
  assert.deepEqual(hits, [])
})
