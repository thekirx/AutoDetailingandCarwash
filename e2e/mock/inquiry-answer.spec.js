// J21: the Owner answers a website contact inquiry in the browser (CRM → Inquiries → Contact → "Mark contacted").
// Mock backend; one inquiry is served by this test. Three cases:
//   1. the click sends one update of that inquiry's status;
//   2. a refused save (the mock answers every write 409) shows the error;
//   3. a save that row-level security filters to 0 rows (200 with no rows) must say nothing was saved, not
//      quietly reload as if it worked — the common frontend RLS trap.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const boss = { id: 'system-boss', email: 'boss@fixture.example.invalid', role: ROLES.SUPER_ADMIN, full_name: 'Fixture boss', branch_slug: null, permission_grants: {} }
const INQUIRY = { id: 'inq-fixture-1', name: 'Fixture Visitor', phone: '+630000000000', email: 'visitor@fixture.example.invalid', subject: 'Ceramic coating price', message: 'How much is ceramic for a sedan?', status: 'new', created_at: new Date(Date.now() - 3600e3).toISOString() }
const inquiryWrites = (backend) => backend.writeCalls.filter((c) => c.path.endsWith('/rest/v1/contact_inquiries'))

async function openContactTab(page, { rlsFiltersWrite = false } = {}) {
  await page.route('**/rest/v1/contact_inquiries*', async (route) => {
    const method = route.request().method()
    if (method === 'GET') return route.fulfill({ json: [INQUIRY] })
    if (method === 'PATCH' && rlsFiltersWrite) return route.fulfill({ status: 200, json: [] })
    return route.fallback()
  })
  await page.goto('/operations/crm?tab=inquiries', { waitUntil: 'domcontentloaded' })
  await page.getByRole('tab', { name: 'Contact' }).click({ timeout: 30_000 })
  await expect(page.getByText(INQUIRY.message)).toBeVisible({ timeout: 20_000 })
}

test.describe('CRM inquiries: answer an inquiry in the browser (J21) @journey @desktop-only', () => {
  test.use({ profile: boss })

  test('"Mark contacted" sends one status update for that inquiry, and a refused save says so', async ({ page, backend }) => {
    await openContactTab(page)
    await page.getByRole('button', { name: 'Mark contacted' }).click()
    await expect.poll(() => inquiryWrites(backend).length, { timeout: 10_000 }).toBe(1)
    const [call] = inquiryWrites(backend)
    expect(call.method).toBe('PATCH')
    expect(decodeURIComponent(call.query)).toContain(`id=eq.${INQUIRY.id}`)
    expect(JSON.parse(call.body)).toEqual({ status: 'contacted' })
    await expect(page.getByText('Writes are disabled in isolated browser audit')).toBeVisible()
  })

  test('a save that row-level security filters to 0 rows says nothing was saved', async ({ page, backend }) => {
    expect(backend).toBeTruthy() // the backend fixture is what signs the browser in
    await openContactTab(page, { rlsFiltersWrite: true })
    await page.getByRole('button', { name: 'Mark contacted' }).click()
    await expect(page.getByText(/Nothing was saved/)).toBeVisible({ timeout: 10_000 })
  })
})
