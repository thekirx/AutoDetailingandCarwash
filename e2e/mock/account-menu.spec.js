// Regression: the header Account menu (gear) is where Settings and Sign out live. It must open for
// every role that uses the main operations header without a render error. Found 22 Dec 2026 by the per-role walk: the menu label was
// rendered outside a menu group, so Base UI threw "MenuGroupContext is missing" when it opened.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const staff = (role, id) => ({
  id: `system-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `Fixture ${id}`,
  branch_slug: [ROLES.ADMIN, ROLES.TEAM_LEAD].includes(role) ? 'bacoor' : null, permission_grants: {},
})

for (const [role, id, home] of [
  [ROLES.SUPER_ADMIN, 'boss', '/operations/queue'],
  [ROLES.ADMIN, 'admin', '/operations/queue'],
  [ROLES.OPERATIONS_LEAD, 'opslead', '/operations/queue'],
]) {
  test.describe(`account menu: ${id}`, () => {
    test.use({ profile: staff(role, id) })
    test('opens and offers Settings and Sign out without a render error', async ({ page, backend }) => {
      const problems = []
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
      page.on('console', (m) => { if (m.type() === 'error' && /MenuGroup|render error|Base UI/i.test(m.text())) problems.push(m.text().slice(0, 200)) })
      await page.goto(home, { waitUntil: 'domcontentloaded' })
      const gear = page.getByRole('button', { name: 'Account menu' })
      await expect(gear).toBeVisible({ timeout: 20_000 })
      await gear.click({ force: true }) // a harness toast can sit on top of the gear
      await page.waitForTimeout(800)
      expect(problems, 'no render error when the menu opens').toEqual([])
      await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
      await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()
      expect(backend.writeCalls).toEqual([])
    })
  })
}
