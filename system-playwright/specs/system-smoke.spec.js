import { test, expect } from '../fixtures/app.js'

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
