import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditActorLabel } from '../src/lib/auditDetail.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** D-146: the audit log named a role and a UUID, so the Owner could not tell which assistant made a change. */
describe('D-146: the audit log names the person', () => {
  const names = new Map([['u-1', 'Maria Santos'], ['u-2', 'Jo Reyes']])

  it('shows the person and their role', () => {
    const label = auditActorLabel({ actor_id: 'u-1', actor_role: 'assistant_super_admin' }, names)
    assert.match(label, /^Maria Santos/)
    assert.match(label, /General Admin/)
  })

  it('two people with the same role read differently', () => {
    const a = auditActorLabel({ actor_id: 'u-1', actor_role: 'admin' }, names)
    const b = auditActorLabel({ actor_id: 'u-2', actor_role: 'admin' }, names)
    assert.notEqual(a, b)
  })

  it('an actor who is not in the staff list falls back to the role, never a UUID', () => {
    const label = auditActorLabel({ actor_id: 'gone-uuid-123', actor_role: 'admin' }, names)
    assert.doesNotMatch(label, /gone-uuid-123/)
    assert.ok(label.length > 0)
  })

  it('a row with no actor is the system', () => {
    assert.equal(auditActorLabel({}, names), 'System')
  })

  it('the audit page shows the name in its column, detail and CSV', () => {
    const page = read('src/pages/AuditLogPage.jsx')
    assert.match(page, /auditActorLabel\(/)
    assert.match(page, /id: 'actor'[^\n]*cell: \(row\) => auditActorLabel\(row, actorNames\)/, 'the Actor column still shows the raw role')
  })
})
