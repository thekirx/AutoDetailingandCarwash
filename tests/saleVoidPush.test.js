/**
 * D-109: a void request (D-036) rang the approvers' bell but never their phone. The database writes the bell rows
 * (request_sale_void / decide_sale_void); these events only push, to the same people, and only for the person who
 * just acted, while the request is fresh.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { OPS_EVENTS, buildOpsEventCopy, notifyOpsEvent } from '../server/notifyOpsEvent.mjs'
import { NOTIFY_EVENTS } from '../src/lib/notifyRouting.js'

const now = () => new Date().toISOString()
const STAFF = [
  { id: 'owner', role: 'BossMich', is_active: true },
  { id: 'lucy', role: 'assistant_super_admin', is_active: true, permission_grants: { finance_write: true } },
  { id: 'asa-no-finance', role: 'assistant_super_admin', is_active: true, permission_grants: {} },
  { id: 'ba', role: 'admin', branch_slug: 'bacoor', is_active: true },
  { id: 'tl', role: 'team_lead', branch_slug: 'bacoor', is_active: true },
]

function fakeDb(request) {
  const writes = []
  return {
    writes,
    from(table) {
      let op = 'select'
      const filters = {}
      const chain = {
        select: () => chain,
        insert: (rows) => { op = 'insert'; writes.push({ table, rows }); return chain },
        update: (patch) => { op = 'update'; writes.push({ table, patch }); return chain },
        eq: (k, v) => { filters[k] = v; return chain },
        is: () => chain,
        in: (k, v) => { filters[k] = v; return chain },
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: table === 'sale_void_requests' ? request : table === 'branches' ? { name: 'Hakum Auto Care Bacoor' } : null }),
        then: (ok, fail) => {
          let data = []
          if (table === 'staff_profiles' && op === 'select') {
            data = STAFF.filter((p) => (filters.id ? filters.id.includes(p.id) : filters.role ? filters.role.includes(p.role) : true))
          }
          return Promise.resolve({ data, error: null }).then(ok, fail)
        },
      }
      return chain
    },
  }
}

const pending = () => ({ id: 'v1', sale_id: 's1', branch: 'bacoor', reason: 'Charged twice by mistake', status: 'pending', requested_by: 'ba', requested_at: now(), decided_by: null, decided_at: null, decision_note: null, sales: { total_minor: 25000 } })

describe('sale void push (D-109)', () => {
  it('both events are known and routed', () => {
    for (const e of ['sale_void_requested', 'sale_void_decided']) {
      assert.ok(OPS_EVENTS.includes(e), e)
      assert.ok(NOTIFY_EVENTS[e], e)
    }
    assert.deepEqual(NOTIFY_EVENTS.sale_void_requested.roles, ['BossMich', 'assistant_super_admin'])
    assert.equal(NOTIFY_EVENTS.sale_void_requested.grant, 'finance_write')
  })

  it('the copy matches the bell the database wrote', () => {
    const ask = buildOpsEventCopy('sale_void_requested', { requestId: 'v1', branchName: 'Bacoor', amountMinor: 25000, reason: 'Charged twice by mistake' })
    assert.equal(ask.title, 'A Branch Admin asked to void a sale')
    assert.equal(ask.body, 'Bacoor · ₱250 · Charged twice by mistake')
    assert.equal(ask.tag, 'sale-void-v1')
    const yes = buildOpsEventCopy('sale_void_decided', { requestId: 'v1', approved: true, reason: 'Charged twice by mistake' })
    assert.equal(yes.title, 'Void approved')
    assert.equal(yes.body, 'Charged twice by mistake')
    const no = buildOpsEventCopy('sale_void_decided', { requestId: 'v1', approved: false, note: 'The sale was right', reason: 'x' })
    assert.equal(no.title, 'Void rejected')
    assert.equal(no.body, 'The sale was right')
    assert.equal(no.tag, 'sale-void-v1')
  })

  it('the request pushes to the Owner and assistant owners who may approve, not to anyone else', async () => {
    const db = fakeDb(pending())
    const out = await notifyOpsEvent(db, { event: 'sale_void_requested', id: 'v1', actor: { id: 'ba', role: 'admin', branch_slug: 'bacoor' } })
    assert.equal(out.targets, 2)
    assert.equal(out.copy.title, 'A Branch Admin asked to void a sale')
    assert.equal(db.writes.some((w) => w.table === 'user_notifications'), false, 'the database already wrote the bell')
  })

  it('only the person who asked, while it is waiting and fresh', async () => {
    const other = await notifyOpsEvent(fakeDb(pending()), { event: 'sale_void_requested', id: 'v1', actor: { id: 'tl', role: 'team_lead' } })
    assert.equal(other.status, 403)
    const stale = await notifyOpsEvent(fakeDb({ ...pending(), requested_at: '2020-01-01T00:00:00Z' }), { event: 'sale_void_requested', id: 'v1', actor: { id: 'ba', role: 'admin' } })
    assert.equal(stale.status, 403)
    const decided = await notifyOpsEvent(fakeDb({ ...pending(), status: 'approved' }), { event: 'sale_void_requested', id: 'v1', actor: { id: 'ba', role: 'admin' } })
    assert.equal(decided.status, 403)
    const missing = await notifyOpsEvent(fakeDb(null), { event: 'sale_void_requested', id: 'v1', actor: { id: 'ba', role: 'admin' } })
    assert.equal(missing.status, 404)
  })

  it('the answer pushes to the Branch Admin who asked, only from the approver who decided', async () => {
    const approved = { ...pending(), status: 'approved', decided_by: 'owner', decided_at: now() }
    const db = fakeDb(approved)
    const out = await notifyOpsEvent(db, { event: 'sale_void_decided', id: 'v1', actor: { id: 'owner', role: 'BossMich' } })
    assert.equal(out.targets, 1)
    assert.equal(out.copy.title, 'Void approved')
    assert.equal(db.writes.some((w) => w.table === 'user_notifications'), false)
    const someoneElse = await notifyOpsEvent(fakeDb(approved), { event: 'sale_void_decided', id: 'v1', actor: { id: 'lucy', role: 'assistant_super_admin' } })
    assert.equal(someoneElse.status, 403)
    const stillWaiting = await notifyOpsEvent(fakeDb(pending()), { event: 'sale_void_decided', id: 'v1', actor: { id: 'owner', role: 'BossMich' } })
    assert.equal(stillWaiting.status, 403)
  })

  it('an approver who voids at once pushes to no one (they asked and decided)', async () => {
    const self = { ...pending(), status: 'approved', requested_by: 'owner', decided_by: 'owner', decided_at: now() }
    const out = await notifyOpsEvent(fakeDb(self), { event: 'sale_void_decided', id: 'v1', actor: { id: 'owner', role: 'BossMich' } })
    assert.equal(out.targets, 0)
  })
})
