// A push message reaches the service worker and shows the notification that was sent (title, body, page, tag).
// Chromium only: it is the one engine that lets a test deliver a push (DevTools protocol). Other engines' opt-in is in
// notifications-push-voice.spec.js; the click handler is unit-tested in tests/pushSwClick.test.js.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

// The full Chromium build: the stripped headless shell crashes when a service worker shows a notification.
test.use({ channel: 'chromium' })

const staff = (role, id) => ({ id: 'system-' + id, email: id + '@fixture.example.invalid', role, full_name: 'Fixture ' + id, branch_slug: null, permission_grants: {} })

test.describe('Push arrives on the device @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss'), serviceWorkers: 'allow' })

  test('the service worker shows the title, body and page that were sent', async ({ page, context, browserName, backend }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test deliver a push message to a service worker (DevTools protocol).')
    await context.grantPermissions(['notifications'])
    await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => navigator.serviceWorker.register('/push-sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready))
    const cdp = await context.newCDPSession(page)
    const registrationId = await new Promise((resolve) => {
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        const reg = registrations.find((r) => r.scopeURL.endsWith('/') && !r.isDeleted)
        if (reg) resolve(reg.registrationId)
      })
      cdp.send('ServiceWorker.enable')
    })
    const origin = new URL(page.url()).origin
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin,
      registrationId,
      data: JSON.stringify({ title: 'Ready for payment', body: 'Toyota Vios NAB1234 is ready for payment.', url: '/operations/pos', tag: 'pos-fixture' }),
    })
    const shown = await expect
      .poll(async () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, url: n.data?.url, tag: n.tag }))), { timeout: 10_000 })
      .toEqual([{ title: 'Ready for payment', body: 'Toyota Vios NAB1234 is ready for payment.', url: '/operations/pos', tag: 'pos-fixture' }])
    void shown
    expect(backend.writeCalls).toEqual([])
  })
})
