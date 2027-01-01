import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations')

/** The newest migration that (re)creates the select policy decides who can read answers. */
function latestSelectPolicy() {
  let latest = null
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n')
    const at = sql.search(/create policy ops_form_submissions_select\b/i)
    if (at > -1) latest = { file, text: sql.slice(at, sql.indexOf(');', at) + 2) }
  }
  return latest
}

describe('D-154: form answers are readable only by planners, admins and the person who wrote them', () => {
  it('the newest select policy keeps crew to their own submissions', () => {
    const policy = latestSelectPolicy()
    assert.ok(policy, 'no migration creates the ops_form_submissions select policy')
    assert.match(policy.text, /can_edit_planning\(\)/, policy.file)
    assert.match(policy.text, /is_admin\(\)/, policy.file)
    assert.match(policy.text, /created_by = \(select auth\.uid\(\)\)/, policy.file)
    assert.doesNotMatch(policy.text, /using\s*\(\s*true\s*\)/i, `${policy.file} opens every answer to every signed-in user`)
    assert.doesNotMatch(policy.text, /is_staff\(\)/, `${policy.file} opens every answer to all staff, crew included`)
  })
})
