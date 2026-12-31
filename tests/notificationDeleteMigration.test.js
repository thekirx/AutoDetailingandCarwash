// The migration that lets a person delete their own notifications (D-128 follow-up). It must add exactly one
// delete policy, scoped to the owner of the row, refuse to run if the table is not in the expected shape, and have an undo.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const up = readFileSync('supabase/migrations/20261231150000_notification_delete_own.sql', 'utf8')
const downPath = 'scripts/rollback/20261231150000_notification_delete_own.revert.sql'

describe('notification delete-own migration', () => {
  it('adds one delete policy that only matches the row\'s own user', () => {
    assert.match(up, /create policy "Users delete own notifications"/i)
    assert.match(up, /for delete to authenticated/i)
    assert.match(up, /using \(user_id = \(select auth\.uid\(\)\)\)/i)
    assert.equal((up.match(/create policy/gi) || []).length, 1)
  })

  it('grants delete to signed-in users only, never anon', () => {
    assert.match(up, /grant delete on public\.user_notifications to authenticated/i)
    assert.doesNotMatch(up, /to anon|to public/i)
  })

  it('stops loudly if the table, row security or an earlier delete policy is not as expected', () => {
    assert.match(up, /do \$guard\$/)
    assert.match(up, /to_regclass\('public\.user_notifications'\) is null/)
    assert.match(up, /relrowsecurity/)
    assert.match(up, /cmd in \('DELETE', 'ALL'\)/)
  })

  it('runs in one transaction', () => {
    assert.match(up, /^begin;/m)
    assert.match(up, /^commit;/m)
  })

  it('has an undo that removes the policy and the grant', () => {
    assert.ok(existsSync(downPath))
    const down = readFileSync(downPath, 'utf8')
    assert.match(down, /drop policy if exists "Users delete own notifications"/i)
    assert.match(down, /revoke delete on public\.user_notifications from authenticated/i)
  })
})
