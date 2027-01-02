import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canAccessReviews, getOperationsNav, ROLES } from '../src/auth/permissions.js'

const flat = (items) => items.flatMap((i) => [i, ...(i.children || [])])

/** D-152 (D-129 seen again): Reviews opened from search only. Everyone who can open it gets a menu entry. */
describe('D-152: Reviews has a menu entry for every role that can open it', () => {
  const profiles = {
    owner: { id: 'u1', role: ROLES.SUPER_ADMIN },
    admin: { id: 'u2', role: ROLES.ADMIN, branch_slug: 'bacoor' },
    operations_lead: { id: 'u3', role: ROLES.OPERATIONS_LEAD },
  }
  for (const [name, profile] of Object.entries(profiles)) {
    it(`${name} sees Reviews in the menu`, () => {
      assert.equal(canAccessReviews(profile), true)
      const entry = flat(getOperationsNav(profile)).find((i) => i.to === '/operations/reviews')
      assert.ok(entry, `${name} can open /operations/reviews but the menu has no entry`)
      assert.equal(entry.label, 'Reviews')
    })
  }

  it('a role that cannot open Reviews is not shown it', () => {
    const staff = { id: 'u4', role: ROLES.STAFF, branch_slug: 'bacoor' }
    assert.equal(canAccessReviews(staff), false)
    assert.ok(!flat(getOperationsNav(staff)).some((i) => i.to === '/operations/reviews'))
  })
})
