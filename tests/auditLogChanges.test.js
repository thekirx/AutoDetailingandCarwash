import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditChanges } from '../src/lib/auditDetail.js'
import { applyAuditFilters, auditEntityVariants, auditRecordLink, auditSearchOr, manilaDayRange } from '../src/lib/auditQuery.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** A fake query that records each call, so the filters can be checked without a database. */
function recorder() {
  const calls = []
  const q = new Proxy({}, { get: (_t, name) => (...args) => { calls.push([name, ...args]); return q } })
  return { q, calls }
}

describe('B-016 (AD-38): old to new values in words', () => {
  it('lists each changed field as from to, money in pesos', () => {
    const list = auditChanges({
      meta: { changed: ['price_minor', 'is_active', 'name'], old: { price_minor: 25000, is_active: true, name: 'Wash' }, new: { price_minor: 30000, is_active: false, name: 'Wash' } },
    })
    assert.deepEqual(list.map((c) => c.key), ['price_minor', 'is_active', 'name'], 'in the order recorded')
    const price = list.find((c) => c.field === 'Price')
    assert.equal(price.from, '₱250.00')
    assert.equal(price.to, '₱300.00')
    const active = list.find((c) => c.field === 'Is active')
    assert.equal(active.from, 'Yes')
    assert.equal(active.to, 'No')
  })

  it('a new record has nothing before, a deleted one nothing after', () => {
    const made = auditChanges({ meta: { changed: ['name'], old: null, new: { name: 'Coating' } } })
    assert.deepEqual(made, [{ key: 'name', field: 'Name', from: 'nothing', to: 'Coating' }])
    const gone = auditChanges({ meta: { changed: ['name'], old: { name: 'Coating' }, new: null } })
    assert.deepEqual(gone, [{ key: 'name', field: 'Name', from: 'Coating', to: 'nothing' }])
  })

  it('shows empty values as empty, long text short, and never throws on odd meta', () => {
    assert.equal(auditChanges({ meta: { changed: ['note'], old: { note: null }, new: { note: 'x'.repeat(200) } } })[0].from, 'empty')
    assert.ok(auditChanges({ meta: { changed: ['note'], old: { note: '' }, new: { note: 'x'.repeat(200) } } })[0].to.length <= 121)
    assert.deepEqual(auditChanges({}), [])
    assert.deepEqual(auditChanges({ meta: 'nope' }), [])
    assert.deepEqual(auditChanges({ meta: { changed: 'x' } }), [])
  })

  it('the detail dialog shows the list first and keeps the raw data behind a disclosure', () => {
    const page = read('src/pages/AuditLogPage.jsx')
    assert.match(page, /auditChanges\(detailRow\)/)
    assert.match(page, /<details/)
    assert.match(page, /Raw data/)
  })
})

describe('B-016 (AD-37): filters run on the server', () => {
  it('dates mean whole Manila days', () => {
    assert.deepEqual(manilaDayRange('2027-01-02', '2027-01-03'), { fromIso: '2027-01-02T00:00:00+08:00', toIso: '2027-01-04T00:00:00+08:00' })
    assert.deepEqual(manilaDayRange('', ''), { fromIso: null, toIso: null })
  })

  it('applies each filter to the query', () => {
    const { q, calls } = recorder()
    applyAuditFilters(q, { action: 'change.update', entity: 'service', entityId: 's1', from: '2027-01-02', to: '2027-01-02' })
    const names = calls.map((c) => c[0])
    assert.ok(names.includes('eq') && names.includes('in') && names.includes('gte') && names.includes('lt'))
    assert.deepEqual(calls.find((c) => c[0] === 'in'), ['in', 'entity_type', ['service', 'services']])
    assert.deepEqual(calls.find((c) => c[0] === 'lt'), ['lt', 'created_at', '2027-01-03T00:00:00+08:00'])
  })

  it('no filters means no calls', () => {
    const { q, calls } = recorder()
    applyAuditFilters(q, { action: 'all', entity: 'all' })
    assert.deepEqual(calls, [])
  })

  it('a record can be asked for by its singular or plural table name', () => {
    assert.deepEqual(auditEntityVariants('staff_profile'), ['staff_profile', 'staff_profiles'])
    assert.deepEqual(auditEntityVariants('staff_profiles'), ['staff_profiles', 'staff_profile'])
    assert.deepEqual(auditEntityVariants('branch'), ['branch', 'branches'])
  })

  it('search text cannot break the filter string', () => {
    const or = auditSearchOr('a,b(c)%', ['11111111-1111-1111-1111-111111111111', 'not-an-id'])
    assert.doesNotMatch(or.replace(/ilike\.\*[^,]*\*/g, ''), /\(c\)/)
    assert.match(or, /summary\.ilike\./)
    assert.match(or, /actor_id\.in\.\(11111111-1111-1111-1111-111111111111\)/)
    assert.equal(auditSearchOr('   ', []), null)
  })

  it('the page asks the server, offers Load more, and no longer caps at 300 in the browser', () => {
    const page = read('src/pages/AuditLogPage.jsx')
    const lib = read('src/lib/audit.js')
    assert.match(page, /Load more/)
    assert.doesNotMatch(page, /limit: 300/)
    assert.match(lib, /applyAuditFilters\(/)
    assert.match(lib, /\.range\(/)
  })
})

describe('B-016 (AD-39): See changes on a record', () => {
  it('builds a link to the audit log filtered to one record', () => {
    assert.equal(auditRecordLink('service', 's 1'), '/operations/system?tab=audit&entity=service&id=s%201')
  })

  it('services, people and branches link to it', () => {
    for (const f of ['src/pages/ServicesManagePage.jsx', 'src/pages/PeopleManagePage.jsx', 'src/pages/BranchesManagePage.jsx']) {
      const src = read(f)
      assert.match(src, /auditRecordLink\(/, f)
      assert.match(src, /See changes/, f)
    }
  })

  it('the audit page reads the record from the address and can clear it', () => {
    const page = read('src/pages/AuditLogPage.jsx')
    assert.match(page, /searchParams\.get\('entity'\)/)
    assert.match(page, /Show all changes/)
  })
})
