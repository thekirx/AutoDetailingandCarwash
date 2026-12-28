/**
 * B-005: the six operations tables join the supabase_realtime publication, so POS, the Owner floor board, the forms
 * results board, My tasks and the planner hear changes live again (their listeners were removed by D-111).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { REALTIME_TABLES } from '../src/lib/realtimeTables.js'

const SIX = ['sales', 'expenses', 'ops_form_submissions', 'plan_cards', 'plan_lists', 'plan_card_assignees']
const sql = fs.readFileSync('supabase/migrations/20261228150000_realtime_publish_ops_tables.sql', 'utf8')
const code = sql.replace(/--.*$/gm, '')

describe('B-005 publication migration', () => {
  it('publishes exactly the six tables', () => {
    assert.deepEqual(code.match(/array\[([^\]]+)\]/)[1].split(',').map((t) => t.trim().replace(/'/g, '')), SIX)
    assert.match(code, /alter publication supabase_realtime add table public\.%I/)
  })

  it('refuses a table with RLS off, and skips tables already published (safe to re-run)', () => {
    assert.match(code, /relrowsecurity/)
    assert.match(code, /raise exception 'public\.% has RLS off/)
    assert.match(code, /if not exists \(\s*select 1 from pg_publication_tables/)
  })

  it('changes nothing else: no rows, policies or grants', () => {
    assert.doesNotMatch(code, /\b(delete|truncate|drop|grant|revoke|update|insert)\b/i)
    assert.doesNotMatch(code, /create policy|alter policy/i)
  })

  it('the app knows the six are published', () => {
    for (const t of SIX) assert.ok(REALTIME_TABLES.includes(t), `${t} in REALTIME_TABLES`)
  })
})
