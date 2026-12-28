// E09 / D-094: the Owner sets one geofence radius and shift hours for every branch
// (Attendance → Settings → "Network geofence and shifts" → "Apply to all branches"). Mock backend. Three cases:
//   1. the click sends ONE update of branches (all branches) with the radius and hours typed;
//   2. when the database changes every branch, the screen says how many;
//   3. when row-level security filters the update to 0 rows (200 with no rows), it says nothing was saved.
// The live half (the Owner's update changes the row, other roles change nothing) is
// `node --env-file=.env scripts/qa/prove-branch-settings-write.mjs`.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const boss = { id: 'system-boss', email: 'boss@fixture.example.invalid', role: ROLES.SUPER_ADMIN, full_name: 'Fixture boss', branch_slug: null, permission_grants: {} }
const branchWrites = (backend) => backend.writeCalls.filter((c) => c.method === 'PATCH' && c.path.endsWith('/rest/v1/branches'))

async function applyRadius(page, radius, { answer } = {}) {
  if (answer) {
    await page.route('**/rest/v1/branches*', (route) =>
      route.request().method() === 'PATCH' ? route.fulfill({ status: 200, json: answer }) : route.fallback())
  }
  await page.goto('/operations/attendance?tab=settings', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Network geofence and shifts')).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Geofence radius (meters)').fill(String(radius))
  await page.getByRole('button', { name: 'Apply to all branches' }).click()
}

test.describe('Attendance settings: network geofence and shifts (E09) @journey @desktop-only', () => {
  test.use({ profile: boss })

  test('"Apply to all branches" sends one update of every branch with the typed radius and hours', async ({ page, backend }) => {
    await applyRadius(page, 35)
    await expect.poll(() => branchWrites(backend).length, { timeout: 10_000 }).toBe(1)
    const [call] = branchWrites(backend)
    expect(decodeURIComponent(call.query)).toContain('slug=not.is.null')
    const body = JSON.parse(call.body)
    expect(body.geofence_radius_m).toBe(35)
    expect(body.shift_start).toMatch(/^\d{2}:\d{2}/)
    expect(body.shift_end).toMatch(/^\d{2}:\d{2}/)
    expect(Object.keys(body).sort()).toEqual(['geofence_radius_m', 'shift_end', 'shift_start', 'updated_at'])
    await expect(page.getByText('Writes are disabled in isolated browser audit')).toBeVisible()
  })

  test('when every branch is changed the screen says how many', async ({ page, backend }) => {
    expect(backend).toBeTruthy() // the backend fixture is what signs the browser in
    await applyRadius(page, 35, { answer: ['bacoor', 'batangas', 'dasmarinas', 'hq', 'imus'].map((slug) => ({ slug })) })
    await expect(page.getByText('Applied to 5 branches')).toBeVisible({ timeout: 10_000 })
  })

  test('an update that row-level security filters to 0 rows says nothing was saved', async ({ page, backend }) => {
    expect(backend).toBeTruthy()
    await applyRadius(page, 35, { answer: [] })
    await expect(page.getByText(/Nothing was saved/)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/Applied to/)).toHaveCount(0)
  })
})
