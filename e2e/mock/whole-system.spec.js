import path from 'node:path'
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES, allowRoute } from '../../src/auth/permissions.js'
import { galleryDir } from '../lib/inspect.js'
import { QueuePage } from '../pages/QueuePage.js'

test.setTimeout(180_000)

const PUBLIC_ROUTES = [
  '/', '/app', '/home', '/services', '/services/ceramic-coating', '/shop', '/tint-finder',
  '/packages', '/book', '/booking', '/queue', '/branches', '/branches/bacoor', '/branches/bacoor/carwash',
  '/partnerships', '/refer', '/r/TESTCODE', '/contact', '/complaints', '/events',
  '/events/test-event', '/blog', '/blog/test-post', '/f/test-form', '/terms', '/privacy', '/cookies',
  '/403', '/404', '/signin', '/signup', '/account/set-password', '/account/login',
  '/login', '/operations/login', '/admin', '/admin/dashboard', '/admin/customers',
  '/admin/bookings', '/admin/queue', '/admin/reports', '/queue/bacoor', '/queue/bacoor/tv',
]

const CUSTOMER_ROUTES = [
  '/account', '/account/blog', '/account/events', '/account/queue', '/account/book',
  '/account/pickup/test-pickup', '/account/loyalty', '/account/referral',
  '/account/pickup', '/account/vouchers', '/account/more', '/account/cars', '/account/visit', '/account/visit/test-visit',
  '/account/no-such-page',
]

const OPERATIONS_ROUTES = [
  ['/operations/dashboard', 'dashboard'], ['/operations/queue', 'queue'],
  ['/operations/queue/new', 'queue-new'], ['/operations/queue/fixture-ticket', 'queue-ticket'],
  ['/operations/crew', 'attendance'],
  ['/operations/employees', 'employees'], ['/operations/people', 'people'],
  ['/operations/branches', 'branches'], ['/operations/cars', 'cars'],
  ['/operations/vehicle-transfer', 'vehicle-transfer'], ['/operations/system', 'system'],
  ['/operations/audit', 'audit'], ['/operations/data-center', 'data-center'],
  ['/operations/inquiries', 'inquiries'], ['/operations/attendance', 'attendance'],
  ['/operations/my-advances', 'my-advances'], ['/operations/kpi', 'kpi'],
  ['/operations/my-tasks', 'my-tasks'], ['/operations/pos', 'pos'],
  ['/operations/merch-shop', 'merch-shop'], ['/operations/inventory', 'inventory'],
  ['/operations/approvals', 'approvals'], ['/operations/finance', 'finance'],
  ['/operations/monthly-payroll', 'monthly-payroll'], ['/operations/payslips', 'payslips'],
  ['/operations/crm', 'crm'], ['/operations/bookings', 'bookings'],
  ['/operations/planning', 'planning'], ['/operations/forms/results', 'planning'],
  ['/operations/forms/results/fixture-form', 'planning'], ['/operations/services', 'inventory'],
  ['/operations/products', 'inventory'], ['/operations/sms', 'crm'],
  ['/operations/settings', 'settings'], ['/operations/settings/tint-finder', 'settings'],
  ['/operations/settings/chatbot', 'settings'], ['/operations/settings/pos', 'settings'],
  ['/operations/settings/daily-sheet', 'settings'], ['/operations/settings/payroll', 'settings'], ['/operations/content', 'content'],
  ['/operations/payroll', 'monthly-payroll'],
  ['/operations/notifications', 'notifications'], ['/operations/history', 'history'],
  ['/operations/broadcast', 'notifications'], ['/operations/reports', 'reports'],
  ['/operations/rewards', 'rewards'], ['/operations/memberships', 'memberships'],
  ['/operations/vouchers', 'vouchers'], ['/operations/reviews', 'reviews'],
]

const PERSONAS = [
  [ROLES.SUPER_ADMIN, 'boss'],
  [ROLES.ASSISTANT_SUPER_ADMIN, 'asa'],
  [ROLES.ASSISTANT_SUPER_ADMIN, 'robert'],
  [ROLES.ADMIN, 'admin'],
  [ROLES.ADMIN, 'admin2'],
  [ROLES.OPERATIONS_LEAD, 'opslead'],
  [ROLES.TEAM_LEAD, 'tl'],
  [ROLES.TEAM_LEAD, 'tl2'],
  [ROLES.SALES, 'sales'],
  [ROLES.STAFF, 'crew1'],
  [ROLES.STAFF, 'crew2'],
  [ROLES.STAFF, 'crew3'],
  [ROLES.MARKETING, 'marketing'],
  [ROLES.DETAILER, 'detailer'],
  [ROLES.VIDEO_EDITOR, 'video'],
  [ROLES.INVESTOR, 'investor'],
  [ROLES.INVESTOR, 'investor2'],
]

function staffProfile(role, id) {
  return {
    id: `system-${id}`,
    email: `${id}@fixture.example.invalid`,
    role,
    full_name: `Fixture ${id}`,
    branch_slug: ['admin2', 'tl2', 'investor2'].includes(id)
      ? 'batangas'
      : role === ROLES.ADMIN || role === ROLES.TEAM_LEAD || role === ROLES.INVESTOR
        ? 'bacoor'
        : null,
    permission_grants: {},
  }
}

async function assertPageHealthy(page, errors) {
  await expect(page.locator('body')).not.toBeEmpty()
  await expect(page.locator('body')).toBeVisible()
  expect(errors, `Uncaught browser errors at ${page.url()}`).toEqual([])
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `Horizontal overflow at ${page.url()}`).toBeLessThanOrEqual(1)
}

async function gotoOperationsRoute(page, path) {
  try {
    await page.goto(path, { waitUntil: 'domcontentloaded' })
  } catch (error) {
    // Chromium may abort a document navigation when concurrent workers contend
    // for lazy route chunks. Retry only that superseded-navigation condition;
    // all route assertions still run against the retried page.
    if (!String(error).includes('net::ERR_ABORTED')) throw error
    await page.goto(path, { waitUntil: 'domcontentloaded' })
  }
}

test.describe('public routes', () => {
  test.use({ profile: 'anonymous' })

  test('Shop TV clock date omits the year', async ({ page, backend }) => {
    // The board is TV-only (landscape, 900 px or wider); a phone is sent to the customer queue instead.
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto('/queue/bacoor/tv', { waitUntil: 'domcontentloaded' })
    const clock = page.locator('.tv-clock')
    await expect(clock).toBeVisible()
    await expect(clock).toContainText(/^[A-Za-z]+, [A-Za-z]+ \d{1,2} \|/)
    await expect(clock).not.toContainText(/\b20\d{2}\b/)
    expect(backend.writeCalls).toEqual([])
  })

  test('a phone that opens the Shop TV link lands on the customer queue, not the TV board', async ({ page, backend }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/queue/bacoor/tv', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/queue\/bacoor$/)
    await expect(page.locator('.tv-clock')).toHaveCount(0)
    expect(backend.writeCalls).toEqual([])
  })

  test('every public route renders at the configured viewport without browser errors', async ({ page, backend }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    for (const path of PUBLIC_ROUTES) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
      expect(response?.status(), `${path} document response`).toBe(200)
      await assertPageHealthy(page, errors)
    }
    expect(backend.writeCalls).toEqual([])
  })

  test('customer-only destinations require a customer session', async ({ page, backend }) => {
    for (const path of CUSTOMER_ROUTES) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page).toHaveURL(/\/signin(?:\?|$)/)
    }
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('customer account pages', () => {
  test.use({ profile: { id: 'system-customer', email: 'customer.fixture@example.invalid', role: 'customer' } })

  test('all customer destinations render for a signed-in customer', async ({ page, backend }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    for (const path of CUSTOMER_ROUTES) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await assertPageHealthy(page, errors)
    }
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('customer rewards and voucher journeys', () => {
  test.use({
    profile: { id: 'system-customer-rewards', email: 'rewards.fixture@example.invalid', role: 'customer' },
    scenario: 'customer-rewards',
  })

  test('claims stocked points merchandise, claims the birthday wash, and verifies a booking voucher', async ({ page, backend }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto('/account/loyalty', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Rewards' })).toBeVisible()
    const item = page.locator('.capp-prod').filter({ hasText: 'Microfiber Cloth' })
    await expect(item).toBeVisible()
    await item.getByRole('button', { name: 'Claim' }).click()
    await page.getByRole('button', { name: 'Use 100 points' }).click()
    await expect(page).toHaveURL(/\/account\/pickup\/pickup-rewards-fixture/)
    await expect(page.getByText('HK-1A2B3C4D')).toBeVisible()

    await page.goto('/account/vouchers', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Vouchers', exact: true })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Claim free car wash' }).click()
    await expect(page.getByText('BDAY-REWARDS')).toBeVisible({ timeout: 20_000 }) // claim round trip; timed out once at 8 s under the full 8-browser suite (27 Dec)

    await page.getByRole('textbox', { name: 'Voucher code' }).fill('save10')
    await page.getByRole('button', { name: 'Check code' }).click()
    await expect(page.getByText('Active Voucher')).toBeVisible()
    const useVoucher = page.getByRole('link', { name: 'Use on next booking' })
    await expect(useVoucher).toHaveAttribute('href', '/account/book?voucher=SAVE10')
    await useVoucher.click()
    await expect(page).toHaveURL(/\/account\/book\?voucher=SAVE10/)
    await expect(page.getByRole('heading', { name: 'Book' })).toBeVisible()

    expect(backend.fixtureWrites.map(({ action }) => action)).toEqual([
      'redeem-accessory',
      'claim-birthday',
      'check-voucher',
    ])
    const redemption = backend.fixtureWrites[0].payload
    expect(redemption).toMatchObject({ product_id: 'product-points-cloth', branch_slug: 'bacoor' })
    expect(backend.writeCalls).toEqual([])
    expect(errors).toEqual([])
  })
})

test.describe('customer detailing booking journey', () => {
  test.use({
    profile: { id: 'system-customer-booking', email: 'rewards.fixture@example.invalid', role: 'customer' },
    scenario: 'customer-booking',
  })

  test('books a saved car through service, package, schedule, branch, and voucher review', async ({ page, backend }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto('/account/book?service=ceramic-coating&voucher=SAVE10', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Book', exact: true })).toBeVisible()

    await expect(page.getByRole('heading', { name: 'Which car?' })).toBeVisible()
    await expect(page.getByText('ABC 1234', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /Continue/ }).click()

    await expect(page.getByRole('heading', { name: 'Is the car already ceramic coated?' })).toBeVisible()
    await page.getByRole('radio', { name: /No, not yet/ }).click()
    await page.getByRole('button', { name: /Continue/ }).click()

    await expect(page.getByRole('heading', { name: 'Pick your coating' })).toBeVisible()
    await page.getByRole('button', { name: /Continue/ }).click()
    await expect(page.getByRole('heading', { name: 'Ceramic Coating' })).toBeVisible()
    await page.getByRole('radio', { name: /Premium/ }).click()
    await page.getByRole('button', { name: /Continue/ }).click()

    await expect(page.getByRole('heading', { name: 'Book your schedule' })).toBeVisible()
    await page.getByRole('button', { name: /Continue/ }).click()
    await expect(page.getByRole('heading', { name: 'Branch and last details' })).toBeVisible()
    await page.getByRole('radio', { name: /Bacoor/ }).click()
    await page.getByLabel('Where did you hear about us?').selectOption('social_media')
    await page.getByRole('button', { name: /Continue/ }).click()

    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible()
    await expect(page.getByText('SAVE10', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Request booking' }).click()
    await expect(page.getByRole('heading', { name: 'Thank you for submitting!' })).toBeVisible()

    const booking = backend.fixtureWrites.find(({ action }) => action === 'public-book')?.payload
    expect(booking).toMatchObject({
      service_id: 'package-ceramic-premium',
      package_id: 'package-ceramic-premium',
      vehicle_plate: 'ABC 1234',
      vehicle_make: 'Honda',
      vehicle_model: 'City',
      branch: 'bacoor',
      referral_source: 'social_media',
      voucher_code: 'SAVE10',
    })
    expect(booking.scheduled_start).toMatch(/^\d{4}-\d{2}-\d{2}T10:00:00\+08:00$/)
    expect(backend.fixtureWrites.map(({ action }) => action)).toEqual(['check-voucher', 'public-book'])
    expect(backend.writeCalls).toEqual([])
    expect(errors).toEqual([])
  })
})

test.describe('detailing board duplicate protection', () => {
  test.use({
    profile: staffProfile(ROLES.SALES, 'journey-sales-detailing'),
    scenario: 'detailing-board',
  })

  test('renders one detailing tile when the booking source repeats the same booking row', async ({ page, backend }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/operations/bookings', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Detailing Board' })).toBeVisible()
    const columns = page.getByRole('region', { name: 'Booking columns' })
    await expect(columns.getByText('DUP 1001', { exact: true })).toHaveCount(1)
    await expect(columns.getByRole('region', { name: /assign to branch column/i }).getByText('DUP 1001', { exact: true })).toHaveCount(1)
    expect(backend.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/rest/v1/bookings')).length).toBeGreaterThan(0)
    expect(backend.writeCalls).toEqual([])
    expect(errors).toEqual([])
  })
})

test.describe('staff route access matrix', () => {
  for (const [role, id] of PERSONAS) {
    test.describe(`${role} (${id})`, () => {
      test.use({ profile: staffProfile(role, id) })

      test('every operations route matches its role permission', async ({ page, backend }) => {
        const errors = []
        page.on('pageerror', (error) => errors.push(error.message))
        for (const [path, routeKey] of OPERATIONS_ROUTES) {
          const allowed = allowRoute(staffProfile(role, id), routeKey)
          await gotoOperationsRoute(page, path)
          if (allowed) {
            await expect(page).not.toHaveURL(/\/operations\/access-denied/)
            await expect(page.locator('body')).not.toBeEmpty()
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
            expect(overflow, `${role} horizontal overflow at ${path}`).toBeLessThanOrEqual(1)
          } else {
            await expect(page.getByRole('heading', { name: 'Lane closed' }), `${role} should be refused at ${path}`).toBeVisible()
          }
          expect(errors, `${role} at ${path}`).toEqual([])
        }
        for (const path of ['/operations', '/operations/my-pay', '/operations/roadmap']) {
          await page.goto(path, { waitUntil: 'domcontentloaded' })
          await expect(page).not.toHaveURL(/\/operations\/access-denied/)
          await expect(page.locator('body')).not.toBeEmpty()
        }
        expect(backend.writeCalls).toEqual([])
      })
    })
  }
})

test.describe('critical user journeys', () => {
  test.describe('Team Lead queue intake', () => {
    test.use({
      profile: staffProfile(ROLES.TEAM_LEAD, 'journey-tl'),
      scenario: 'queue-intake',
    })

    test('guides the TL back to missing vehicle details before review and creates no ticket', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/queue/new', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Add vehicle to queue' })).toBeVisible()
      await page.getByRole('button', { name: 'Review' }).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(page.getByPlaceholder('ABC 1234 · CS 123456 · TMP 1234')).toBeVisible()
      expect(errors).toEqual([])
      expect(backend.writeCalls).toEqual([])
    })

    test('creates one queue ticket after vehicle, service, and review steps', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/queue/new', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Add vehicle to queue' })).toBeVisible()

      await page.getByPlaceholder('ABC 1234 · CS 123456 · TMP 1234').fill('ABC 1234')
      await expect(page.getByText(/No record found/i)).toBeVisible({ timeout: 10_000 })
      const brand = page.getByRole('combobox', { name: 'Vehicle brand' })
      await brand.fill('Honda')
      await page.getByRole('option', { name: 'Honda' }).click()
      const model = page.getByRole('combobox', { name: 'Vehicle model' })
      await model.fill('City')
      await page.getByRole('option', { name: 'City' }).click()
      await page.getByRole('button', { name: 'Next' }).click()

      await page.getByRole('option', { name: /Basic Wash/ }).click()
      await expect(page.getByText('1 picked')).toBeVisible()
      await page.getByRole('button', { name: 'Next' }).click()
      await expect(page.getByText('ABC 1234')).toBeVisible()
      await expect(page.getByText('Basic Wash')).toBeVisible()
      await page.getByRole('button', { name: 'Create Queue Ticket' }).click()

      await expect(page).toHaveURL(/\/operations\/queue(?:\?|$)/, { timeout: 20_000 })
      // The new car's ticket opens straight away (D-044), ready for "Assign crew and start".
      await expect(page.getByRole('dialog', { name: 'Edit queue ticket' })).toBeVisible()
      expect(backend.fixtureWrites.map(({ table }) => table)).toEqual(['vehicles', 'bookings'])
      const vehicle = backend.fixtureWrites.find(({ table }) => table === 'vehicles').payload
      expect(vehicle).toMatchObject({
        normalized_plate_number: 'ABC1234',
        vehicle_make: 'Honda',
        vehicle_model: 'City',
        last_branch: 'bacoor',
      })
      const booking = backend.fixtureWrites.find(({ table }) => table === 'bookings').payload
      expect(booking).toMatchObject({
        vehicle_plate: 'ABC 1234',
        vehicle_make: 'Honda',
        vehicle_model: 'City',
        service_id: 'service-queue-wash',
        branch: 'bacoor',
        status: 'waiting',
      })
      expect(booking.final_price_minor).toBe(25000)
      expect(errors).toEqual([])
    })

    // The car a customer added in My garage (or the TL saved before) is found by plate, and the ticket
    // is saved on that customer, so they are told and it shows in their app.
    test('finds a car the customer added in their garage and saves the ticket on that customer', async ({ page, backend }) => {
      const GARAGE_CAR = {
        id: 'vehicle-garage-1', customer_id: 'customer-garage-1', plate_number: 'GAR 4321', normalized_plate_number: 'GAR4321',
        vehicle_make: 'Toyota', vehicle_model: 'Vios', vehicle_type: 'sedan', vehicle_year: null, color: 'White',
        customers: { full_name: 'Garage Customer', phone: '09170000099' },
      }
      const vehicleWrites = []
      await page.route('**/rest/v1/vehicles**', async (route) => {
        const req = route.request()
        if (req.method() === 'GET' && /normalized_plate_number=ilike\.GAR/.test(req.url())) return route.fulfill({ json: [GARAGE_CAR] })
        if (req.method() === 'PATCH') {
          vehicleWrites.push({ url: req.url(), body: req.postDataJSON() })
          return route.fulfill({ status: 204, body: '' })
        }
        return route.fallback()
      })
      await page.goto('/operations/queue/new', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Add vehicle to queue' })).toBeVisible()
      await page.getByPlaceholder('ABC 1234 · CS 123456 · TMP 1234').fill('GAR 4321')
      await expect(page.getByText('Existing customer found')).toBeVisible({ timeout: 10_000 })
      await page.getByRole('button', { name: 'Next' }).click()
      await page.getByRole('option', { name: /Basic Wash/ }).click()
      await page.getByRole('button', { name: 'Next' }).click()
      await page.getByRole('button', { name: 'Create Queue Ticket' }).click()
      await expect(page).toHaveURL(/\/operations\/queue(?:\?|$)/, { timeout: 20_000 })

      expect(backend.fixtureWrites.map(({ table }) => table), 'no second car is made for a known plate').toEqual(['bookings'])
      expect(vehicleWrites).toHaveLength(1)
      expect(vehicleWrites[0].url).toContain('id=eq.vehicle-garage-1')
      expect(vehicleWrites[0].body.customer_id, 'the car stays on its customer').toBe('customer-garage-1')
      const booking = backend.fixtureWrites.find(({ table }) => table === 'bookings').payload
      expect(booking).toMatchObject({
        customer_id: 'customer-garage-1',
        vehicle_id: 'vehicle-garage-1',
        vehicle_plate: 'GAR 4321',
        branch: 'bacoor',
        status: 'waiting',
      })
    })

    // D-042 (found live 24 Dec): the screen waited for the customer SMS/push request, which never answered.
    test('does not keep the Team Lead waiting when the customer-message service never answers', async ({ page, backend }) => {
      let notifyCalled = false
      await page.route('**/api/notify-booking', () => { notifyCalled = true }) // never fulfilled
      await page.goto('/operations/queue/new', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Add vehicle to queue' })).toBeVisible()
      await page.getByPlaceholder('ABC 1234 · CS 123456 · TMP 1234').fill('ABC 1234')
      await expect(page.getByText(/No record found/i)).toBeVisible({ timeout: 10_000 })
      await page.getByRole('combobox', { name: 'Vehicle brand' }).fill('Honda')
      await page.getByRole('option', { name: 'Honda' }).click()
      await page.getByRole('combobox', { name: 'Vehicle model' }).fill('City')
      await page.getByRole('option', { name: 'City' }).click()
      await page.getByRole('button', { name: 'Next' }).click()
      await page.getByRole('option', { name: /Basic Wash/ }).click()
      await page.getByRole('button', { name: 'Next' }).click()
      await page.getByRole('button', { name: 'Create Queue Ticket' }).click()

      await expect(page).toHaveURL(/\/operations\/queue(?:\?|$)/, { timeout: 8_000 })
      expect(notifyCalled, 'the customer is still told (in the background)').toBe(true)
      expect(backend.fixtureWrites.filter(({ table }) => table === 'bookings')).toHaveLength(1)
    })
  })

  test.describe('Team Lead queue lifecycle', () => {
    test.use({
      profile: staffProfile(ROLES.TEAM_LEAD, 'journey-tl-lifecycle'),
      scenario: 'queue-lifecycle',
    })

    // D-044 (found live 24 Dec): after "Create Queue Ticket" the app goes to ?open=<id>, but the ticket never opened.
    test('opens the ticket from its link (?open=), as intake does after creating it', async ({ page, backend }) => { // eslint-disable-line no-unused-vars
      await page.goto('/operations/queue?open=booking-queue-lifecycle', { waitUntil: 'domcontentloaded' })
      const dialog = page.getByRole('dialog', { name: 'Edit queue ticket' })
      await expect(dialog).toBeVisible({ timeout: 15_000 })
      await expect(dialog.getByRole('heading', { name: /TST 2002/ })).toBeVisible()
      await expect(page).not.toHaveURL(/open=/)
    })

    test('requires crew, starts work, moves through final check, and sends the ticket to payment', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/queue', { waitUntil: 'domcontentloaded' })
      const installPrompt = page.getByRole('button', { name: /Not now|Got it/ })
      await installPrompt.waitFor({ state: 'visible', timeout: 5_000 }).then(() => installPrompt.click()).catch(() => {})
      const queueCard = page.getByRole('button', { name: /Open ticket TST 2002/ })
      await expect(queueCard).toHaveCount(1)
      await queueCard.click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: /TST 2002/ })).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Assign crew and start service' })).toBeDisabled()
      await expect(dialog.getByText(/Choose at least one available team member/i)).toBeVisible()

      await dialog.getByLabel(/Jun Dela Cruz/).check()
      await dialog.getByRole('button', { name: 'Assign crew and start service' }).click()
      await expect(dialog.getByText('Assigned: Jun Dela Cruz')).toBeVisible()
      await dialog.getByRole('button', { name: 'Move to final check' }).click()
      await expect(dialog.getByRole('button', { name: 'Send to payment' })).toBeVisible()
      await dialog.getByRole('button', { name: 'Send to payment' }).click()
      await expect(dialog.getByText('Waiting for payment')).toBeVisible()

      expect(backend.fixtureWrites.map(({ action }) => action)).toEqual([
        'sync_queue_assignments',
        'booking_status_in_progress',
        'booking_status_final_checking',
        'send_queue_ticket_to_payment',
      ])
      expect(backend.fixtureWrites.filter(({ action }) => action.startsWith('booking_status_')).map(({ payload }) => payload.status)).toEqual([
        'in_progress',
        'final_checking',
      ])
      expect(errors).toEqual([])
    })

    // D-063 (found live 24 Dec): a ticket left open on an earlier day kept its crew "busy" on every later day.
    for (const [when, queueDate, free] of [
      ['an earlier day', '2026-12-18', true],
      ['today', new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }), false],
    ]) {
      test(`crew on an open ticket from ${when} ${free ? 'can' : 'cannot'} be given this car`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars
        await page.route('**/rest/v1/busy_staff_view*', (route) => route.fulfill({ json: [{
          staff_id: 'staff-crew-1', full_name: 'Jun Dela Cruz', branch_slug: 'bacoor', booking_id: 'booking-other-car',
          queue_number: 1001, booking_status: 'in_progress', assigned_at: new Date().toISOString(),
        }] }))
        await page.route('**/rest/v1/bookings?*', (route) => {
          const url = new URL(route.request().url())
          if (url.searchParams.get('select') === 'id,queue_date') return route.fulfill({ json: [{ id: 'booking-other-car', queue_date: queueDate }] })
          return route.fallback()
        })
        await page.goto('/operations/queue', { waitUntil: 'domcontentloaded' })
        const installPrompt = page.getByRole('button', { name: /Not now|Got it/ })
        await installPrompt.waitFor({ state: 'visible', timeout: 5_000 }).then(() => installPrompt.click()).catch(() => {})
        await page.getByRole('button', { name: /Open ticket TST 2002/ }).click()
        const dialog = page.getByRole('dialog', { name: 'Edit queue ticket' })
        const crew = dialog.getByLabel(/Jun Dela Cruz/)
        await expect(crew).toBeVisible()
        if (free) {
          await expect(crew).toBeEnabled()
          await expect(dialog.getByText('Already working on another car')).toHaveCount(0)
        } else {
          await expect(crew).toBeDisabled()
          await expect(dialog.getByText('Already working on another car')).toBeVisible()
        }
      })
    }

    // J12: a cancel is an admin action, so it lands in the audit log with the reason and branch (found missing 24 Dec).
    test('cancelling a ticket asks for a reason and writes it to the audit log', async ({ page, backend }) => {
      await page.goto('/operations/queue', { waitUntil: 'domcontentloaded' })
      const installPrompt = page.getByRole('button', { name: /Not now|Got it/ })
      await installPrompt.waitFor({ state: 'visible', timeout: 5_000 }).then(() => installPrompt.click()).catch(() => {})
      await page.getByRole('button', { name: /Open ticket TST 2002/ }).click()
      const dialog = page.getByRole('dialog', { name: 'Edit queue ticket' })
      await new QueuePage(page).cancelTicket(dialog, 'Customer left before service')
      const cancel = backend.fixtureWrites.find((w) => w.action === 'booking_status_cancelled')
      expect(cancel?.payload.cancellation_reason).toContain('Customer left before service')
      const audit = backend.fixtureWrites.filter((w) => w.action === 'audit').map((w) => w.payload)
      expect(audit).toHaveLength(1)
      expect(audit[0]).toMatchObject({ input_action: 'cancel', input_entity_type: 'booking', input_entity_id: 'booking-queue-lifecycle' })
      expect(audit[0].input_meta).toMatchObject({ branch: 'bacoor', from: 'waiting' })
      expect(audit[0].input_meta.reason).toContain('Customer left before service')
      expect(backend.writeCalls).toEqual([])
    })

    // SCENARIOS.md B09: a failed final check goes back to the crew with a reason, and the customer is not messaged.
    test('a failed final check goes to redo with a reason, then back to final check', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      const told = []
      page.on('request', (req) => {
        if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/notify-booking') told.push(req.postDataJSON()?.status)
      })
      await page.goto('/operations/queue', { waitUntil: 'domcontentloaded' })
      const installPrompt = page.getByRole('button', { name: /Not now|Got it/ })
      await installPrompt.waitFor({ state: 'visible', timeout: 5_000 }).then(() => installPrompt.click()).catch(() => {})
      await page.getByRole('button', { name: /Open ticket TST 2002/ }).click()
      const dialog = page.getByRole('dialog', { name: 'Edit queue ticket' })
      await dialog.getByLabel(/Jun Dela Cruz/).check()
      await dialog.getByRole('button', { name: 'Assign crew and start service' }).click()
      await dialog.getByRole('button', { name: 'Move to final check' }).click()
      await expect(dialog.getByRole('button', { name: 'Send to payment' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()

      await page.getByRole('button', { name: 'Mark Redo' }).click()
      const reasonDialog = page.getByRole('dialog', { name: 'Mark Redo' })
      await reasonDialog.getByLabel('Redo reason').fill('Streaks left on the hood')
      await reasonDialog.getByRole('button', { name: 'Mark Redo' }).click()
      await expect(reasonDialog).toBeHidden()
      const restart = page.getByRole('button', { name: 'Start final check' })
      await expect(restart).toBeVisible()
      await restart.click()
      await expect(page.getByRole('button', { name: 'Send to pay' })).toBeVisible()

      const actions = backend.fixtureWrites.map(({ action }) => action).filter((a) => a?.startsWith('booking_status_'))
      expect(actions).toEqual(['booking_status_in_progress', 'booking_status_final_checking', 'booking_status_redo', 'booking_status_final_checking'])
      expect(backend.fixtureWrites.find(({ action }) => action === 'booking_status_redo').payload.redo_reason).toBe('Streaks left on the hood')
      // The customer hears about washing and final check, never about the redo itself.
      await expect.poll(() => told.filter((x) => x === 'final_checking').length).toBe(2)
      expect(told).toContain('in_progress')
      expect(told).not.toContain('redo')
      expect(errors).toEqual([])
    })
  })

  // F05: office staff are paid by payslip. Owner sends it, the employee marks it received and signs.
  test.describe('Monthly payroll', () => {
    test.describe('Owner', () => {
      test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'boss'), scenario: 'office-payroll' })

      test('sends a payslip to office staff; day crew are not on the list', async ({ page, backend }) => {
        await page.goto('/operations/monthly-payroll', { waitUntil: 'domcontentloaded' })
        const salary = page.getByRole('textbox', { name: 'Salary for Ana Office' })
        await expect(salary).toBeVisible({ timeout: 20_000 })
        await expect(page.getByRole('textbox', { name: 'Salary for Ben Crew' })).toHaveCount(0)
        await salary.fill('10000')
        await page.getByRole('textbox', { name: 'Incentive for Ana Office' }).fill('500')
        await expect(page.getByRole('combobox', { name: 'Paid with, Ana Office' })).toHaveValue('cash')
        await expect(page.getByRole('textbox', { name: 'Note for Ana Office' })).toBeVisible()
        const row = page.getByRole('row').filter({ has: salary })
        await expect(row).toContainText('₱10,500.00')
        await row.getByRole('button', { name: 'Send payslip' }).click()
        await expect(row.getByRole('button', { name: 'Save changes' })).toBeVisible({ timeout: 15_000 })
        const sent = backend.fixtureWrites.filter((w) => w.action === 'send_payslip')
        expect(sent).toHaveLength(1)
        expect(sent[0].payload).toMatchObject({ p_staff: 'staff-office-ana', p_branch: 'bacoor', p_salary: 1000000, p_incentive: 50000, p_paid_from: 'cash' })
        expect(sent[0].payload.p_start <= sent[0].payload.p_end).toBe(true)
        expect(backend.writeCalls).toEqual([])
      })
    })

    test.describe('office employee', () => {
      test.use({ profile: staffProfile(ROLES.ADMIN, 'office-payslip'), scenario: 'office-payslip' })

      test('sees the payslip, marks it received, then signs it', async ({ page, backend }) => {
        await page.goto('/operations/payslips', { waitUntil: 'domcontentloaded' })
        await expect(page.getByText('₱10,500.00').first()).toBeVisible({ timeout: 20_000 })
        await expect(page.getByText('GCash').first()).toBeVisible()
        // D-071: the preview-only "QA Switch" floats at the bottom on phones; the page must leave room so the last button scrolls clear of it.
        const received = page.getByRole('button', { name: 'I received this' })
        await received.waitFor()
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await page.waitForTimeout(300)
        const sw = await page.getByTestId('vercel-quick-role-switcher').boundingBox()
        const btn = await received.boundingBox()
        const clear = !sw || btn.y + btn.height <= sw.y || btn.y >= sw.y + sw.height || btn.x >= sw.x + sw.width || btn.x + btn.width <= sw.x
        expect(clear, `"I received this" ${JSON.stringify(btn)} is under the QA Switch ${JSON.stringify(sw)}`).toBe(true)
        await page.getByRole('button', { name: 'I received this' }).click()
        await page.getByLabel('Sign with your name').fill('Fixture office-payslip')
        await page.getByRole('button', { name: 'Sign', exact: true }).click()
        await expect(page.getByText('Signed').first()).toBeVisible({ timeout: 15_000 })
        expect(backend.fixtureWrites.map((w) => w.action)).toEqual(['mark_payslip_received', 'sign_payslip'])
        expect(backend.writeCalls).toEqual([])
      })
    })
  })

  // D-068 (found live 24 Dec): on the Owner's Actions step the "Adjust price" box covered Mark as redo / Cancel ticket.
  test.describe('Owner ticket window', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-owner-ticket'), scenario: 'queue-lifecycle' })

    test('the Actions step can be used: Cancel ticket is not covered by the price box', async ({ page, backend }) => { // eslint-disable-line no-unused-vars
      await page.goto('/operations/queue?open=booking-queue-lifecycle', { waitUntil: 'domcontentloaded' })
      const dialog = page.getByRole('dialog', { name: 'Edit queue ticket' })
      await expect(dialog).toBeVisible({ timeout: 15_000 })
      await dialog.getByRole('button', { name: 'Status & next step' }).click()
      const cancel = dialog.getByRole('button', { name: 'Cancel ticket' })
      await expect(cancel).toBeVisible()
      const boxes = await dialog.evaluate((d) => [...d.querySelectorAll('.queue-ticket-actions, .queue-ticket-price')].map((el) => {
        const r = el.getBoundingClientRect(); const cs = getComputedStyle(el)
        return { cls: el.className.split(' ').slice(0, 2).join(' '), top: Math.round(r.top), bottom: Math.round(r.bottom), area: cs.gridArea, row: cs.gridRow, display: cs.display }
      }))
      test.info().annotations.push({ type: 'boxes', description: JSON.stringify(boxes) })
      expect(boxes[0].bottom <= boxes[1].top || boxes[1].bottom <= boxes[0].top, 'actions and price do not overlap').toBe(true)
      await cancel.click({ trial: true, timeout: 5_000 }) // fails if anything sits on top of the button
    })
  })

  test.describe('Team Lead active ticket crew recovery', () => {
    test.use({
      profile: staffProfile(ROLES.TEAM_LEAD, 'journey-tl-recovery'),
      scenario: 'queue-recovery',
    })

    test('requires saving crew on an in-progress ticket before showing its next action', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/queue', { waitUntil: 'domcontentloaded' })
      const installPrompt = page.getByRole('button', { name: /Not now|Got it/ })
      await installPrompt.waitFor({ state: 'visible', timeout: 5_000 }).then(() => installPrompt.click()).catch(() => {})
      const queueCard = page.getByRole('button', { name: /Open ticket TST 2002/ })
      await expect(queueCard).toHaveCount(1)
      await queueCard.click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: /TST 2002/ })).toBeVisible()
      await expect(dialog.getByText(/No one is assigned yet/i)).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Move to final check' })).toHaveCount(0)

      await dialog.getByLabel(/Jun Dela Cruz/).check()
      await dialog.getByRole('button', { name: 'Save crew and continue' }).click()
      await expect(dialog.getByText('Assigned: Jun Dela Cruz')).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Move to final check' })).toBeVisible()
      expect(backend.fixtureWrites.map(({ action }) => action)).toEqual(['sync_queue_assignments'])
      expect(backend.fixtureWrites[0].payload.input_staff_ids).toEqual(['staff-crew-1'])
      expect(errors).toEqual([])
    })
  })

  test.describe('Branch Admin POS navigation', () => {
    test.use({ profile: staffProfile(ROLES.ADMIN, 'journey-admin') })

    test('opens Today and returns to the waiting-to-pay checkout without starting a sale', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
      await page.getByRole('tab', { name: 'Today' }).click()
      await expect(page.getByRole('heading', { name: 'How the day is going' })).toBeVisible()
      await page.getByRole('tab', { name: 'Sell' }).click()
      await expect(page.getByRole('tab', { name: 'Sell' })).toHaveAttribute('aria-selected', 'true')
      expect(errors).toEqual([])
      expect(backend.writeCalls).toEqual([])
    })
  })

  test.describe('Branch Admin Team Planner label', () => {
    test.use({ profile: staffProfile(ROLES.ADMIN, 'journey-admin-planner') })

    test('shows the complete Team Planner name in navigation on desktop and phone', async ({ page, backend }, testInfo) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/planning', { waitUntil: 'domcontentloaded' })
      if ((testInfo.project.use.viewport?.width ?? 1280) < 600) {
        await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Team Planner')
        await page.getByRole('button', { name: 'Open navigation menu' }).click()
      }
      const plannerLink = page.getByRole('link', { name: 'Team Planner', exact: true })
      await expect(plannerLink).toBeVisible()
      await expect(plannerLink).toHaveAttribute('href', '/operations/planning')
      expect(errors).toEqual([])
      expect(backend.writeCalls).toEqual([])
    })
  })

  test.describe('Branch Admin POS ticket add-ons', () => {
    test.use({
      profile: staffProfile(ROLES.ADMIN, 'journey-pos-addons'),
      scenario: 'pos-addons',
    })

    test('opens one payment-ready ticket and adds both a service and a package to that ticket', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }

      await expect(page.getByRole('heading', { name: 'Waiting to pay' })).toBeVisible()
      await expect(page.getByText('QA 1001', { exact: true })).toHaveCount(1)
      await expect(page.getByText('QA 1002', { exact: true })).toHaveCount(0)
      const ticket = page.getByRole('button').filter({ hasText: 'QA 1001' })
      await expect(ticket).toHaveCount(1)
      await ticket.click()
      await expect(page.getByText('Add-ons on this ticket')).toBeVisible()
      const browseCatalogue = page.getByRole('button', { name: 'Browse catalogue' })
      if (await browseCatalogue.isVisible().catch(() => false)) await browseCatalogue.click()

      await page.getByRole('button', { name: 'Add Engine Bay Clean' }).click()
      await page.getByRole('button', { name: 'Add Wash + Wax Package' }).click()
      await expect(page.getByLabel('1 in the order')).toHaveCount(2)
      const mobileCart = page.getByRole('button', { name: /^Cart ·/ })
      const opensMobileCart = await mobileCart.isVisible().catch(() => false)
      if (opensMobileCart) await mobileCart.click()
      await expect(page.getByText('Add-ons (2)')).toBeVisible()
      if (opensMobileCart) {
        await expect(page.getByRole('dialog').getByRole('heading', { name: 'Ticket Q-1001' })).toBeVisible()
      } else {
        await expect(ticket).toHaveCount(1)
      }
      expect(errors).toEqual([])
      expect(backend.writeCalls).toEqual([])
      expect(backend.calls.some((call) => call.method === 'GET' && call.path.endsWith('/rest/v1/services'))).toBe(true)
      expect(backend.calls.some((call) => call.method === 'GET' && call.path.endsWith('/rest/v1/pos_handoffs') && call.query.includes('bookings.status=eq.for_payment'))).toBe(true)
    })
  })

  test.describe('Branch Admin POS cash sale', () => {
    test.use({
      profile: staffProfile(ROLES.ADMIN, 'journey-pos-checkout'),
      scenario: 'pos-checkout',
    })

    test('validates cash received and completes a payment-ready ticket sale', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }

      await expect(page.getByRole('heading', { name: 'Waiting to pay' })).toBeVisible()
      const ticket = page.getByRole('button').filter({ hasText: 'QA 1001' })
      await expect(ticket).toHaveCount(1)
      await ticket.click()
      await expect(page.getByText('Ticket Q-1001')).toBeVisible()
      const cashReceived = page.getByLabel('Cash received')
      await cashReceived.fill('100')
      const charge = page.locator('button:visible').filter({ hasText: /^Charge/ }).last()
      await expect(charge).toBeDisabled()
      await expect(page.getByText('Enter cash received that covers the total')).toBeVisible()

      await cashReceived.fill('250')
      await expect(charge).toBeEnabled()
      await charge.click()
      await expect(page.getByText(/Ticket paid · ₱250(?:\.00)?/)).toBeVisible({ timeout: 5_000 })

      const sale = backend.fixtureWrites.find(({ action }) => action === 'complete_pos_sale')?.payload
      expect(sale?.payload).toMatchObject({
        branch: 'bacoor',
        payment_method: 'cash',
        booking_id: 'booking-pos-fixture',
        pos_handoff_id: 'handoff-pos-fixture',
        status: 'paid',
      })
      expect(sale?.payload?.lines).toHaveLength(1)
      expect(sale?.payload?.lines[0]).toMatchObject({
        item_type: 'service', service_id: 'service-ticket-wash', is_ticket_service: true,
        quantity: 1, unit_price_minor: 25000,
      })
      expect(backend.fixtureWrites.map(({ action }) => action)).toEqual([
        'complete_pos_sale',
        'notify-booking',
        'consume_booking_promo_voucher',
      ])
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // D-133: a broadcast can only fill what is true for everyone, so the form offers only those tokens.
  test.describe('Owner Broadcast tokens', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-broadcast-tokens') })

    test('Title and Message offer only Name, Branch and App URL', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/broadcast', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await expect(page.locator('#bc-title')).toBeVisible()
      const rows = page.getByRole('group', { name: 'Insert message tokens' })
      await expect(rows).toHaveCount(2)
      for (const index of [0, 1]) {
        await expect(rows.nth(index).getByRole('button')).toHaveText(['{name}', '{branch}', '{appUrl}'])
      }
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // B-014: Send used to go to everyone at once. It now asks who will get it and how many, first; Cancel sends nothing.
  test.describe('Owner Broadcast confirm', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-broadcast-confirm') })

    async function openBroadcast(page) {
      const sent = []
      await page.route('**/api/notification-broadcast', (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        const body = route.request().postDataJSON()
        sent.push(body)
        if (body.dry_run) return route.fulfill({ json: { dry_run: true, reach: 42, customers: 42, opted_out: 3, employees: 0 } })
        if (body.test_send) return route.fulfill({ json: { test: true, sent: 1, failed: 0 } })
        return route.fulfill({ json: { sent: 40, failed: 2, skipped: 3, broadcast: null } })
      })
      await page.goto('/operations/broadcast', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.locator('#bc-title').fill('Free wax')
      await page.locator('#bc-body').fill('This Saturday only.')
      await page.locator('#bc-body').press('Tab')
      return { sent, form: page.locator('form', { has: page.locator('#bc-title') }) }
    }

    test('Send asks who it reaches and how many, and Cancel sends nothing', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      const { sent, form } = await openBroadcast(page)
      await form.locator('button[type="submit"]').click()
      const confirm = page.getByRole('dialog', { name: 'Send to everyone?' })
      await expect(confirm).toBeVisible()
      await expect(confirm).toContainText('every customer')
      await expect(confirm).toContainText('Free wax')
      await expect(confirm).toContainText('This will reach 42 people')
      await expect(confirm).toContainText('3 more have notifications turned off')
      await expect(confirm.getByRole('button', { name: 'Send now' })).toBeEnabled()
      await confirm.getByRole('button', { name: 'Cancel' }).click()
      await expect(confirm).toBeHidden()
      expect(sent.map((b) => Boolean(b.dry_run)), 'only a count was asked, never a send').toEqual([true])
      expect(backend.writeCalls.filter((c) => /notification-broadcast/.test(c.path))).toEqual([])
      expect(errors).toEqual([])
    })

    test('Confirm sends once and says how many people it really reached', async ({ page, backend }) => {
      const { sent, form } = await openBroadcast(page)
      await form.locator('button[type="submit"]').click()
      const confirm = page.getByRole('dialog', { name: 'Send to everyone?' })
      await confirm.getByRole('button', { name: 'Send now' }).click()
      await expect(page.getByText('Reached 40 people. 2 failed. 3 skipped')).toBeVisible()
      const real = sent.filter((b) => !b.dry_run && !b.test_send)
      expect(real).toHaveLength(1)
      expect(real[0]).toMatchObject({ title: 'Free wax', audience_group: 'customers', target_audience: 'all' })
      expect(backend.writeCalls.filter((c) => /notification-broadcast/.test(c.path))).toEqual([])
    })

    test('Send me a test goes only as a test and never asks for a count', async ({ page, backend }) => {
      const { sent } = await openBroadcast(page)
      await page.getByRole('button', { name: 'Send me a test' }).click()
      await expect(page.getByText('Test sent to you')).toBeVisible()
      expect(sent).toHaveLength(1)
      expect(sent[0]).toMatchObject({ test_send: true, title: 'Free wax' })
      expect(sent[0].dry_run).toBeUndefined()
      expect(backend.writeCalls.filter((c) => /notification-broadcast/.test(c.path))).toEqual([])
    })

    test('an empty audience cannot be sent', async ({ page, backend }) => {
      const { form } = await openBroadcast(page)
      await page.route('**/api/notification-broadcast', (route) =>
        route.request().method() === 'POST' ? route.fulfill({ json: { dry_run: true, reach: 0, customers: 0, opted_out: 0, employees: 0 } }) : route.fallback())
      await form.locator('button[type="submit"]').click()
      const confirm = page.getByRole('dialog', { name: 'Send to everyone?' })
      await expect(confirm).toContainText('would reach nobody')
      await expect(confirm.getByRole('button', { name: 'Send now' })).toBeDisabled()
      expect(backend.writeCalls.filter((c) => /notification-broadcast/.test(c.path))).toEqual([])
    })
  })

  // B-014: a CRM smart group can be broadcast to. Its customer ids go in the request body, never in the address.
  test.describe('Owner smart group broadcast', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-group-broadcast') })

    test('Send a broadcast from a smart group sends to exactly those customers', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/rest/v1/customers*', (route) => {
        const url = route.request().url()
        if (route.request().method() === 'GET' && /role=eq\.customer/.test(url) && /full_name/.test(url)) {
          return route.fulfill({ json: [
            { id: 'cust-a', full_name: 'Ana Cruz', first_name: 'Ana', last_name: 'Cruz', phone: '09170000001', email: null, date_of_birth: null, loyalty_points: 0, loyalty_stamps: 0, created_at: '2026-12-01T00:00:00Z', notify_sms: true, notify_push: true, is_disabled: false },
            { id: 'cust-b', full_name: 'Ben Reyes', first_name: 'Ben', last_name: 'Reyes', phone: '09170000002', email: null, date_of_birth: null, loyalty_points: 0, loyalty_stamps: 0, created_at: '2026-12-02T00:00:00Z', notify_sms: true, notify_push: true, is_disabled: false },
          ] })
        }
        return route.fallback()
      })
      const sent = []
      await page.route('**/api/notification-broadcast', (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        const body = route.request().postDataJSON()
        sent.push(body)
        return route.fulfill({ json: body.dry_run ? { dry_run: true, reach: 2, customers: 2, opted_out: 0, employees: 0 } : { sent: 2, failed: 0, skipped: 0, broadcast: null } })
      })
      await page.goto('/operations/crm?tab=groups', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.getByRole('button', { name: 'Never visited' }).first().click()
      const go = page.getByRole('button', { name: 'Send a broadcast' })
      await expect(go).toBeEnabled({ timeout: 30_000 })
      await go.click()
      await expect(page).toHaveURL(/\/operations\/notifications\?tab=broadcast$/)
      expect(page.url(), 'no customer id in the address').not.toMatch(/cust-/)
      await expect(page.getByText(/Sending to the smart group/)).toBeVisible()
      await page.locator('#bc-title').fill('Free wax')
      await page.locator('#bc-body').fill('This Saturday only.')
      await page.locator('#bc-body').press('Tab')
      await page.locator('form', { has: page.locator('#bc-title') }).locator('button[type="submit"]').click()
      const confirm = page.getByRole('dialog', { name: 'Send this notification?' })
      await expect(confirm).toContainText('in the group')
      await expect(confirm).toContainText('This will reach 2 people')
      await confirm.getByRole('button', { name: 'Send now' }).click()
      await expect(page.getByText('Reached 2 people.')).toBeVisible()
      const real = sent.find((b) => !b.dry_run && !b.test_send)
      expect(real).toMatchObject({ audience_group: 'customers', target_audience: 'all' })
      expect([...real.customer_ids].sort()).toEqual(['cust-a', 'cust-b'])
      expect(sent.find((b) => b.dry_run).customer_ids.length, 'the count used the same group').toBe(2)
      expect(backend.writeCalls.filter((c) => /notification-broadcast/.test(c.path))).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // B-035: the profile shows whether a phone is really signed up, from the server, not just the setting.
  test.describe('Owner customer profile phones', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-profile-phones') })

    test('the profile says how many phones are signed up', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/rest/v1/customers*', (route) => {
        const url = route.request().url()
        if (route.request().method() === 'GET' && /role=eq\.customer/.test(url) && /full_name/.test(url)) {
          return route.fulfill({ json: [
            { id: 'cust-a', full_name: 'Ana Cruz', first_name: 'Ana', last_name: 'Cruz', phone: '09170000001', email: null, date_of_birth: null, loyalty_points: 0, loyalty_stamps: 0, created_at: '2026-12-01T00:00:00Z', notify_sms: true, notify_push: true, is_disabled: false },
          ] })
        }
        return route.fallback()
      })
      const asked = []
      await page.route('**/api/push-devices', (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        asked.push(route.request().postDataJSON())
        return route.fulfill({ json: { devices: { 'cust-a': 2 } } })
      })
      await page.goto('/operations/crm', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.getByRole('button', { name: 'View Ana Cruz' }).first().click({ timeout: 30_000 })
      await expect(page.getByText('2 phones signed up')).toBeVisible()
      await expect(page.getByText('Notifications allowed')).toBeVisible()
      expect(asked).toEqual([{ customer_ids: ['cust-a'] }])
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // B-016: the audit log filters on the server, shows old to new values, and opens on one record.
  test.describe('Owner audit log who changed what', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-audit-changes') })

    const change = {
      id: 'au-1', created_at: '2027-01-02T03:00:00Z', actor_id: 'a-1', actor_role: 'assistant_super_admin',
      action: 'change.update', entity_type: 'services', entity_id: 'svc-1', summary: 'Update services svc-1: price_minor',
      meta: { changed: ['price_minor'], old: { price_minor: 25000 }, new: { price_minor: 30000 } },
    }

    test('an event shows field, old value and new value, and raw data stays tucked away', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/rest/v1/audit_logs*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [change] }) : route.fallback()))
      await page.goto('/operations/system?tab=audit', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.getByRole('button', { name: /Update services svc-1/ }).first().click({ timeout: 30_000 })
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByText('What changed')).toBeVisible()
      await expect(dialog.getByText('Price', { exact: true })).toBeVisible()
      await expect(dialog.getByText('₱250.00')).toBeVisible()
      await expect(dialog.getByText('₱300.00')).toBeVisible()
      await expect(dialog.getByText('"price_minor"').first()).toBeHidden()
      await dialog.getByText('Raw data').click()
      await expect(dialog.getByText('"price_minor"').first()).toBeVisible()
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })

    test('a record link asks the server for just that record, and Show all changes clears it', async ({ page, backend }) => {
      expect(backend.writeCalls).toEqual([])
      const asked = []
      await page.route('**/rest/v1/audit_logs*', (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        asked.push(decodeURIComponent(route.request().url()))
        return route.fulfill({ json: [change] })
      })
      await page.goto('/operations/system?tab=audit&entity=service&id=svc-1', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await expect(page.getByText(/Showing changes to one/)).toBeVisible({ timeout: 30_000 })
      expect(asked.some((u) => /entity_id=eq\.svc-1/.test(u) && /entity_type=in\.\(service,services\)/.test(u))).toBe(true)
      asked.length = 0
      await page.getByRole('button', { name: 'Show all changes' }).click()
      await expect(page.getByText(/Showing changes to one/)).toBeHidden()
      await expect.poll(() => asked.length).toBeGreaterThan(0)
      expect(asked.every((u) => !/entity_id=eq\./.test(u))).toBe(true)
    })

    test('Load more asks for the next page', async ({ page, backend }) => {
      expect(backend.writeCalls).toEqual([])
      const asked = []
      const many = Array.from({ length: 100 }, (_, i) => ({ ...change, id: `au-${i}`, entity_id: `svc-${i}`, summary: `Update services svc-${i}: price_minor` }))
      await page.route('**/rest/v1/audit_logs*', (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        asked.push(route.request().headers()['range'] || decodeURIComponent(route.request().url()))
        const range = route.request().headers()['range']
        return route.fulfill({ json: range && range.startsWith('100-') ? [{ ...change, id: 'au-extra', summary: 'Update services extra: price_minor' }] : many })
      })
      await page.goto('/operations/system?tab=audit', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.getByRole('button', { name: 'Load more' }).click({ timeout: 30_000 })
      await expect(page.getByRole('button', { name: 'Load more' })).toBeHidden()
      expect(asked.some((a) => /offset=100/.test(a) || a.startsWith('100-199'))).toBe(true)
    })
  })

  // B-026: a voucher row showed only "uses left"; the Owner can now open who used it.
  test.describe('Owner Vouchers who used it', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-voucher-used-by') })

    test('Who used it lists each customer and the discount given', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      const VOUCHER = {
        id: 'v-1', code: 'WAXFREE', title: 'Free wax', rules_text: '', discount_kind: 'percent', discount_percent: 10,
        discount_amount_minor: null, applies_to: 'any', service_id: null, starts_on: null, ends_on: null, max_uses: 10,
        uses_count: 3, max_per_customer: 1, is_active: true, created_at: '2027-01-01T00:00:00Z',
      }
      await page.route('**/rest/v1/promo_vouchers*', (route) =>
        route.request().method() === 'GET' ? route.fulfill({ json: [VOUCHER] }) : route.fallback())
      await page.route('**/rest/v1/promo_voucher_redemptions*', (route) =>
        route.fulfill({ json: [
          { id: 'r1', customer_id: 'c1', discount_minor: 30000, consumed_at: '2027-01-02T04:00:00Z', created_at: '2027-01-02T03:00:00Z' },
          { id: 'r2', customer_id: 'c2', discount_minor: 15000, consumed_at: null, created_at: '2027-01-03T03:00:00Z' },
        ] }))
      await page.route('**/rest/v1/customers*', (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({ json: [{ id: 'c1', full_name: 'Ana Cruz' }, { id: 'c2', full_name: 'Ben Reyes' }] })
          : route.fallback())
      await page.goto('/operations/vouchers', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.getByRole('button', { name: 'Who used it' }).first().click()
      const dialog = page.getByRole('dialog', { name: /Who used WAXFREE/ })
      await expect(dialog).toBeVisible()
      await expect(dialog).toContainText('Ana Cruz')
      await expect(dialog).toContainText('Ben Reyes')
      await expect(dialog).toContainText('1 used')
      await expect(dialog).toContainText('1 held')
      await expect(dialog).toContainText('300.00 in discounts given')
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // D-136: the selected pill on the customer list had no background, so white text sat on white.
  test.describe('Owner Customers selected pill', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-crm-pill') })

    test('the selected filter pill has a visible background that differs from its text', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/crm', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      const pill = page.locator('.crm-filter-pill.is-selected').first()
      await expect(pill).toBeVisible()
      const colours = await pill.evaluate((el) => {
        const style = getComputedStyle(el)
        return { background: style.backgroundColor, text: style.color }
      })
      expect(colours.background, 'the selected pill has no background').not.toMatch(/^rgba\(0, 0, 0, 0\)$|^transparent$/)
      expect(colours.background, 'text and background are the same colour').not.toBe(colours.text)
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // D-137: the Edit button sat in a column past the table's right edge, so it could not be reached without a sideways scroll.
  test.describe('Owner Content blog Edit', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-content-edit') })

    test('the Edit button of a blog row is inside the screen without scrolling sideways', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/content', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      const edit = page.getByRole('button', { name: 'Edit' }).first()
      await expect(edit).toBeVisible()
      for (const width of [1440, 1024, 390]) {
        await page.setViewportSize({ width, height: 900 })
        const box = await edit.boundingBox()
        expect(box, `Edit has no position at ${width}px`).not.toBeNull()
        expect(box.x + box.width, `Edit sits past the right edge at ${width}px`).toBeLessThanOrEqual(width)
        expect(box.x, `Edit sits past the left edge at ${width}px`).toBeGreaterThanOrEqual(0)
      }
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // D-150: closed filters showed their stored value ("all", "active") instead of words.
  test.describe('Owner Employees filter words', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-filter-words') })

    test('the closed filters read in words, never the stored value', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/employees?tab=employees', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      const status = page.getByRole('combobox', { name: 'Filter by status' })
      await expect(status).toBeVisible()
      await expect(status).toHaveText(/Active only/)
      await expect(status).not.toHaveText(/^\s*active\s*$/)
      await expect(page.getByRole('combobox', { name: 'Filter by branch' })).toHaveText(/All branches/)
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // B-017: a locked-out person had no way back except a made-up temporary password.
  test.describe('Owner Employees reset sign-in', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-reset-sign-in') })

    test('Reset sign-in asks the server for a link and shows it to hand over', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      const sent = []
      await page.route('**/api/update-staff', (route) => {
        sent.push(route.request().postDataJSON())
        return route.fulfill({ json: { id: 'x', set_password_link: 'https://hakum.example.test/reset-link-fixture', reset_email: 'crew@fixture.example.invalid' } })
      })
      // The directory needs someone other than the Owner to edit: one crew member.
      await page.route('**/rest/v1/staff_profiles*', (route) => {
        const url = route.request().url()
        if (route.request().method() === 'GET' && /is_archived=eq\.false/.test(url) && /full_name/.test(url) && !/[?&]id=/.test(url)) {
          return route.fulfill({ json: [{
            id: 'crew-fixture-1', full_name: 'Fixture Crew', role: 'staff', branch_slug: 'imus', phone: null, is_active: true,
            is_archived: false, permission_grants: {}, attendance_enabled: true, geofence_enabled: true,
            employment_type: 'permanent', is_supervisor: false, reports_to: null, date_of_birth: null,
            date_of_birth_locked_at: null, monthly_salary_minor: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
          }] })
        }
        return route.fallback()
      })
      await page.goto('/operations/employees?tab=employees', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 30_000 })
      await page.getByRole('button', { name: 'Reset sign-in' }).click()
      await expect.poll(() => sent.length).toBe(1)
      expect(sent[0]).toMatchObject({ reset_link: true })
      const box = page.getByRole('dialog', { name: 'Sign-in reset link ready' })
      await expect(box).toBeVisible()
      await expect(box.getByLabel('One-time set-password link')).toHaveValue('https://hakum.example.test/reset-link-fixture')
      await expect(box).toContainText('No text or email is sent')
      expect(backend.writeCalls.filter((c) => /update-staff|staff_profiles/.test(c.path))).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // D-147: on a laptop the sidebar's More toggle and the active page sat under the account footer.
  test.describe('Owner sidebar on a laptop', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-sidebar-fold') })

    test('More is on screen and the current page is not hidden under the account footer', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      for (const [width, height] of [[1024, 700], [1440, 900]]) {
        await page.setViewportSize({ width, height })
        await page.goto('/operations/employees?tab=employees', { waitUntil: 'domcontentloaded' })
        const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
        if (await installDialog.isVisible().catch(() => false)) {
          await installDialog.getByRole('button', { name: 'Not now' }).click()
          await expect(installDialog).toBeHidden()
        }
        const footer = page.locator('.command-rail-footer')
        await expect(footer).toBeVisible()
        const footerTop = (await footer.boundingBox()).y
        const more = page.getByRole('button', { name: 'More modules' })
        await expect(more).toBeVisible()
        const moreBox = await more.boundingBox()
        expect(moreBox.y + moreBox.height, `More sits under the footer at ${width}x${height}`).toBeLessThanOrEqual(footerTop + 1)
        const active = page.locator('.command-rail-body [aria-current="page"], .command-rail-body [data-active="true"]').first()
        await expect(active).toBeVisible()
        const box = await active.boundingBox()
        expect(box.y + box.height, `the current page is under the footer at ${width}x${height}`).toBeLessThanOrEqual(footerTop + 1)
      }
      expect(backend.writeCalls).toEqual([])
      expect(errors).toEqual([])
    })
  })

  // B-008: the Modify form was split out of PosPage.jsx; this proves it still reads and writes the page's state.
  test.describe('Owner POS ticket Modify', () => {
    test.use({
      profile: staffProfile(ROLES.SUPER_ADMIN, 'journey-pos-modify'),
      scenario: 'pos-checkout',
    })

    test('Modify shows the assigned service and price, Cancel saves nothing, Save sends the new price', async ({ page, backend }) => {
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
      const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
      if (await installDialog.isVisible().catch(() => false)) {
        await installDialog.getByRole('button', { name: 'Not now' }).click()
        await expect(installDialog).toBeHidden()
      }
      const ticket = page.getByRole('button').filter({ hasText: 'QA 1001' })
      await expect(ticket).toHaveCount(1)
      await ticket.click()
      await expect(page.getByText('Ticket Q-1001')).toBeVisible()
      const mobileCart = page.getByRole('button', { name: /^Cart ·/ })
      if (await mobileCart.isVisible().catch(() => false)) await mobileCart.click()

      const modify = page.locator('button:visible').filter({ hasText: /^Modify$/ })
      await modify.click()
      const service = page.locator('select[aria-label="Modify ticket service"]:visible')
      const price = page.locator('input[aria-label="Modify ticket price"]:visible')
      await expect(service).toHaveValue('service-ticket-wash')
      await expect(price).toHaveValue('250.00')

      await page.locator('button:visible').filter({ hasText: /^Cancel$/ }).click()
      await expect(price).toHaveCount(0)
      expect(backend.writeCalls).toEqual([])

      await modify.click()
      await price.fill('200')
      await page.locator('button:visible').filter({ hasText: /^Save changes$/ }).click()
      await expect.poll(() => backend.writeCalls.filter((c) => c.path.endsWith('/rest/v1/bookings')).length).toBeGreaterThan(0)
      const write = backend.writeCalls.find((c) => c.path.endsWith('/rest/v1/bookings'))
      expect(write.query).toContain('booking-pos-fixture')
      expect(write.body).toContain('20000')
      expect(errors).toEqual([])
    })
  })

  test.describe('Crew denied route guard', () => {
    test.use({ profile: staffProfile(ROLES.STAFF, 'guard-crew') })

    test('blocks a direct link to POS settings', async ({ page, backend }) => {
      await page.goto('/operations/settings/pos', { waitUntil: 'domcontentloaded' })
      await expect(page).toHaveURL(/\/operations\/access-denied/, { timeout: 20_000 })
      await expect(page.getByRole('heading', { name: 'Lane closed' })).toBeVisible({ timeout: 20_000 })
      expect(backend.writeCalls).toEqual([])
    })
  })
})

test.describe('Crew clock-in (geofence)', () => {
  const crew = { ...staffProfile(ROLES.STAFF, 'crew1'), branch_slug: 'bacoor' }

  test.describe('at the branch', () => {
    test.use({ profile: crew, scenario: 'crew-clock-in' })

    test('clocks in once inside the geofence and sends the branch and location to the server', async ({ page, context, backend }) => {
      await context.grantPermissions(['geolocation'])
      await context.setGeolocation({ latitude: 14.4591, longitude: 120.957, accuracy: 10 })
      await page.goto('/operations/attendance', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: /clock in now/i }).click()
      await expect(page.getByText(/Timed in \(present\)/)).toBeVisible()
      const writes = backend.fixtureWrites.filter((w) => w.action === 'geo_clock_in')
      expect(writes).toHaveLength(1)
      expect(writes[0].payload.p_branch_slug).toBe('bacoor')
      expect(writes[0].payload.p_lat).toBeCloseTo(14.4591, 3)
    })
  })

  test.describe('away from the branch', () => {
    test.use({ profile: crew, scenario: 'crew-clock-in' })

    test('refuses to clock in about 1.7 km away, says how far, and never calls the server', async ({ page, context, backend }) => {
      await context.grantPermissions(['geolocation'])
      await context.setGeolocation({ latitude: 14.4745, longitude: 120.9702, accuracy: 10 })
      await page.goto('/operations/attendance', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: /clock in now/i }).click()
      await expect(page.getByRole('alert').filter({ hasText: /Outside geofence/i })).toBeVisible()
      await expect(page.getByRole('alert').filter({ hasText: /Move closer to Bacoor/i })).toBeVisible()
      expect(backend.fixtureWrites.filter((w) => w.action === 'geo_clock_in')).toHaveLength(0)
    })
  })

  test.describe('spoofed location', () => {
    test.use({ profile: crew, scenario: 'crew-clock-in-blocked' })

    test('shows a plain blocked message when the server flags a faked location', async ({ page, context, backend }) => {
      await context.grantPermissions(['geolocation'])
      await context.setGeolocation({ latitude: 14.4591, longitude: 120.957, accuracy: 10 })
      await page.goto('/operations/attendance', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: /clock in now/i }).click()
      await expect(page.getByRole('alert').filter({ hasText: /Time-in blocked/i })).toBeVisible()
      expect(backend.fixtureWrites.filter((w) => w.action === 'geo_clock_in')).toHaveLength(1)
    })
  })
})

test.describe('customer follows the car', () => {
  test.use({
    profile: { id: 'system-customer-visit', email: 'rewards.fixture@example.invalid', role: 'customer' },
    scenario: 'customer-visit',
  })

  test('a car being washed shows Queued done, Washing current, Payment still to come', async ({ page, backend }) => {
    await page.goto('/account/visit/visit-washing', { waitUntil: 'domcontentloaded' })
    const steps = page.getByRole('list').filter({ hasText: 'Washing' }).getByRole('listitem')
    await expect(steps.filter({ hasText: 'Queued' })).toHaveClass(/is-done/)
    await expect(steps.filter({ hasText: 'Washing' })).toHaveAttribute('aria-current', 'step')
    await expect(steps.filter({ hasText: 'Payment' })).toHaveClass(/is-todo/)
    await expect(page.getByText('DB4135 · Toyota Veloz')).toBeVisible()
    await expect(page.getByText(/Total due/)).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })

  test('a car sent to payment shows Payment as the current step', async ({ page, backend }) => {
    await page.goto('/account/visit/visit-paying', { waitUntil: 'domcontentloaded' })
    const steps = page.getByRole('list').filter({ hasText: 'Washing' }).getByRole('listitem')
    await expect(steps.filter({ hasText: 'Payment' })).toHaveAttribute('aria-current', 'step')
    await expect(steps.filter({ hasText: 'Washing' })).toHaveClass(/is-done/)
    expect(backend.writeCalls).toEqual([])
  })

  test('a finished visit shows every step done and what was paid', async ({ page, backend }) => {
    await page.goto('/account/visit/visit-done', { waitUntil: 'domcontentloaded' })
    const steps = page.getByRole('list').filter({ hasText: 'Washing' }).getByRole('listitem')
    await expect(steps.filter({ hasText: 'Payment' })).toHaveClass(/is-done/)
    await expect(page.getByText('Completed').first()).toBeVisible()
    await expect(page.getByText(/^Paid$/)).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Branch Admin Daily Sheet shows the day adding up', () => {
  test.use({ profile: { ...staffProfile(ROLES.ADMIN, 'admin'), branch_slug: 'bacoor' }, scenario: 'daily-sheet-day' })

  test('net sales, cash left, GCash left and profit match the six sales of the day to the peso', async ({ page, backend }) => {
    await page.goto('/operations/pos?tab=sheet', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Net sales').first()).toBeVisible()
    const money = async (label) => (await page.getByText(label, { exact: true }).first().locator('xpath=..').innerText()).replace(/\s+/g, ' ')
    // Paid: 500 cash + 350 GCash + 500 split (200 cash / 300 GCash) + 450 cash (after 50 off) + 10,000 GCash; the 350 card sale was refunded.
    expect(await money('Net sales')).toMatch(/11,800\.00/)
    expect(await money('Cash left')).toMatch(/1,150\.00/)
    expect(await money('GCash left')).toMatch(/10,650\.00/)
    expect(await money('Net profit')).toMatch(/11,800\.00/)
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Daily Sheet approval hand-off', () => {
  const openSheet = async (page) => {
    await page.goto('/operations/finance?tab=sheets&sheet=sheet-fixture-1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Review daily sheet')).toBeVisible()
  }

  test.describe('Owner reviews a sheet the Branch Admin submitted', () => {
    test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'boss'), scenario: 'sheet-review' })
    test('can Approve and Return it', async ({ page, backend }) => {
      await openSheet(page)
      await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: /^Return/ })).toBeVisible()
      expect(backend.writeCalls).toEqual([])
    })
  })

  test.describe('Branch Admin looking at the same sheet', () => {
    test.use({ profile: { ...staffProfile(ROLES.ADMIN, 'admin'), branch_slug: 'bacoor' }, scenario: 'sheet-review' })
    test('has no review inbox: a deep link to the sheet shows no Approve or Return (the branch admin files sheets in POS; an owner or ASA reviews them)', async ({ page, backend }) => {
      await page.goto('/operations/finance?tab=sheets&sheet=sheet-fixture-1', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: /home/i }).first()).toBeVisible()
      await expect(page.getByText('Review daily sheet')).toHaveCount(0)
      await expect(page.getByRole('tab', { name: /daily sheets/i })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /daily sheets/i })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Return/ })).toHaveCount(0)
      expect(backend.writeCalls).toEqual([])
    })
  })

  test.describe('Assistant Super Admin who submitted the sheet themselves', () => {
    test.use({ profile: staffProfile(ROLES.ASSISTANT_SUPER_ADMIN, 'asa'), scenario: 'sheet-review-own' })
    test('cannot approve their own submission, and is told why', async ({ page, backend }) => {
      await openSheet(page)
      await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
      await expect(page.getByText('You submitted this sheet, so someone else has to approve it.')).toBeVisible()
      expect(backend.writeCalls).toEqual([])
    })
  })
})

test.describe('Finance shows the day adding up', () => {
  // Hand-worked from the six sales of the day: paid 500 + 350 + 500 + 450 + 10,000 = 11,800.00;
  // the 350 card sale is refunded; one 50 discount; posted expense 125.00 and salary 600.00 = 725.00.
  test.use({ profile: staffProfile(ROLES.SUPER_ADMIN, 'boss'), scenario: 'finance-day' })

  const money = (label, amount) => new RegExp(label + '\\s*' + amount.replace(/[.()]/g, '\\$&'), 'i')
  const shoot = async (page, name) => {
    const project = test.info().project.name
    await page.screenshot({ path: path.join(galleryDir(), 'journeys', 'finance-day', name + '-' + project + '.png'), fullPage: true })
  }
  const open = async (page, tab) => {
    await page.goto('/operations/finance?tab=' + tab, { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Crew pay is not in this statement', { exact: false }).or(page.getByText('How Finance works')).first()).toBeVisible()
  }

  test('Home: net profit this month, income and expenses to date', async ({ page, backend }) => {
    await open(page, 'overview')
    const body = page.locator('body')
    await expect(body).toContainText(money('Net profit this month', '₱11,075.00'))
    await expect(body).toContainText(money('Income YTD', '₱11,800.00'))
    await expect(body).toContainText(money('Expenses YTD', '₱725.00'))
    await shoot(page, 'home')
    expect(backend.writeCalls).toEqual([])
  })

  test('Sales: gross, count, average, net, refunds, discounts', async ({ page, backend }) => {
    await open(page, 'sales')
    const body = page.locator('body')
    await expect(body).toContainText(money('Gross sales', '₱12,200.00'))
    await expect(body).toContainText(money('Sales count', '5'))
    await expect(body).toContainText(money('Average sale', '₱2,360.00'))
    await expect(body).toContainText(money('Net sales', '₱11,800.00'))
    await expect(body).toContainText(money('Refunds', '(₱350.00)'))
    await expect(body).toContainText(money('Discounts', '(₱50.00)'))
    await expect(page.getByText('has no approved Daily Sheet yet')).toHaveCount(0)
    await expect(page.getByText('Crew pay is not in this statement')).toHaveCount(0)
    await shoot(page, 'sales')
    expect(backend.writeCalls).toEqual([])
  })

  test('Reports: the same sales figures as the Sales tab (count and average agree)', async ({ page, backend }) => {
    await open(page, 'reports')
    const body = page.locator('body')
    await expect(body).toContainText(money('Gross sales', '₱12,200'))
    await expect(body).toContainText(money('Sales', '5'))
    await expect(body).toContainText(money('Average sale', '₱2,360'))
    await expect(body).toContainText(money('Net sales', '₱11,800'))
    await shoot(page, 'reports')
    expect(backend.writeCalls).toEqual([])
  })

  test('Profit and loss: income less expenses, and the margin', async ({ page, backend }) => {
    await open(page, 'pl')
    const body = page.locator('body')
    await expect(body).toContainText(money('Income', '₱11,800'))
    await expect(body).toContainText(money('Expenses', '₱725'))
    await expect(body).toContainText(money('Net profit', '₱11,075'))
    await expect(body).toContainText(money('Margin', '93.9%'))
    await expect(body).toContainText('Detailing')
    await shoot(page, 'profit-and-loss')
    expect(backend.writeCalls).toEqual([])
  })

  test('Daily sheets: the approved sheet carries the same net sales, profit and a zero over/short', async ({ page, backend }) => {
    await page.goto('/operations/finance?tab=sheets&status=approved', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('cell', { name: '₱11,800.00' }).first()).toBeVisible()
    const body = page.locator('body')
    await expect(body).toContainText(money('Net sales', '₱11,800.00'))
    await expect(body).toContainText(money('Net profit', '₱11,075.00'))
    await expect(body).toContainText(money('Drawer over/short', '₱0.00'))
    // the row itself: net sales, expenses, salaries, profit, over/short
    const row = page.getByRole('row').filter({ hasText: 'Fixture admin' })
    for (const cell of ['₱11,800.00', '₱125.00', '₱600.00', '₱11,075.00', '₱0.00']) await expect(row).toContainText(cell)
    await shoot(page, 'daily-sheets')
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('customer is told about the car', () => {
  test.use({
    profile: { id: 'system-customer-visit', email: 'rewards.fixture@example.invalid', role: 'customer' },
    scenario: 'customer-inbox',
  })

  test('the bell shows 2 unread and lists each message the shop sent', async ({ page, backend }) => {
    await page.goto('/account', { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: /notifications/i }).first()
    await expect(bell).toBeVisible()
    await expect(bell).toContainText('2')
    await bell.click()
    for (const text of ['Ready for payment', 'Final checking', 'In the queue', 'ready for payment at the counter', 'DB4135 (Premium Car Wash) is on final QC']) {
      await expect(page.getByText(text, { exact: false }).first()).toBeVisible()
    }
    // visible is not enough: each alert must be the topmost thing at its own position (not painted over by the visit card)
    for (const title of ['Ready for payment', 'Final checking']) {
      const row = page.getByRole('link').filter({ hasText: title }).first()
      const onTop = await row.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 20))
        return Boolean(hit && el.contains(hit))
      })
      expect(onTop, title + ' is covered by something else').toBe(true)
    }
    await page.screenshot({ path: path.join(galleryDir(), 'journeys', 'customer-notifications', 'inbox-' + test.info().project.name + '.png') })
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Day crew see their own pay (Daily Sheet salary)', () => {
  const PAY = {
    since: '2026-11-09',
    paid_minor: 275000,
    waiting_minor: 160000,
    days: [
      { business_date: '2026-12-22', branch: 'bacoor', state: 'waiting', amount_minor: 160000, suggested_minor: 160000, reason: null, paid_from: 'cash' },
      { business_date: '2026-12-21', branch: 'bacoor', state: 'paid', amount_minor: 120000, suggested_minor: 150000, reason: 'Left at 2 pm', paid_from: 'gcash' },
      { business_date: '2026-12-20', branch: 'bacoor', state: 'paid', amount_minor: 155000, suggested_minor: 155000, reason: null, paid_from: 'cash' },
    ],
  }
  // The crew attendance screen calls these on load. Each is defined once and only reads
  // (20261019130000_staff_birthday.sql, 20261019120000_crew_day_card.sql, cash_advance_ledger in
  // 20261126223000_audit_money_referral_fixes.sql), so they are not user writes.
  const READS = new Set(['/rest/v1/rpc/staff_birthdays_month', '/rest/v1/rpc/crew_day_card_snapshot', '/rest/v1/rpc/cash_advance_ledger'])
  const realWrites = (calls) => calls.filter((c) => !READS.has(c.path))
  const servePay = async (page) => {
    const asked = []
    await page.route('**/api/staff?operation=my-day-pay', async (route) => {
      asked.push(route.request().headers().authorization || '')
      await route.fulfill({ json: PAY })
    })
    return asked
  }

  test.describe('crew', () => {
    test.use({ profile: { ...staffProfile(ROLES.STAFF, 'pay-crew'), branch_slug: 'bacoor' } })

    test('opens My pay from the dock and sees paid days, the day waiting for approval, and why a day was changed', async ({ page, backend }) => {
      const asked = await servePay(page)
      await page.goto('/operations/attendance', { waitUntil: 'domcontentloaded' })
      await page.getByRole('link', { name: 'My pay' }).first().click()
      await expect(page).toHaveURL(/\/operations\/payslips/)
      await expect(page.getByRole('heading', { level: 1, name: /My pay/i })).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('my-pay-paid')).toHaveText('₱2,750.00')
      await expect(page.getByTestId('my-pay-waiting')).toHaveText('₱1,600.00')
      const list = page.getByRole('list', { name: 'Your pay by day' })
      await expect(list.getByRole('listitem')).toHaveCount(3)
      await expect(list).toContainText('Waiting for approval')
      await expect(list).toContainText('Suggested ₱1,500.00 · changed: Left at 2 pm')
      await expect(list).toContainText('GCash')
      expect(asked.length).toBeGreaterThan(0)
      expect(asked.every((h) => /^Bearer \S+/.test(h))).toBe(true)
      expect(realWrites(backend.writeCalls)).toEqual([])
    })
  })

  test.describe('Team Lead', () => {
    test.use({ profile: staffProfile(ROLES.TEAM_LEAD, 'pay-tl') })

    test('sees the same My pay page, not monthly payslips', async ({ page, backend }) => {
      await servePay(page)
      await page.goto('/operations/payslips', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { level: 1, name: /My pay/i })).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('my-pay-paid')).toHaveText('₱2,750.00')
      await expect(page.getByText('Issue Owner Payslip')).toHaveCount(0)
      expect(realWrites(backend.writeCalls)).toEqual([])
    })
  })
})
