// D-053: only 1 of 46 active staff had alerts on, because staff had to find a small chip. A staff device that can
// take push and has not been asked now gets the same one-time "Enable alerts" question the customer app already shows.
//   - appears once after sign-in, only when the browser can take push and permission is still undecided;
//   - "Not now" / Escape is remembered on that device, so it never nags again;
//   - a device that already allowed alerts is never asked.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const TL = { id: 'system-tl', email: 'tl@fixture.example.invalid', role: ROLES.TEAM_LEAD, full_name: 'Fixture TL', branch_slug: 'bacoor', permission_grants: {} }
const ADMIN = { id: 'system-admin', email: 'admin@fixture.example.invalid', role: ROLES.ADMIN, full_name: 'Fixture Admin', branch_slug: 'bacoor', permission_grants: {} }

// The browser's permission state and push service are outside the app; stand in for them.
async function pushCapableDevice(page, { permission = 'default' } = {}) {
  await page.addInitScript((initial) => {
    if (!('PushManager' in window) || !('Notification' in window)) return
    Object.defineProperty(Notification, 'permission', { get: () => initial, configurable: true })
    // A device that already allowed alerts holds a push subscription; a new one holds none.
    const sub = { endpoint: 'https://push.example.invalid/sub/fixture', toJSON: () => ({ endpoint: 'https://push.example.invalid/sub/fixture', keys: {} }), unsubscribe: async () => true, options: {} }
    window.PushManager.prototype.getSubscription = async function () { return initial === 'granted' ? sub : null }
  }, permission)
}

async function pushIsPossibleHere(page) {
  // iPhone/iPad Safari takes push only inside the Home Screen app (src/lib/installApp.js): there the app shows install guidance instead.
  return page.evaluate(() => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    && !(/iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches))
}

for (const [label, profile, start] of [['Team Lead (floor shell)', TL, '/operations/attendance'], ['Branch Admin (admin shell)', ADMIN, '/operations/finance']]) {
  test.describe(`Staff alerts question: ${label} @journey`, () => {
    test.use({ profile, serviceWorkers: 'allow', pushPrompt: 'fresh' })

    test('is asked once, and "Not now" is remembered on this device', async ({ page, backend }) => {
      await pushCapableDevice(page)
      await page.goto(start, { waitUntil: 'domcontentloaded' })
      test.skip(!(await pushIsPossibleHere(page)), 'this browser has no push, so no question is asked (install guidance covers it)')
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('button', { name: 'Enable alerts' })).toBeVisible({ timeout: 20_000 })
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(4000) // the question waits ~1.6 s after the page opens
      await expect(dialog).toHaveCount(0)
      expect(backend.writeCalls).toEqual([])
    })

    test('a device that already allowed alerts is never asked', async ({ page, backend }) => {
      await pushCapableDevice(page, { permission: 'granted' })
      await page.goto(start, { waitUntil: 'domcontentloaded' })
      test.skip(!(await pushIsPossibleHere(page)), 'this browser has no push')
      await page.waitForTimeout(4000)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(backend.writeCalls).toEqual([])
    })
  })
}
