// The two live addresses, tested as a visitor sees them (D-081 area, docs/system/ENVIRONMENTS.md).
// Playwright answers for the real host names from the local build, so the app's own host rule runs for real:
//   www.hakumautocare.com   easy login must not show, not even with ?qa= or an old stored key
//   *.vercel.app            easy login shows (the QA Switch and the demo account cards)
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'

const guest = personas({ perBranch: false }).find((p) => p.id === 'guest')
test.use({ profile: guest.profile, persona: guest })
test.beforeEach(({ page: _page }, testInfo) => test.skip(testInfo.project.name !== 'desktop-1440', 'the host rule does not depend on screen size'))

/** Serve every page and file for `origin` from the local build; /api and Supabase calls stay with the mocked backend. */
async function openAs(page, origin, baseURL) {
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) return route.fallback()
    return route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) })
  })
}

const demoLoginCalls = (page) => {
  const calls = []
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/demo-login') calls.push(r.method()) })
  return calls
}

test.describe('main domain: easy login stays hidden', () => {
  const MAIN = 'https://www.hakumautocare.com'

  for (const path of ['/operations/login', '/signin']) {
    test(`${path} shows no demo accounts and no QA Switch, even with ?qa= and a stored key`, async ({ page, backend: _backend }, testInfo) => {
      await openAs(page, MAIN, testInfo.project.use.baseURL)
      await page.addInitScript(() => localStorage.setItem('hakum.demoQaKey', 'stale-key-from-another-site'))
      const calls = demoLoginCalls(page)
      await page.goto(`${MAIN}${path}?qa=not-a-real-key`, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('button', { name: /^Sign in$/ })).toBeVisible({ timeout: 20_000 })
      await page.waitForTimeout(800)
      await expect(page.getByTestId('vercel-quick-role-switcher')).toHaveCount(0)
      await expect(page.getByText(/demo (team )?accounts?|demo customer|QA Switch/i)).toHaveCount(0)
      expect(await page.evaluate(() => localStorage.getItem('hakum.demoQaKey')), 'the old key is removed on the main domain').toBeNull()
      expect(calls, 'the page never calls /api/demo-login on the main domain').toEqual([])
    })
  }
})

test.describe('Vercel test link: easy login is visible', () => {
  const PREVIEW = 'https://hakumauto-qa-preview.vercel.app'

  test('/operations/login lists the demo team accounts and shows the QA Switch', async ({ page, backend: _backend }, testInfo) => {
    await openAs(page, PREVIEW, testInfo.project.use.baseURL)
    await page.goto(`${PREVIEW}/operations/login`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('vercel-quick-role-switcher')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Demo team accounts')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Super Admin\b/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Team Lead\b/ }).first()).toBeVisible()
  })

  test('/signin shows the demo customer card', async ({ page, backend: _backend }, testInfo) => {
    await openAs(page, PREVIEW, testInfo.project.use.baseURL)
    await page.goto(`${PREVIEW}/signin`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Demo customer').first()).toBeVisible({ timeout: 20_000 })
  })
})
