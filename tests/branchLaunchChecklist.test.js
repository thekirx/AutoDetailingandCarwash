import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { branchLaunchGuide } from '../src/lib/liveQueuePath.js'
import { branchStatusChange } from '../src/lib/branchStatusChange.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')
const step = (g, id) => g.steps.find((s) => s.id === id)

/** B-017: the launch checklist was hard-coded and missed the map pin and staff; status changes applied with no confirm. */
describe('B-017: the launch checklist reads real facts', () => {
  const base = { slug: 'imus', name: 'Imus', status: 'active' }

  it('without facts it keeps the old behaviour (crew is still yours to do)', () => {
    const g = branchLaunchGuide(base)
    assert.equal(step(g, 'people').ready, false)
    assert.ok(step(g, 'map'), 'a map pin step is always listed')
  })

  it('the map pin step is ready only when both coordinates are saved', () => {
    assert.equal(step(branchLaunchGuide({ ...base, facts: { latitude: 14.4, longitude: 120.9 } }), 'map').ready, true)
    assert.equal(step(branchLaunchGuide({ ...base, facts: { latitude: 14.4, longitude: null } }), 'map').ready, false)
    assert.equal(step(branchLaunchGuide({ ...base, facts: {} }), 'map').ready, false)
    assert.equal(step(branchLaunchGuide({ ...base, facts: { latitude: 0, longitude: 0 } }), 'map').ready, true, 'zero is a real number')
  })

  it('the crew step is ready once staff are assigned, and says how many', () => {
    const none = step(branchLaunchGuide({ ...base, facts: { staffCount: 0 } }), 'people')
    assert.equal(none.ready, false)
    const some = step(branchLaunchGuide({ ...base, facts: { staffCount: 4 } }), 'people')
    assert.equal(some.ready, true)
    assert.match(some.body, /4/)
  })

  it('a branch that is not live cannot show TV, queue or bookings as ready even with full facts', () => {
    const g = branchLaunchGuide({ ...base, status: 'coming_soon', facts: { latitude: 1, longitude: 1, staffCount: 3 } })
    for (const id of ['tv', 'customer', 'book']) assert.equal(step(g, id).ready, false, id)
  })

  it('the map step points at the place to set it', () => {
    assert.match(step(branchLaunchGuide(base), 'map').body, /map|pin|location/i)
  })

  it('the launch dialog reads the staff count and the page passes the pin', () => {
    const dlg = read('src/components/ops/BranchLaunchDialog.jsx')
    assert.match(dlg, /staff_profiles/)
    assert.match(dlg, /facts/)
    const page = read('src/pages/BranchesManagePage.jsx')
    assert.match(page, /latitude: row\.latitude/)
  })
})

describe('B-017: changing a branch status asks first and says what it does', () => {
  it('turning off a branch is a firm confirm that names what stops', () => {
    const c = branchStatusChange({ name: 'Imus' }, 'inactive')
    assert.equal(c.destructive, true)
    assert.match(c.title, /Imus/)
    assert.match(c.description, /customers/i)
    assert.match(c.description, /booking/i)
  })

  it('setting coming soon says bookings close but the announcement stays', () => {
    const c = branchStatusChange({ name: 'Imus' }, 'coming_soon')
    assert.equal(c.destructive, true)
    assert.match(c.description, /booking/i)
  })

  it('activating says customers can book and see the queue, and is not destructive', () => {
    const c = branchStatusChange({ name: 'Imus' }, 'active')
    assert.equal(c.destructive, false)
    assert.match(c.description, /book/i)
    assert.equal(c.confirmLabel, 'Activate')
  })

  it('the page confirms before it writes', () => {
    const page = read('src/pages/BranchesManagePage.jsx')
    assert.match(page, /branchStatusChange\(/)
    assert.match(page, /pendingStatus|setPendingStatus/)
    assert.doesNotMatch(page, /onClick=\{\(\) => setStatus\(row, value\)\}/, 'the menu must not write directly')
  })
})
