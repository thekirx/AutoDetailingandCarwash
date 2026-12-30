// Tapping a bell notice opens the right page, inside the app, for each kind of person (G07).
//   customer: a car-status notice opens the live queue page and is marked read;
//   Team Lead: a floor notice opens the queue board;
//   a notice that carries an outside link never leaves the app.
// The phone-push tap (service worker) is covered by tests/pushSwClick.test.js and push-delivery.spec.js.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString()

async function serveInbox(page, rows) {
  const read = []
  await page.route('**/rest/v1/user_notifications*', (route) => {
    const req = route.request()
    if (req.method() === 'GET') {
      return route.fulfill({ json: rows.map((r) => (read.includes(r.id) ? { ...r, read_at: new Date().toISOString() } : r)) })
    }
    if (req.method() === 'PATCH') {
      read.push(new URL(req.url()).searchParams.get('id')?.replace('eq.', ''))
      return route.fulfill({ status: 204, body: '' })
    }
    return route.fallback()
  })
  return read
}

test.describe('Customer taps a car-status notice @browsers @journey', () => {
  test.use({
    profile: { id: 'system-customer-visit', email: 'rewards.fixture@example.invalid', role: 'customer' },
    scenario: 'customer-inbox',
  })

  test('"Ready for payment" opens the live queue page and is marked read', async ({ page, backend }) => {
    const read = await serveInbox(page, [
      { id: 'c1', kind: 'booking_status', title: 'Ready for payment', body: 'Your Premium Car Wash visit is ready for payment at the counter.', url: '/account/queue', read_at: null, created_at: minutesAgo(2) },
    ])
    await page.goto('/account', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /notifications/i }).first().click()
    await page.getByRole('link', { name: /Ready for payment/ }).first().click()
    await expect(page).toHaveURL(/\/account\/queue/)
    await expect.poll(() => read).toContain('c1')
    expect(backend.writeCalls.filter((c) => !/user_notifications/.test(c.path))).toEqual([])
  })

  test('a notice with an outside link stays in the app', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- the fixture signs in
    await serveInbox(page, [
      { id: 'c2', kind: 'system', title: 'Special offer', body: 'Tap to see it.', url: 'https://evil.example.com/phish', read_at: null, created_at: minutesAgo(1) },
      { id: 'c3', kind: 'system', title: 'Sneaky offer', body: 'Tap to see it.', url: '//evil.example.com/phish', read_at: null, created_at: minutesAgo(1) },
    ])
    await page.goto('/account', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /notifications/i }).first().click()
    for (const title of ['Special offer', 'Sneaky offer']) {
      const href = await page.getByRole('link', { name: new RegExp(title) }).first().getAttribute('href')
      expect(href, `${title} must not point off site`).toMatch(/^\/account/)
    }
  })
})

test.describe('Team Lead taps a floor notice @browsers @journey', () => {
  test.use({ profile: { id: 'system-tl', email: 'tl@fixture.example.invalid', role: ROLES.TEAM_LEAD, full_name: 'Fixture TL', branch_slug: 'bacoor', permission_grants: {} } })

  test('a waiting-car notice opens the queue board', async ({ page, backend }) => {
    const read = await serveInbox(page, [
      { id: 't1', kind: 'booking_status', title: 'Car waiting', body: 'DB4135 · Premium Car Wash · Bacoor', url: '/operations/queue', read_at: null, created_at: minutesAgo(1) },
    ])
    await page.goto('/operations/attendance', { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: /Notifications/ }).first()
    await expect(bell).toBeVisible({ timeout: 30_000 })
    await bell.click()
    await page.getByRole('link', { name: /Car waiting/ }).first().click()
    await expect(page).toHaveURL(/\/operations\/queue/)
    await expect.poll(() => read).toContain('t1')
    expect(backend.writeCalls.filter((c) => !/user_notifications/.test(c.path))).toEqual([])
  })
})
