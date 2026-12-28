import { test, expect } from '../fixtures/mockBackend.js'

test.describe('system browser smoke', () => {
  test.use({ profile: { id: 'tl-fixture', email: 'tl.fixture@example.invalid', role: 'team_lead', branch_slug: 'bacoor' } })

  test('Team Lead reaches the queue through the real application router', async ({ page, backend }) => {
    const pageErrors = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    await page.goto('/operations/queue')
    await expect(page).toHaveURL(/\/operations\/queue/)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByText(/queue/i).first()).toBeVisible()
    expect(pageErrors).toEqual([])
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('background reminder sweep', () => {
  test.use({ profile: { id: 'boss-fixture', email: 'boss.fixture@example.invalid', role: 'BossMich', full_name: 'QA Owner', is_active: true } })

  // Any staff screen asks the server, once per browser session, to run reminders that are due.
  // The server keeps its own cooldown and never texts a customer twice for the same reminder,
  // so this is the app's own background job, not something the user saved.
  test('a staff screen asks for the sweep once, in the background, and it is not a user write', async ({ page, backend }) => {
    await page.goto('/operations/finance?tab=sales')
    await expect.poll(() => backend.backgroundCalls.length, { timeout: 8000 }).toBe(1)
    await page.goto('/operations/finance?tab=pl')
    await page.waitForTimeout(3500)
    expect(backend.backgroundCalls).toEqual([{ method: 'POST', path: '/api/notifications', operation: 'automation-sweep' }])
    expect(backend.writeCalls).toEqual([])
  })
})
