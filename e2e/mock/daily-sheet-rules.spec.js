// D18: the Owner edits a Daily Sheet pay rule in the browser (Settings → Daily sheet) and the screen sends
// exactly one compensation_settings upsert carrying the new value. Runs on the mock backend, which answers
// every write with 409, so this also proves the screen reports a failed save instead of claiming success.
// A value out of range is refused by the form and sends nothing.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const boss = { id: 'system-boss', email: 'boss@fixture.example.invalid', role: ROLES.SUPER_ADMIN, full_name: 'Fixture boss', branch_slug: null, permission_grants: {} }
const compWrites = (backend) => backend.writeCalls.filter((c) => c.path.endsWith('/rest/v1/compensation_settings'))

test.describe('Daily Sheet pay rules: edit in the browser (D18) @journey @desktop-only', () => {
  test.use({ profile: boss })

  test('saving a new wash pool % sends one upsert with that value, and a failed save says so', async ({ page, backend }) => {
    await page.goto('/operations/settings/daily-sheet', { waitUntil: 'domcontentloaded' })
    const pool = page.getByLabel('Wash pool %', { exact: true })
    await expect(pool).toBeVisible({ timeout: 20_000 })
    await pool.fill('37')
    await page.getByRole('button', { name: 'Save rules' }).click()

    await expect.poll(() => compWrites(backend).length, { timeout: 10_000 }).toBe(1)
    const [call] = compWrites(backend)
    expect(call.method).toBe('POST')
    expect(call.query).toContain('on_conflict=id')
    const body = JSON.parse(call.body.length < 240 ? call.body : `${call.body.slice(0, call.body.lastIndexOf(','))}}`)
    expect(body.id).toBe(1)
    expect(Number(body.wash_pool_pct)).toBe(37)
    expect(call.body).not.toContain('"rules"')
    await expect(page.getByText('Writes are disabled in isolated browser audit')).toBeVisible()
    await expect(page.getByText('Daily sheet rules saved')).toHaveCount(0)
  })

  test('a wash pool % above 100 is refused by the form and sends nothing', async ({ page, backend }) => {
    await page.goto('/operations/settings/daily-sheet', { waitUntil: 'domcontentloaded' })
    const pool = page.getByLabel('Wash pool %', { exact: true })
    await expect(pool).toBeVisible({ timeout: 20_000 })
    await pool.fill('150')
    await page.getByRole('button', { name: 'Save rules' }).click()
    // The field has max=100, so the browser itself refuses the form (the app's own check is the second line).
    expect(await pool.evaluate((el) => el.validity.rangeOverflow)).toBe(true)
    await page.waitForTimeout(500)
    expect(compWrites(backend)).toEqual([])
  })
})
