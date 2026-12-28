// B-002: an empty email or password on the team login shows the app's own message (like every other form
// error), not the browser's "Please fill out this field" bubble, and sends nothing to the sign-in service.
import { test, expect } from '../fixtures/mockBackend.js'

test.use({ profile: 'anonymous' })

test.describe('team login: empty fields', () => {
  test('empty password: our message, role alert, focus on the password, no sign-in call', async ({ page, backend: _backend }) => {
    const authCalls = []
    page.on('request', (r) => { if (/\/auth\/v1\/token/.test(r.url())) authCalls.push(r.url()) })
    await page.goto('/operations/login', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Email address').fill('someone@hakumautocare.com')
    await page.getByRole('button', { name: /^Sign in$/ }).click()
    const alert = page.getByRole('alert').filter({ hasText: /enter your password/i })
    await expect(alert).toBeVisible()
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
    expect(authCalls).toEqual([])
  })

  test('empty email: our message, focus on the email', async ({ page, backend: _backend }) => {
    await page.goto('/operations/login', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /^Sign in$/ }).click()
    await expect(page.getByRole('alert').filter({ hasText: /enter your (team )?email/i })).toBeVisible()
    await expect(page.getByLabel('Email address')).toBeFocused()
  })
})
