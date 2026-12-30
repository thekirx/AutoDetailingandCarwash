// In-app notifications, web push and the POS voice line, in every browser engine (@browsers runs on Chromium
// desktop + iPhone, Firefox and WebKit). Mock backend; the database and the push send are tested in
// tests/*notif*, tests/webPush*, tests/push*, and live by scripts/probe-notification-reachability.mjs and scripts/probe-notification-links.mjs (read-only).
//   1. Bell: unread count in its name; opening an alert marks that one read and goes to its page.
//   2. Push opt-in: "Enable alerts" asks permission, subscribes with the app key and saves the subscription on the
//      server (endpoint + keys). A browser without push says why instead of failing silently.
//   3. Push arrives: see push-delivery.spec.js (Chromium only).
//   4. Voice: "Voice on" says "Payment announcements are on."; the replay button says
//      "<make> <model>, plate <spelled>, is ready for payment." in a Philippine voice when the AI voice is off.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const staff = (role, id, extra = {}) => ({
  id: `system-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `Fixture ${id}`, branch_slug: null, permission_grants: {}, ...extra,
})
const now = Date.now()
const ALERTS = [
  { id: 'n-void', kind: 'system', title: 'A Branch Admin asked to void a sale', body: 'bacoor · 500.00 · Charged twice by mistake', url: '/operations/finance?tab=approvals', read_at: null, created_at: new Date(now - 60_000).toISOString() },
  { id: 'n-old', kind: 'sheet_submitted', title: 'Daily Sheet submitted', body: 'Bacoor sent today’s sheet.', url: '/operations/finance?tab=sheets', read_at: new Date(now - 3_600_000).toISOString(), created_at: new Date(now - 7_200_000).toISOString() },
]

test.describe('In-app bell @browsers @journey', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss') })

  test('shows the unread count, and opening an alert marks it read and opens its page', async ({ page, backend }) => {
    const reads = []
    await page.route('**/rest/v1/user_notifications*', (route) => {
      const req = route.request()
      if (req.method() === 'GET') return route.fulfill({ json: ALERTS.map((a) => (reads.includes(a.id) ? { ...a, read_at: new Date().toISOString() } : a)) })
      if (req.method() === 'PATCH') {
        reads.push(new URL(req.url()).searchParams.get('id')?.replace('eq.', ''))
        return route.fulfill({ status: 204, body: '' })
      }
      return route.fallback()
    })
    await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: 'Notifications, 1 unread' }).first()
    await expect(bell).toBeVisible({ timeout: 30_000 })
    await bell.click()
    await page.getByRole('link', { name: /A Branch Admin asked to void a sale/ }).first().click()
    await expect.poll(() => reads).toEqual(['n-void'])
    await expect(page).toHaveURL(/\/operations\/finance\?tab=approvals/)
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Push opt-in @browsers @journey', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss'), serviceWorkers: 'allow' })

  test('"Enable alerts" subscribes and saves the subscription, or says why this browser cannot', async ({ page, backend, browserName }) => {
    // The browser's permission prompt and the push service are outside the app; stand in for both.
    await page.addInitScript(() => {
      window.__stubErrors = []
      // The server's answer is given in the page: WebKit sends this request through the app's service worker, where
      // page.route cannot see it. The server side (auth, storage) is unit-tested in tests/pushAuth.test.js.
      window.__savedSubs = []
      const realFetch = window.fetch.bind(window)
      window.fetch = async (input, init = {}) => {
        const url = typeof input === 'string' ? input : input?.url || ''
        if (url.includes('/api/push-subscribe') && String(init.method || 'GET').toUpperCase() === 'POST') {
          window.__savedSubs.push({ body: JSON.parse(init.body || '{}'), auth: Boolean(new Headers(init.headers).get('Authorization')) })
          return new Response(JSON.stringify({ ok: true, subscriptions: window.__savedSubs.length }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        return realFetch(input, init)
      }
      window.__toasts = []
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('[data-sonner-toast]')) {
          const text = el.textContent?.trim()
          if (text && !window.__toasts.includes(text)) window.__toasts.push(text)
        }
      }).observe(document, { childList: true, subtree: true })
      const tryStub = (name, fn) => { try { fn() } catch (error) { window.__stubErrors.push(`${name}: ${error.message}`) } }
      if (!('PushManager' in window) || !('Notification' in window)) return
      tryStub('requestPermission', () => { Notification.requestPermission = async () => { window.__perm = 'granted'; return 'granted' } })
      tryStub('permission', () => Object.defineProperty(Notification, 'permission', { get: () => window.__perm || 'default', configurable: true }))
      const fake = {
        endpoint: 'https://push.example.invalid/sub/fixture',
        toJSON: () => ({ endpoint: 'https://push.example.invalid/sub/fixture', keys: { p256dh: 'fixture-p256dh', auth: 'fixture-auth' } }),
        unsubscribe: async () => true,
        options: {},
      }
      tryStub('subscribe', () => { window.PushManager.prototype.subscribe = async function (opts) { window.__subscribeKey = Boolean(opts?.applicationServerKey); window.__subscribed = true; return fake } })
      tryStub('getSubscription', () => { window.PushManager.prototype.getSubscription = async function () { return window.__subscribed ? fake : null } })
    })
    const saved = () => page.evaluate(() => window.__savedSubs || [])

    await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
    const env = await page.evaluate(() => ({
      apis: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
      // Same rule as src/lib/installApp.js: iPhone/iPad Safari has push only inside the Home Screen app.
      iosBrowser: /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches,
    }))
    if (env.iosBrowser || !env.apis) {
      // No push here: the app must offer the way to get it (install) instead of a dead "Enable alerts".
      test.info().annotations.push({ type: 'browser', description: `${browserName}: push unavailable in this browser, checked the install guidance` })
      await expect(page.getByRole('button', { name: /Install app/ }).first()).toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole('button', { name: 'Enable alerts', exact: true })).toHaveCount(0)
      return
    }
    const chip = page.getByRole('button', { name: /Enable alerts|Push alerts/ }).first()
    await expect(chip).toBeVisible({ timeout: 30_000 })
    await chip.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Enable alerts' }).click()
    await expect.poll(async () => (await saved()).length, { timeout: 50_000, message: 'subscription not saved' }).toBe(1).catch(async (error) => {
      const why = await page.evaluate(() => ({ stub: window.__stubErrors, toasts: window.__toasts }))
      throw new Error(`${error.message}\n${JSON.stringify(why)}`)
    })
    const [first] = await saved()
    expect(first.body).toMatchObject({ endpoint: 'https://push.example.invalid/sub/fixture', keys: { p256dh: 'fixture-p256dh', auth: 'fixture-auth' } })
    expect(first.auth, 'the save carries the signed-in token').toBe(true)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => window.__subscribeKey)).toBe(true)
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('POS voice line @browsers @journey', () => {
  test.use({ profile: staff(ROLES.ADMIN, 'admin', { branch_slug: 'bacoor' }) })

  test('says the turn-on line, then the car and spelled plate in a Philippine voice when the AI voice is off', async ({ page, backend }) => {
    await page.addInitScript(() => {
      window.__spoken = []
      const voices = [
        { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true, default: true, voiceURI: 'david' },
        { name: 'Microsoft Rosa Online (Natural) - English (Philippines)', lang: 'en-PH', localService: false, default: false, voiceURI: 'rosa' },
      ]
      class FakeUtterance { constructor(text) { this.text = text; this.lang = ''; this.voice = null; this.rate = 1 } }
      const synth = {
        getVoices: () => voices,
        cancel: () => {},
        speak: (u) => { window.__spoken.push({ text: u.text, voice: u.voice?.name || null, lang: u.lang }); setTimeout(() => u.onend?.(), 10) },
        addEventListener: () => {},
        removeEventListener: () => {},
      }
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
      window.SpeechSynthesisUtterance = FakeUtterance
    })
    const asked = []
    await page.route('**/api/pos-announce*', (route) => {
      asked.push(route.request().postDataJSON())
      return route.fulfill({ status: 501, json: { error: 'AI voice not configured' } })
    })
    const ticket = {
      id: 'ho-voice-1', booking_id: 'bk-voice-1', branch: 'bacoor', status: 'pending', amount_minor: 50_000, created_at: new Date(now - 120_000).toISOString(),
      bookings: { id: 'bk-voice-1', customer_id: null, customer_name: 'Walk-in', vehicle_plate: 'NAB1234', vehicle_make: 'Toyota', vehicle_model: 'Vios', service_id: null, final_price_minor: 50_000, price_minor: 50_000, vehicle_type: 'sedan', status: 'for_payment', queue_number: 7, visit_group_id: null, promo_voucher_id: null, promo_discount_minor: 0, services: null },
    }
    await page.route('**/rest/v1/pos_handoffs*', (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const wantsBookings = decodeURIComponent(route.request().url()).includes('bookings!inner')
      return route.fulfill({ json: wantsBookings ? [ticket] : [] })
    })

    await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
    // The page and the ticket list load slowly when many tests run at once (it failed twice that way on 29 Dec), so wait longer than the 6 s default.
    await page.getByRole('button', { name: 'Voice off' }).click({ timeout: 30_000 })
    await expect.poll(() => page.evaluate(() => window.__spoken.map((s) => s.text)), { timeout: 10_000 }).toEqual(['Payment announcements are on.'])

    await page.getByRole('button', { name: 'Announce NAB1234 again' }).click({ timeout: 30_000 })
    await expect.poll(() => page.evaluate(() => window.__spoken.length), { timeout: 15_000 }).toBe(2)
    const [, line] = await page.evaluate(() => window.__spoken)
    expect(line.text).toBe('Toyota Vios, plate N A B, 1 2 3 4, is ready for payment.')
    expect(line.voice).toMatch(/Rosa/)
    expect(line.lang).toBe('en-PH')
    expect(asked).toEqual([{ handoff_id: 'ho-voice-1' }])
    expect(backend.writeCalls).toEqual([])
  })
})
