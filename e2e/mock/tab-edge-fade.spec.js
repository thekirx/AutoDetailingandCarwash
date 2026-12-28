// D-018: on a phone the tab bar is wider than the screen, and the last tab was cut off with no hint that the bar
// scrolls. The bar now fades the edge that hides more tabs: the right edge at first, the left edge once scrolled to
// the end. On a wide screen where every tab fits, nothing fades. Mock backend; the Owner's Employees hub has the
// most tabs.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const boss = { id: 'system-boss', email: 'boss@fixture.example.invalid', role: ROLES.SUPER_ADMIN, full_name: 'Fixture boss', branch_slug: null, permission_grants: {} }

async function openTabs(page) {
  await page.goto('/operations/employees', { waitUntil: 'domcontentloaded' })
  const bar = page.getByRole('tablist').first()
  await expect(bar).toBeVisible({ timeout: 30_000 })
  return bar
}

const state = (bar) => bar.evaluate((el) => ({
  overflows: el.scrollWidth - el.clientWidth > 2,
  start: el.dataset.fadeStart || null,
  end: el.dataset.fadeEnd || null,
  mask: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage || 'none',
}))

test.describe('tab bars show they scroll (D-018) @a11y', () => {
  test.use({ profile: boss })

  test('a bar wider than the screen fades the edge that hides tabs, and follows the scroll', async ({ page, backend }, info) => {
    expect(backend).toBeTruthy() // the backend fixture is what signs the browser in
    const bar = await openTabs(page)
    const first = await state(bar)
    if (!first.overflows) {
      // Wide screens: every tab fits, so nothing may fade.
      expect(info.project.name).not.toBe('iphone-390')
      expect(first).toMatchObject({ start: null, end: null, mask: 'none' })
      return
    }
    expect(first).toMatchObject({ start: null, end: 'true' })
    expect(first.mask).toContain('linear-gradient')

    await bar.evaluate((el) => { el.scrollLeft = el.scrollWidth })
    await expect.poll(() => state(bar), { timeout: 5_000 }).toMatchObject({ start: 'true', end: null })

    await bar.evaluate((el) => { el.scrollLeft = 0 })
    await expect.poll(() => state(bar), { timeout: 5_000 }).toMatchObject({ start: null, end: 'true' })
  })

  test('on a phone the Employees tab bar does overflow, so the fade is really exercised', async ({ page, backend }, info) => {
    test.skip(info.project.name !== 'iphone-390', 'phone only')
    expect(backend).toBeTruthy()
    const bar = await openTabs(page)
    expect((await state(bar)).overflows).toBe(true)
  })
})
