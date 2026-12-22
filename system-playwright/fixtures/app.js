import { test as base, expect } from '@playwright/test'
import { Buffer } from 'node:buffer'

const supabaseOrigin = '**/*.supabase.co/**'
const READ_ONLY_RPC = new Set([
  'get_public_chatbot_settings',
  'get_public_home_stats',
  'get_public_queue_counts',
  'get_public_queue_floor',
  'get_public_shop_catalog',
  'get_public_service_starting_prices',
])

const POS_ADDON_SCENARIO = {
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Bacoor', is_active: true, is_archived: false }],
  services: [
    { id: 'service-ticket-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, included_service_ids: [], service_size_prices: [] },
    { id: 'service-engine-bay', name: 'Engine Bay Clean', slug: 'engine-bay-clean', pay_category: 'addon', price_minor: 5000, included_service_ids: [], service_size_prices: [] },
    { id: 'service-wash-wax-package', name: 'Wash + Wax Package', slug: 'wash-wax-package', pay_category: 'package', price_minor: 9500, included_service_ids: [], service_size_prices: [] },
  ],
  handoffs: [{
    id: 'handoff-pos-fixture',
    booking_id: 'booking-pos-fixture',
    branch: 'bacoor',
    status: 'pending',
    amount_minor: 25000,
    created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
    bookings: {
      id: 'booking-pos-fixture',
      customer_id: 'customer-pos-fixture',
      customer_name: 'UAT Fixture Customer',
      vehicle_plate: 'QA 1001',
      vehicle_make: 'Honda',
      vehicle_model: 'City',
      vehicle_type: 'medium',
      service_id: 'service-ticket-wash',
      final_price_minor: 25000,
      price_minor: 25000,
      status: 'for_payment',
      queue_number: 1001,
      visit_group_id: null,
      promo_voucher_id: null,
      promo_discount_minor: 0,
      services: { id: 'service-ticket-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, included_service_ids: [] },
    },
  }, {
    // Reproduce a duplicate pending handoff for the same booking as a defensive UI check.
    id: 'handoff-pos-fixture-duplicate',
    booking_id: 'booking-pos-fixture',
    branch: 'bacoor',
    status: 'pending',
    amount_minor: 25000,
    created_at: new Date(Date.now() - 4 * 60_000).toISOString(),
    bookings: {
      id: 'booking-pos-fixture',
      customer_id: 'customer-pos-fixture',
      customer_name: 'UAT Fixture Customer',
      vehicle_plate: 'QA 1001',
      vehicle_make: 'Honda',
      vehicle_model: 'City',
      vehicle_type: 'medium',
      service_id: 'service-ticket-wash',
      final_price_minor: 25000,
      price_minor: 25000,
      status: 'for_payment',
      queue_number: 1001,
      visit_group_id: null,
      promo_voucher_id: null,
      promo_discount_minor: 0,
      services: { id: 'service-ticket-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, included_service_ids: [] },
    },
  }, {
    id: 'handoff-pos-premature-work',
    booking_id: 'booking-pos-active-work',
    branch: 'bacoor',
    status: 'pending',
    amount_minor: 25000,
    created_at: new Date(Date.now() - 3 * 60_000).toISOString(),
    bookings: {
      id: 'booking-pos-active-work', customer_id: null, customer_name: 'Active work fixture',
      vehicle_plate: 'QA 1002', vehicle_make: 'Honda', vehicle_model: 'Jazz', vehicle_type: 'medium',
      service_id: 'service-ticket-wash', final_price_minor: 25000, price_minor: 25000,
      status: 'in_progress', queue_number: 1002, visit_group_id: null,
      promo_voucher_id: null, promo_discount_minor: 0,
      services: { id: 'service-ticket-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, included_service_ids: [] },
    },
  }],
  bookingContacts: [{ id: 'booking-pos-fixture', customer_phone: '09181234567', customer_email: null }],
}

const POS_CHECKOUT_SCENARIO = {
  ...POS_ADDON_SCENARIO,
  handoffs: [POS_ADDON_SCENARIO.handoffs[0]],
}

const QUEUE_INTAKE_SCENARIO = {
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Bacoor', is_active: true, is_archived: false }],
  services: [
    { id: 'service-queue-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, included_service_ids: [], service_size_prices: [] },
  ],
  sizes: [{ id: 'size-medium', slug: 'medium', label: 'Medium', sort_order: 2, is_active: true }],
  vehicleCatalog: [{ make: 'Honda', model: 'City', size_slug: 'medium', is_active: true, sort_order: 1 }],
}

const QUEUE_LIFECYCLE_SCENARIO = {
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Bacoor', is_active: true, is_archived: false }],
  services: [
    { id: 'service-queue-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, duration_minutes: 30, service_size_prices: [] },
  ],
  ticket: {
    booking_id: 'booking-queue-lifecycle', branch: 'bacoor', queue_number: 2002,
    queue_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }),
    status: 'waiting', customer_name: 'Walk-in · TST 2002', customer_phone: '', customer_email: null,
    vehicle_plate: 'TST 2002', vehicle_make: 'Honda', vehicle_model: 'City', vehicle_year: null,
    vehicle_type: 'medium', service_id: 'service-queue-wash', service_name: 'Basic Wash',
    service_duration_minutes: 30, service_sla_minutes: 60, service_pay_category: 'wash', pay_category: 'wash',
    base_price_minor: 25000, final_price_minor: 25000, assigned_staff_id: null, assigned_staff_name: '',
    scheduled_start: new Date().toISOString(), created_at: new Date().toISOString(), actual_start: null,
    actual_end: null, in_progress_at: null, final_checking_at: null, for_payment_at: null,
    notes: null, visit_group_id: null, customer_id: null, vehicle_id: 'vehicle-queue-lifecycle',
  },
  crew: { id: 'staff-crew-1', full_name: 'Jun Dela Cruz', role: 'staff', branch_slug: 'bacoor', is_active: true },
}

const QUEUE_RECOVERY_SCENARIO = {
  ...QUEUE_LIFECYCLE_SCENARIO,
  ticket: {
    ...QUEUE_LIFECYCLE_SCENARIO.ticket,
    status: 'in_progress',
    assigned_staff_id: null,
    assigned_staff_name: '',
    in_progress_at: new Date().toISOString(),
    actual_start: new Date().toISOString(),
  },
}

const DETAILING_BOARD_SCENARIO = {
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Bacoor', is_active: true, is_archived: false }],
  bookings: [
    {
      id: 'booking-detailing-duplicate', customer_id: null, customer_name: 'Detailing fixture',
      branch: 'bacoor', status: 'confirmed', scheduled_start: new Date().toISOString(), scheduled_end: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), assigned_staff_id: null,
      notes: null, vehicle_make: 'Honda', vehicle_model: 'City', vehicle_plate: 'DUP 1001', vehicle_type: 'medium',
      service_id: 'service-ceramic-fixture', final_price_minor: 10000000, price_minor: 10000000,
      queue_number: 3001, promo_voucher_id: null, services: { name: 'Ceramic Coating', slug: 'ceramic-coating', pay_category: 'detailing' },
    },
    // Deliberately duplicate the source row, as happens when stale join data repeats a booking.
    {
      id: 'booking-detailing-duplicate', customer_id: null, customer_name: 'Detailing fixture',
      branch: 'bacoor', status: 'confirmed', scheduled_start: new Date().toISOString(), scheduled_end: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), assigned_staff_id: null,
      notes: null, vehicle_make: 'Honda', vehicle_model: 'City', vehicle_plate: 'DUP 1001', vehicle_type: 'medium',
      service_id: 'service-ceramic-fixture', final_price_minor: 10000000, price_minor: 10000000,
      queue_number: 3001, promo_voucher_id: null, services: { name: 'Ceramic Coating', slug: 'ceramic-coating', pay_category: 'detailing' },
    },
  ],
  services: [{ id: 'service-ceramic-fixture', name: 'Ceramic Coating', slug: 'ceramic-coating', pay_category: 'detailing', price_minor: 10000000, is_active: true, is_archived: false, service_size_prices: [] }],
}

const CUSTOMER_REWARDS_SCENARIO = {
  portal: {
    profile: { full_name: 'Pat Reyes', phone: '09181234567', email: 'rewards.fixture@example.invalid' },
    branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Bacoor', address: 'Bacoor, Cavite', is_active: true, is_archived: false, coming_soon: false }],
    vehicles: [{ id: 'vehicle-customer-book', plate_number: 'ABC 1234', vehicle_make: 'Honda', vehicle_model: 'City', vehicle_type: 'medium' }], bookings: [], history: [],
    loyalty: {
      pointsEnabled: true, loyaltyPoints: 500, stampsEnabled: true, completed: 2,
      visitCount: 2, cardSlots: 10, milestones: [], membership: { tier_name: 'Member' },
    },
    birthday: { is_today: true, date_of_birth: '1990-12-19', used: false, perk: null },
    vouchers: { active: [], history: [] },
    rewards: {
      redemptions: [],
      shop: [{
        id: 'product-points-cloth', name: 'Microfiber Cloth', description: 'Soft vehicle care cloth.',
        show_in_app: true, is_active: true, is_archived: false, usage_kind: 'resellable', points_price: 100,
        size_options: [], product_branch_stock: [{ branch_slug: 'bacoor', size_key: '', qty: 4 }],
      }],
    },
    referral: null,
  },
}

const CUSTOMER_BOOKING_SCENARIO = {
  services: [
    { id: 'service-ceramic', name: 'Ceramic Coating', slug: 'ceramic-coating', description: 'Long lasting paint protection.', pay_category: 'detailing', price_minor: 10000000, is_active: true, is_archived: false, display_order: 1, service_size_prices: [] },
    { id: 'package-ceramic-premium', name: 'Premium', slug: 'ceramic-coating-premium', parent_service_id: 'service-ceramic', pay_category: 'detailing', price_minor: 10000000, is_active: true, is_archived: false, display_order: 1, service_size_prices: [] },
  ],
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Hakum Auto Care Bacoor', address: 'Bacoor, Cavite', code: 'BAC', latitude: 14.459, longitude: 120.957, coming_soon: false, is_active: true, is_public: true, is_archived: false }],
}

function jwt(payload) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.local-test-signature`
}

export const test = base.extend({
  profile: [null, { option: true }],
  scenario: [null, { option: true }],
  backend: async ({ page, profile, scenario }, use) => {
    const now = Math.floor(Date.now() / 1000)
    const anonymous = profile === 'anonymous'
    const id = profile?.id || 'system-playwright-customer'
    const email = profile?.email || 'customer.fixture@example.invalid'
    const user = {
      id,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      created_at: new Date().toISOString(),
    }
    const token = jwt({ sub: id, aud: 'authenticated', role: 'authenticated', exp: now + 3600, email })
    const projectRef = 'lybxhpzzqqyqswvuwpxv'
    const storageKey = `sb-${projectRef}-auth-token`
    const calls = []
    const writeCalls = []
    const fixtures = scenario === 'pos-checkout' ? POS_CHECKOUT_SCENARIO
      : scenario === 'pos-addons'
      ? POS_ADDON_SCENARIO
      : scenario === 'queue-intake' ? QUEUE_INTAKE_SCENARIO
        : scenario === 'queue-lifecycle' ? QUEUE_LIFECYCLE_SCENARIO
          : scenario === 'queue-recovery' ? QUEUE_RECOVERY_SCENARIO
            : scenario === 'detailing-board' ? DETAILING_BOARD_SCENARIO : null
    const scenarioState = ['queue-lifecycle', 'queue-recovery'].includes(scenario)
      ? { ticket: { ...fixtures.ticket }, assignments: [] }
      : null
    const fixtureWrites = []
    const customerPortalState = ['customer-rewards', 'customer-booking'].includes(scenario)
      ? structuredClone(CUSTOMER_REWARDS_SCENARIO.portal)
      : null

    await page.addInitScript(({ storageKey, session }) => {
      if (session) localStorage.setItem(storageKey, JSON.stringify(session))
      else localStorage.removeItem(storageKey)
      // Keep delayed install guidance from covering the workflow under test.
      localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
    }, {
      storageKey,
      session: anonymous ? null : {
        access_token: token,
        refresh_token: 'system-playwright-refresh-token',
        token_type: 'bearer',
        expires_at: now + 3600,
        expires_in: 3600,
        user,
      },
    })

    await page.route(supabaseOrigin, async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const method = request.method()
      calls.push({ method, path: url.pathname, query: url.search })
      const rpcName = url.pathname.includes('/rest/v1/rpc/') ? url.pathname.split('/').at(-1) : null
      if (scenario === 'pos-checkout' && method === 'POST' && rpcName === 'complete_pos_sale') {
        const payload = request.postDataJSON()
        fixtureWrites.push({ action: 'complete_pos_sale', payload })
        await route.fulfill({ json: { sale_id: 'sale-pos-checkout-fixture', total_minor: payload.payload?.cart?.reduce((sum, line) => sum + (Number(line.unit_price_minor) || 0) * Math.max(1, Number(line.quantity) || 1), 0) || 0 } })
        return
      }
      if (scenario === 'pos-checkout' && method === 'POST' && rpcName === 'consume_booking_promo_voucher') {
        fixtureWrites.push({ action: 'consume_booking_promo_voucher', payload: request.postDataJSON() })
        await route.fulfill({ json: { ok: true } })
        return
      }
      if (scenarioState && method === 'POST' && url.pathname.endsWith('/rest/v1/rpc/sync_queue_assignments')) {
        const payload = request.postDataJSON()
        fixtureWrites.push({ action: 'sync_queue_assignments', payload })
        scenarioState.assignments = (payload.input_staff_ids || []).map((staffId) => ({
          id: `assignment-${staffId}`, booking_id: scenarioState.ticket.booking_id, staff_id: staffId,
          assigned_by: profile.id, task_name: 'Queue service', task_notes: null, status: 'active',
          started_at: new Date().toISOString(), completed_at: null, released_at: null, created_at: new Date().toISOString(),
        }))
        scenarioState.ticket.assigned_staff_id = payload.input_staff_ids?.[0] || null
        scenarioState.ticket.assigned_staff_name = payload.input_staff_ids?.length ? fixtures.crew.full_name : ''
        await route.fulfill({ json: { ok: true } })
        return
      }
      if (scenarioState && method === 'POST' && url.pathname.endsWith('/rest/v1/rpc/send_queue_ticket_to_payment')) {
        const payload = request.postDataJSON()
        fixtureWrites.push({ action: 'send_queue_ticket_to_payment', payload })
        scenarioState.ticket.status = 'for_payment'
        scenarioState.ticket.for_payment_at = new Date().toISOString()
        await route.fulfill({ json: { ok: true, booking_id: scenarioState.ticket.booking_id } })
        return
      }
      if (scenarioState && method === 'PATCH' && url.pathname.endsWith('/rest/v1/bookings')) {
        const payload = request.postDataJSON()
        fixtureWrites.push({ action: `booking_status_${payload.status}`, payload })
        scenarioState.ticket = { ...scenarioState.ticket, ...payload }
        await route.fulfill({ status: 204, body: '' })
        return
      }
      if (scenario === 'queue-intake' && method === 'POST' && url.pathname.endsWith('/rest/v1/vehicles')) {
        fixtureWrites.push({ table: 'vehicles', payload: request.postDataJSON() })
        await route.fulfill({ json: { id: 'vehicle-queue-fixture' } })
        return
      }
      if (scenario === 'queue-intake' && method === 'POST' && url.pathname.endsWith('/rest/v1/bookings')) {
        fixtureWrites.push({ table: 'bookings', payload: request.postDataJSON() })
        await route.fulfill({ json: { id: 'booking-queue-fixture', queue_number: 42 } })
        return
      }
      const blockedMutation = !['GET', 'HEAD', 'OPTIONS'].includes(method) && !READ_ONLY_RPC.has(rpcName)
      if (blockedMutation) {
        writeCalls.push({ method, path: url.pathname })
        await route.fulfill({ status: 409, json: { message: 'Writes are disabled in isolated browser audit' } })
        return
      }

      if (url.pathname.endsWith('/auth/v1/user')) {
        await route.fulfill({ json: user })
        return
      }
      if (url.pathname.includes('/rest/v1/staff_profiles')) {
        const requestedId = url.searchParams.get('id') || ''
        const row = scenarioState && requestedId !== `eq.${profile.id}`
          ? fixtures.crew
          : profile ? {
            ...profile,
            is_active: true,
            permission_grants: profile.permission_grants || {},
            role_definitions: null,
          } : null
        await route.fulfill({
          json: row ? (request.headers()['accept']?.includes('vnd.pgrst.object') ? row : [row]) : [],
          headers: { 'content-range': row ? '0-0/1' : '*/0' },
        })
        return
      }
      if (url.pathname.includes('/rest/v1/staff_branch_assignments')) {
        await route.fulfill({ json: profile?.branch_slug ? [{ branch_slug: profile.branch_slug }] : [] })
        return
      }
      if (url.pathname.includes('/rest/v1/staff_role_overrides')) {
        await route.fulfill({ json: [] })
        return
      }
      if (fixtures && url.pathname.endsWith('/rest/v1/branches')) {
        await route.fulfill({ json: fixtures.branches })
        return
      }
      if (fixtures && url.pathname.endsWith('/rest/v1/services')) {
        await route.fulfill({ json: fixtures.services })
        return
      }
      if (scenario === 'customer-booking' && url.pathname.endsWith('/rest/v1/services')) {
        await route.fulfill({ json: CUSTOMER_BOOKING_SCENARIO.services })
        return
      }
      if (scenario === 'customer-booking' && url.pathname.endsWith('/rest/v1/branches')) {
        await route.fulfill({ json: CUSTOMER_BOOKING_SCENARIO.branches })
        return
      }
      if (scenario === 'customer-booking' && url.pathname.endsWith('/rest/v1/branch_operating_hours')) {
        await route.fulfill({ json: [] })
        return
      }
      if (scenarioState && url.pathname.endsWith('/rest/v1/operations_queue_board')) {
        const requestedBooking = url.searchParams.get('booking_id')
        const statusFilter = url.searchParams.get('status') || ''
        const selected = requestedBooking === `eq.${scenarioState.ticket.booking_id}` || !statusFilter || statusFilter.includes(scenarioState.ticket.status)
          ? scenarioState.ticket
          : null
        const rows = selected
          ? requestedBooking ? [selected] : [selected, { ...selected }]
          : []
        await route.fulfill({
          json: request.headers()['accept']?.includes('vnd.pgrst.object') ? selected || {} : rows,
          headers: { 'content-range': selected ? '0-0/1' : '*/0' },
        })
        return
      }
      if (scenario === 'detailing-board' && url.pathname.endsWith('/rest/v1/bookings')) {
        await route.fulfill({ json: fixtures.bookings })
        return
      }
      if (scenarioState && url.pathname.endsWith('/rest/v1/queue_assignments')) {
        await route.fulfill({ json: scenarioState.assignments })
        return
      }
      if (scenarioState && url.pathname.endsWith('/rest/v1/staff_attendance')) {
        await route.fulfill({ json: [{ id: 'attendance-crew-1', staff_id: fixtures.crew.id, branch_slug: 'bacoor', status: 'present' }] })
        return
      }
      if (scenario === 'queue-intake' && url.pathname.endsWith('/rest/v1/vehicle_sizes')) {
        await route.fulfill({ json: fixtures.sizes })
        return
      }
      if (scenario === 'queue-intake' && url.pathname.endsWith('/rest/v1/vehicle_catalog')) {
        await route.fulfill({ json: fixtures.vehicleCatalog })
        return
      }
      if (Array.isArray(fixtures?.handoffs) && url.pathname.endsWith('/rest/v1/pos_handoffs')) {
        const rows = url.searchParams.has('branch') && url.searchParams.get('branch')?.startsWith('neq.')
          ? []
          : fixtures.handoffs.filter((row) => !url.searchParams.has('bookings.status') || row.bookings?.status === url.searchParams.get('bookings.status')?.replace(/^eq\./, ''))
        await route.fulfill({ json: rows })
        return
      }
      if (fixtures && url.pathname.endsWith('/rest/v1/booking_contacts')) {
        await route.fulfill({ json: fixtures.bookingContacts })
        return
      }
      if (url.pathname.includes('/rest/v1/customers')) {
        const row = profile?.role === 'customer' ? {
          id,
          full_name: 'Playwright Customer',
          email,
          phone: '09180000000',
          role: 'customer',
          is_archived: false,
        } : null
        await route.fulfill({
          json: row ? (request.headers()['accept']?.includes('vnd.pgrst.object') ? row : [row]) : [],
          headers: { 'content-range': row ? '0-0/1' : '*/0' },
        })
        return
      }
      if (url.pathname.includes('/rest/v1/')) {
        await route.fulfill({ json: [] })
        return
      }
      if (url.pathname.includes('/rest/v1/rpc/')) {
        await route.fulfill({ json: [] })
        return
      }
      await route.fulfill({ json: {} })
    })

    // First-party and third-party write endpoints are blocked in this suite.
    await page.route('**/api/**', async (route) => {
      const request = route.request()
      const requestPath = new URL(request.url()).pathname
      calls.push({ method: request.method(), path: requestPath })
      if (scenario === 'customer-booking' && request.method() === 'POST' && requestPath === '/api/public-book') {
        fixtureWrites.push({ action: 'public-book', payload: request.postDataJSON() })
        await route.fulfill({ json: { ok: true, booking_id: 'booking-customer-fixture' } })
        return
      }
      if (scenario === 'pos-checkout' && request.method() === 'POST' && requestPath === '/api/notify-pos') {
        fixtureWrites.push({ action: 'notify-pos', payload: request.postDataJSON() })
        await route.fulfill({ json: { ok: true } })
        return
      }
      if (scenario === 'pos-checkout' && request.method() === 'POST' && requestPath === '/api/notify-booking') {
        fixtureWrites.push({ action: 'notify-booking', payload: request.postDataJSON() })
        await route.fulfill({ json: { ok: true } })
        return
      }
      if (customerPortalState && requestPath === '/api/customer-portal' && request.method() === 'GET') {
        await route.fulfill({ json: customerPortalState })
        return
      }
      if (customerPortalState && requestPath === '/api/customer-portal' && request.method() === 'POST') {
        const payload = request.postDataJSON()
        fixtureWrites.push({ action: payload.action, payload })
        if (payload.action === 'redeem-accessory') {
          customerPortalState.rewards.redemptions.unshift({
            id: 'pickup-rewards-fixture', status: 'pending', branch_slug: payload.branch_slug,
            points_spent: 100, size_key: '', expires_at: new Date(Date.now() + 10 * 86400000).toISOString(),
            pickup_code: 'HK-1A2B3C4D', products: { name: 'Microfiber Cloth' },
          })
          await route.fulfill({ json: { id: 'pickup-rewards-fixture' } })
          return
        }
        if (payload.action === 'claim-birthday') {
          customerPortalState.birthday.perk = { code: 'BDAY-REWARDS', expires_at: new Date(Date.now() + 7 * 86400000).toISOString() }
          await route.fulfill({ json: { ok: true } })
          return
        }
        if (payload.action === 'check-voucher' && payload.code === 'SAVE10') {
          await route.fulfill({ json: { ok: true, voucher: {
            code: 'SAVE10', title: 'Service discount', discount_kind: 'percentage', discount_percent: 10,
            rules_text: 'Valid on eligible services.', applies_to: 'any', max_uses: 20, uses_count: 0,
          } } })
          return
        }
        await route.fulfill({ status: 400, json: { error: 'Fixture action is not available.' } })
        return
      }
      if (request.method() === 'POST' && requestPath === '/api/points-shop') {
        const body = request.postDataJSON()
        if (body?.action === 'list') {
          await route.fulfill({ json: { redemptions: [] } })
          return
        }
      }
      if (scenarioState && request.method() === 'POST' && ['/api/notify-booking', '/api/notify-ops-event'].includes(requestPath)) {
        await route.fulfill({ json: { ok: true } })
        return
      }
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
        writeCalls.push({ method: request.method(), path: requestPath })
        await route.fulfill({ status: 409, json: { error: 'Writes are disabled in isolated browser audit' } })
        return
      }
      await route.fulfill({ json: [] })
    })

    // Playwright fixture lifecycle callback; this is not a React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use({ calls, writeCalls, fixtureWrites })
  },
})

export { expect }
