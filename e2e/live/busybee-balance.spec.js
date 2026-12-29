// Live, read-only: the Owner sees the real BusyBee (BrandTxt) credit balance on screen, so a drained
// account is noticed before customers stop getting texts. Sends nothing, writes nothing.
//
//   E2E_BASE_URL=https://hakumauto.vercel.app HAKUM_QA_KEY="$(cat ~/.hakum-qa/qa-key.txt)" \
//     npm run e2e:vercel -- e2e/live/busybee-balance --project=desktop-1440 --workers=1
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'

const BOSS = personas({ perBranch: true }).find((p) => p.id === 'boss')

test.describe('BusyBee balance on screen (live, read-only) @desktop-only', () => {
  test.use({ profile: BOSS.profile, persona: BOSS })

  test('Owner → Notifications shows a peso balance from BrandTxt @p:boss', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- the fixture signs in
    await page.goto('/operations/notifications', { waitUntil: 'domcontentloaded' })
    const label = page.getByText('Available SMS Balance')
    await expect(label).toBeVisible({ timeout: 30_000 })
    const value = label.locator('xpath=following-sibling::*[1]')
    await expect(value).toHaveText(/(PHP|₱)\s?[\d,]+(\.\d+)?/, { timeout: 30_000 })
  })
})
