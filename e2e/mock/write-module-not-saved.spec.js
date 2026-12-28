// The write module in the browser (architecture review 27 Dec, candidate 1). Row-level security that hides a row
// makes an update change 0 rows with no error (the database answers 200 and []). Before src/lib/checkedWrite.js the
// Vouchers screen said "<code> paused." anyway. Mock backend; one voucher is served by this test. Three cases:
//   1. "Turn off" sends one update of that voucher, and asks for the changed row back;
//   2. a save that changes the row says it was paused;
//   3. a save that row-level security filters to 0 rows says nothing was saved, not "paused".
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const boss = { id: 'system-boss', email: 'boss@fixture.example.invalid', role: ROLES.SUPER_ADMIN, full_name: 'Fixture boss', branch_slug: null, permission_grants: {} }
const VOUCHER = {
  id: 'pv-fixture-1', code: 'E2EFIXTURE', title: 'Fixture voucher', rules_text: null, discount_kind: 'percent',
  discount_percent: 10, discount_amount_minor: null, applies_to: 'any', service_id: null, starts_on: '2026-01-01', ends_on: '2099-12-31',
  max_uses: 100, uses_count: 0, max_per_customer: null, is_active: true, created_at: new Date().toISOString(), services: null,
}
const voucherWrites = (backend) => backend.writeCalls.filter((c) => c.method === 'PATCH' && c.path.endsWith('/rest/v1/promo_vouchers'))

async function turnOff(page, answer) {
  await page.route('**/rest/v1/promo_vouchers*', (route) => {
    const method = route.request().method()
    if (method === 'GET') return route.fulfill({ json: [VOUCHER] })
    if (method === 'PATCH' && answer) return route.fulfill({ status: 200, json: answer })
    return route.fallback()
  })
  await page.goto('/operations/vouchers', { waitUntil: 'domcontentloaded' })
  const row = page.getByRole('row', { name: new RegExp(VOUCHER.code) })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.getByRole('button', { name: 'Turn off' }).click()
}

test.describe('Vouchers: a save row-level security hides is not reported as done @journey @desktop-only', () => {
  test.use({ profile: boss })

  test('"Turn off" sends one update of that voucher and reads the changed row back', async ({ page, backend }) => {
    await turnOff(page)
    await expect.poll(() => voucherWrites(backend).length, { timeout: 10_000 }).toBe(1)
    const [call] = voucherWrites(backend)
    const query = decodeURIComponent(call.query)
    expect(query).toContain(`id=eq.${VOUCHER.id}`)
    expect(query).toContain('select=id')
    expect(JSON.parse(call.body).is_active).toBe(false)
  })

  test('a save that changes the row says the voucher is paused', async ({ page, backend }) => {
    expect(backend).toBeTruthy() // the backend fixture is what signs the browser in
    await turnOff(page, [{ id: VOUCHER.id }])
    await expect(page.getByText(`${VOUCHER.code} paused.`)).toBeVisible({ timeout: 10_000 })
  })

  test('a save that row-level security filters to 0 rows says nothing was saved', async ({ page, backend }) => {
    expect(backend).toBeTruthy()
    await turnOff(page, [])
    await expect(page.getByText(/Nothing was saved/)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(`${VOUCHER.code} paused.`)).toHaveCount(0)
  })
})
