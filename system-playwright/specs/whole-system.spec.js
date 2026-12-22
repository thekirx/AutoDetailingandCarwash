import { test, expect } from '../fixtures/app.js'
import { ROLES, allowRoute } from '../../src/auth/permissions.js'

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
  ['/operations/queue/new', 'queue-new'], ['/operations/queue/fixture-ticket', 'queue'],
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
    await page.goto('/queue/bacoor/tv', { waitUntil: 'domcontentloaded' })
    const clock = page.locator('.tv-clock')
    await expect(clock).toBeVisible()
    await expect(clock).toContainText(/^[A-Za-z]+, [A-Za-z]+ \d{1,2} \|/)
    await expect(clock).not.toContainText(/\b20\d{2}\b/)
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
    await expect(page.getByText('BDAY-REWARDS')).toBeVisible()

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
            await expect(page.getByRole('heading', { name: 'Lane closed' })).toBeVisible()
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
      await expect(page.getByRole('heading', { name: 'Carwash queue' })).toBeVisible()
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
  })

  test.describe('Team Lead queue lifecycle', () => {
    test.use({
      profile: staffProfile(ROLES.TEAM_LEAD, 'journey-tl-lifecycle'),
      scenario: 'queue-lifecycle',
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
      if (testInfo.project.name === 'chromium-mobile') {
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
