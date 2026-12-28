// Phones: tap targets and the cookie banner (D-012, D-013). Runs on the phone projects only.
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { measure } from '../lib/inspect.js'

const guest = personas({ perBranch: false }).find((p) => p.id === 'guest')
test.use({ profile: guest.profile, persona: guest })
test.beforeEach(({ page: _page }, testInfo) => test.skip((testInfo.project.use.viewport?.width ?? 1280) >= 600, 'phone projects only'))

test('the page walk catches two crowded 16 px buttons (guards the 24 px rule itself)', async ({ page }) => {
  await page.goto('/signin', { waitUntil: 'domcontentloaded' })
  await page.locator('h1, main').first().waitFor()
  const before = (await measure(page, { phone: true })).smallTargets
  await page.evaluate(() => {
    const box = document.createElement('div')
    box.style.cssText = 'position:absolute;top:10px;left:10px;z-index:9999;display:flex;flex-direction:column'
    box.innerHTML = '<button style="width:60px;height:16px;padding:0">One</button><button style="width:60px;height:16px;padding:0">Two</button>'
    document.body.append(box)
  })
  const m = await measure(page, { phone: true })
  expect(m.smallTargets - before).toBe(2)
  expect(m.smallList.join(' ')).toContain('One (60×16)')
})

test('with the cookie banner showing, the last link on sign-in can still be scrolled clear of it', async ({ page }) => {
  await page.goto('/signin', { waitUntil: 'domcontentloaded' })
  const banner = page.locator('.cookie-consent')
  await expect(banner).toBeVisible()
  const last = page.locator('.hakum-auth-legal-links a').last()
  await last.waitFor({ state: 'attached' }) // the sign-in screen is a lazy chunk; wait until it has drawn
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(300)
  const linkBox = await last.boundingBox()
  const bannerBox = await banner.boundingBox()
  expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(bannerBox.y)
})

// D-071: the preview-only QA Switch must not cover the Team Lead's bottom tabs or push them off screen.
test.describe('QA Switch on the Team Lead floor layout', () => {
  const tl = personas({ perBranch: false }).find((p) => p.id === 'tl-bacoor')
  test.use({ profile: tl.profile, persona: tl })

  test('sits in its own strip below the bottom tabs, and the tabs stay on screen', async ({ page, backend: _backend }, testInfo) => {
    await page.goto('/operations', { waitUntil: 'domcontentloaded' })
    const dock = page.getByRole('navigation', { name: 'Primary navigation' })
    const sw = page.getByTestId('vercel-quick-role-switcher')
    await expect(dock).toBeVisible({ timeout: 20_000 })
    await expect(sw).toBeVisible()
    const d = await dock.boundingBox()
    const s = await sw.boundingBox()
    const vh = page.viewportSize().height
    expect(d.y + d.height, 'bottom tabs end inside the screen').toBeLessThanOrEqual(vh + 1)
    expect(s.y, 'QA Switch starts below the bottom tabs').toBeGreaterThanOrEqual(d.y + d.height - 1)
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the window itself does not scroll').toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath('tl-floor-qa-switch.png') })
  })
})
