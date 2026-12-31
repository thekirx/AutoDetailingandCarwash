// Server guards found missing by the RPC sweep (31 Dec 2026, scripts/prove-rpc-guards.mjs, always rolled back):
//  - a Branch Admin could archive any branch and switch any branch on, coming-soon ones included (the screen says
//    only the Owner, or an assistant owner with the branches grant, may: canCreateBranches);
//  - any signed-in user, customers included, could write audit-log rows;
//  - sync_product_stock_group, called by nothing, could be run by anyone.
// Each test reads the newest migration that defines the function, which is what production runs.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
const read = (f) => readFileSync(`supabase/migrations/${f}`, 'utf8').replace(/\r\n/g, '\n')

function latestBody(fn) {
  const re = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\s*\\(`, 'i')
  const file = files.filter((f) => re.test(read(f))).at(-1)
  assert.ok(file, `some migration defines ${fn}`)
  const sql = read(file)
  const start = sql.search(re)
  const tag = sql.slice(start).match(/as\s+(\$[a-z_]*\$)/i)[1]
  const bodyStart = sql.indexOf(tag, start) + tag.length
  return { file, body: sql.slice(bodyStart, sql.indexOf(tag, bodyStart)) }
}

for (const fn of ['archive_branch', 'reactivate_branch']) {
  test(`${fn}: only the Owner, or an assistant owner with the branches grant, as on the screen`, () => {
    const { file, body } = latestBody(fn)
    assert.match(body, /is_super_admin\(\)/, `${file}: ${fn} checks the Owner`)
    assert.match(body, /is_assistant_super_admin\(\)\s+and\s+public\.asa_has_grant\('branches'\)/, `${file}: ${fn} checks the branches grant`)
    assert.doesNotMatch(body, /not\s+public\.is_admin\(\)/, `${file}: ${fn} must not let a Branch Admin through via is_admin()`)
  })
}

test('write_audit_event: only active staff write audit rows', () => {
  const { file, body } = latestBody('write_audit_event')
  assert.match(body, /if\s+caller_role\s+is\s+null\s+then\s+raise\s+exception\s+using\s+errcode\s*=\s*'42501'/i, `${file}: refuses a caller with no active staff profile`)
  const refuse = body.search(/caller_role\s+is\s+null/i)
  const insert = body.search(/insert\s+into\s+public\.audit_logs/i)
  assert.ok(refuse > 0 && refuse < insert, 'the refusal comes before the insert')
})

test('sync_product_stock_group: no client role may run it', () => {
  const revoked = files.some((f) => /revoke\s+execute\s+on\s+function\s+public\.sync_product_stock_group\s*\(\s*uuid\s*\)\s+from\s+public\s*,\s*anon\s*,\s*authenticated/i.test(read(f)))
  assert.ok(revoked, 'a migration revokes execute on sync_product_stock_group(uuid) from public, anon, authenticated')
})

test('claim_referral_reward: only the POS roles, at the sale\'s branch (D-126: crew could use up a customer\'s reward)', () => {
  const { file, body } = latestBody('claim_referral_reward')
  assert.doesNotMatch(body, /if\s+not\s+public\.is_staff\(\)\s+then/i, `${file}: is_staff() lets crew through`)
  assert.match(body, /caller_role\s+not\s+in\s+\('admin',\s*'BossMich',\s*'assistant_super_admin'\)/, `${file}: the POS roles only`)
  assert.match(body, /asa_has_grant\('pos'\)/, `${file}: an assistant owner needs the POS grant`)
  assert.match(body, /user_has_branch_access\(s\.branch\)/, `${file}: the sale's branch`)
})
