import { test as base, expect } from '@playwright/test'
import { computeSheetTotals } from '../../src/lib/dailySheet.js'
import { Buffer } from 'node:buffer'
import process from 'node:process'

const supabaseOrigin = '**/*.supabase.co/**'
const READ_ONLY_RPC = new Set([
  'get_public_chatbot_settings',
  'get_public_home_stats',
  'get_public_ops_form', // reads a public form (Complaints, /f/:slug); select only
  'get_public_queue_counts',
  'get_public_queue_floor',
  'get_public_shop_catalog',
  'get_public_service_starting_prices',
  // Staff screens read these on open. Checked 24 Dec: their bodies hold no insert, update or delete.
  'cash_advance_ledger',
  'crew_day_card_snapshot',
  'get_crew_kpi',
  'queue_crew_options',
  'staff_birthdays_month',
])

// Server endpoints take every call as POST; these actions only read (checked in api/*, 24 Dec).
// They still get the 409 below (no fixture data), but they are not counted as writes.
const READ_ONLY_API_ACTIONS = new Set(['list-archived', 'list-form-results', 'search', 'manage-cash-advance:list'])
const apiAction = (body) => { try { const b = JSON.parse(body || '{}'); return b.sub_action ? `${b.action}:${b.sub_action}` : b.action } catch { return undefined } }

// Monthly payroll (F05): office staff are paid by payslip; day crew are not listed (they are paid on the Daily Sheet).
const PAYROLL_SCENARIO = {
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Bacoor', is_active: true, is_archived: false }],
  staff: [
    { id: 'staff-office-ana', full_name: 'Ana Office', role: 'admin', branch_slug: 'bacoor', is_active: true, is_archived: false, monthly_salary_minor: 2000000, permission_grants: {} },
    { id: 'staff-crew-ben', full_name: 'Ben Crew', role: 'staff', branch_slug: 'bacoor', is_active: true, is_archived: false, monthly_salary_minor: 0, permission_grants: {} },
  ],
}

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

const CREW_CLOCK_SCENARIOS = new Set(['crew-clock-in', 'crew-clock-in-blocked'])
const CREW_CLOCK_BRANCH = {
  slug: 'bacoor', name: 'Bacoor', latitude: 14.4591, longitude: 120.957, geofence_radius_m: 50,
  shift_start: '08:00', shift_end: '20:00', is_active: true,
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

const VISIT_BASE = {
  branch: 'bacoor', vehicle_make: 'Toyota', vehicle_model: 'Veloz', vehicle_plate: 'DB4135',
  scheduled_start: new Date().toISOString(), created_at: new Date().toISOString(), kind: 'service',
}
const CUSTOMER_VISIT_SCENARIO = {
  portal: {
    ...CUSTOMER_REWARDS_SCENARIO.portal,
    bookings: [
      { ...VISIT_BASE, id: 'visit-washing', status: 'in_progress', service_name: 'Premium Car Wash', final_price_minor: 50000 },
      { ...VISIT_BASE, id: 'visit-paying', status: 'for_payment', service_name: 'Basic Wash', vehicle_plate: 'ABC1234', final_price_minor: 35000 },
    ],
    history: [
      { ...VISIT_BASE, id: 'visit-done', status: 'completed', service_name: 'Premium Car Wash', vehicle_plate: 'XYZ9876', final_price_minor: 50000 },
    ],
  },
}

// One Bacoor day of paid sales, with the amounts the Daily Sheet must add up (see tests/fullDaySimulation.test.js).
const saleToday = (id, hour, total, method, extra = {}) => ({
  id, branch: 'bacoor', status: 'paid', payment_method: method, total_minor: total, discount_minor: 0,
  cash_minor: null, gcash_minor: null, booking_id: null, bookings: null,
  occurred_at: `${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })}T${String(hour).padStart(2, '0')}:15:00+08:00`,
  sale_line_items: [{ item_type: 'service', line_total_minor: total + (extra.discount_minor || 0), name: 'Premium Car Wash', quantity: 1, services: { name: 'Premium Car Wash', slug: 'premium-wash', pay_category: 'carwash' } }],
  ...extra,
})
const DAILY_SHEET_DAY_SALES = [
  saleToday('ds-a', 9, 50_000, 'cash'),
  saleToday('ds-b', 10, 35_000, 'gcash'),
  saleToday('ds-c', 11, 50_000, 'split', { cash_minor: 20_000, gcash_minor: 30_000 }),
  saleToday('ds-d', 13, 45_000, 'cash', { discount_minor: 5_000 }),
  saleToday('ds-e', 14, 35_000, 'card', { status: 'refunded' }),
  saleToday('ds-f', 15, 1_000_000, 'gcash'),
]

const sheetToday = (submittedBy, submitterName) => ({
  id: 'sheet-fixture-1', branch: 'bacoor', business_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }),
  status: 'submitted', totals: { net_minor: 1_180_000 }, notes: null, review_note: null,
  submitted_at: new Date().toISOString(), submitted_by: submittedBy, reviewed_at: null, reviewed_by: null,
  counted_cash_minor: 115_000, opening_float_minor: 0, staff_profiles: { full_name: submitterName }, daily_sheet_lines: [],
})

// What the server writes for the customer when their car moves (server/notifyBooking.mjs), newest first.
const CUSTOMER_INBOX_ROWS = [
  { id: 'n3', kind: 'booking_status', title: 'Ready for payment', body: 'Your Premium Car Wash visit is ready for payment at the counter.', url: '/account/queue', read_at: null, created_at: new Date(Date.now() - 2 * 60_000).toISOString() },
  { id: 'n2', kind: 'booking_status', title: 'Final checking', body: 'DB4135 (Premium Car Wash) is on final QC.', url: '/account/queue', read_at: null, created_at: new Date(Date.now() - 12 * 60_000).toISOString() },
  { id: 'n1', kind: 'booking_status', title: 'In the queue', body: 'DB4135 is checked in for Premium Car Wash at Hakum Auto Care Bacoor.', url: '/account/queue', read_at: new Date(Date.now() - 20 * 60_000).toISOString(), created_at: new Date(Date.now() - 45 * 60_000).toISOString() },
]

const MANILA_TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
// What the SQL views would return for DAILY_SHEET_DAY_SALES plus one posted expense and one posted salary.
// Hand-computed from the sales above: paid 500 + 350 + 500 + 450 + 10,000 = 11,800.00; the 350 card sale is refunded.
const FINANCE_DAY_TABLES = {
  sales: DAILY_SHEET_DAY_SALES,
  daily_sales_summary: [
    {
      branch: 'bacoor', sale_date: MANILA_TODAY, paid_count: 5, pending_count: 0, transaction_count: 6,
      total_sales_minor: 1_180_000, cash_sales_minor: 115_000, online_sales_minor: 1_065_000, gcash_sales_minor: 1_065_000,
      card_sales_minor: 0, average_ticket_minor: 236_000,
    },
  ],
  finance_daily_pl: [
    { branch: 'bacoor', period_date: MANILA_TODAY, kind: 'income', category: 'POS sales', amount_minor: 1_180_000 },
    { branch: 'bacoor', period_date: MANILA_TODAY, kind: 'expense', category: 'Supplies', amount_minor: 12_500 },
    { branch: 'bacoor', period_date: MANILA_TODAY, kind: 'expense', category: 'Employee Salary and Incentives', amount_minor: 60_000 },
  ],
  finance_daily_line_kind: [
    { branch: 'bacoor', period_date: MANILA_TODAY, line_kind: 'service', amount_minor: 180_000 },
    { branch: 'bacoor', period_date: MANILA_TODAY, line_kind: 'detailing', amount_minor: 1_000_000 },
  ],
  daily_sheets: [
    {
      ...sheetToday('system-admin', 'Fixture admin'),
      status: 'approved',
      reviewed_at: new Date().toISOString(),
      // Same sales + one cash expense (125.00) + one GCash salary (600.00), counted cash = expected, so over/short is 0.
      totals: computeSheetTotals({
        sales: DAILY_SHEET_DAY_SALES,
        lines: [
          { kind: 'expense', amount_minor: 12_500, paid_from: 'cash' },
          { kind: 'salary', amount_minor: 60_000, paid_from: 'gcash' },
        ],
        countedCashMinor: 102_500,
      }),
    },
  ],
  expenses: [],
  expense_categories: [],
  vendors: [],
  branches: [{ id: 'branch-bacoor', slug: 'bacoor', name: 'Hakum Auto Care Bacoor' }],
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
  // The persona (e2e/lib/personas.js) the test acts as; the live fixture signs in with it.
  persona: [null, { option: true }],
  scenario: [null, { option: true }],
  // The one-time "Enable alerts" question (PushToggle autoPrompt) is already answered on a test device, so it never covers the
  // screen under test. e2e/mock/staff-push-prompt.spec.js sets 'fresh' to see it.
  pushPrompt: ['seen', { option: true }],
  backend: async ({ page, profile, scenario, pushPrompt }, use) => {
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
    // Supabase names the session key after the first label of the configured URL. Read it from the
    // same env the app is built with so the suite also runs in CI against a placeholder project;
    // locally (no env set) it keeps using the project the app's .env points at.
    const configuredHost = (() => {
      try { return new URL(process.env.VITE_SUPABASE_URL || '').hostname } catch { return '' }
    })()
    const projectRef = configuredHost.split('.')[0] || 'lybxhpzzqqyqswvuwpxv'
    const storageKey = `sb-${projectRef}-auth-token`
    const calls = []
    const writeCalls = []
    const backgroundCalls = []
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
    const payrollState = scenario === 'office-payroll' ? { payslips: [] }
      : scenario === 'office-payslip' ? { payslips: [{
        id: 'payslip-fixture', staff_id: profile?.id, branch: 'bacoor', period_start: '2026-12-01', period_end: '2026-12-15',
        salary_minor: 1000000, incentive_minor: 50000, paid_from: 'gcash', note: 'Fixture cutoff', status: 'sent', signed_name: null, signed_at: null,
        created_at: new Date().toISOString(),
      }] } : null
    const customerPortalState = ['customer-rewards', 'customer-booking'].includes(scenario)
      ? structuredClone(CUSTOMER_REWARDS_SCENARIO.portal)
      : ['customer-visit', 'customer-inbox'].includes(scenario) ? structuredClone(CUSTOMER_VISIT_SCENARIO.portal) : null

    await page.addInitScript(({ storageKey, session, pushPrompt }) => {
      if (session) localStorage.setItem(storageKey, JSON.stringify(session))
      else localStorage.removeItem(storageKey)
      if (pushPrompt === 'seen') localStorage.setItem('hakum-push-prompt-v1', '1')
      // Keep delayed install guidance from covering the workflow under test.
      localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
    }, {
      storageKey,
      pushPrompt,
      session: anonymous ? null : {
        access_token: token,
        refresh_token: 'system-playwright-refresh-token',
        token_type: 'bearer',
        expires_at: now + 3600,
        expires_in: 3600,
        user,
      },
    })

    // Live updates are answered here, like the real Realtime server would (join ok, heartbeat ok, leave ok), so a
    // mocked page never opens a socket to the real project with its fixture sign-in. That socket was refused and
    // retried, which slowed pages that open several channels (found 28 Dec with D-110). No change is ever pushed.
    await page.routeWebSocket(/\.supabase\.co\/realtime\//, (ws) => {
      ws.onMessage((raw) => {
        let msg
        try { msg = JSON.parse(String(raw)) } catch { return }
        const arr = Array.isArray(msg)
        const [joinRef, ref, topic, event, payload] = arr ? msg : [msg.join_ref, msg.ref, msg.topic, msg.event, msg.payload]
        if (!['phx_join', 'heartbeat', 'phx_leave', 'access_token'].includes(event)) return
        const pg = event === 'phx_join' ? (payload?.config?.postgres_changes || []).map((b, i) => ({ ...b, id: i + 1 })) : undefined
        const response = pg ? { postgres_changes: pg } : {}
        const reply = { status: 'ok', response }
        ws.send(JSON.stringify(arr ? [joinRef, ref, topic, 'phx_reply', reply] : { join_ref: joinRef, ref, topic, event: 'phx_reply', payload: reply }))
      })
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
        const prev = scenarioState.ticket
        scenarioState.ticket = { ...prev, ...payload }
        // Like trg_handle_queue_timestamps: the database stamps these on its own clock when the status changes.
        const at = new Date().toISOString()
        const t = scenarioState.ticket
        if (payload.status !== prev.status) {
          if (payload.status === 'in_progress') { t.in_progress_at ||= at; t.actual_start ||= t.in_progress_at }
          if (payload.status === 'for_payment') { t.for_payment_at ||= at; t.actual_end ||= at }
          if (payload.status === 'completed') { t.completed_at ||= at; t.actual_end ||= at }
        }
        // Like PostgREST: a write that asks for rows back (`select=`, as src/lib/checkedWrite.js does) gets the
        // changed rows; otherwise 204 with no body.
        if (url.searchParams.has('select')) await route.fulfill({ status: 200, json: [{ id: t.booking_id }] })
        else await route.fulfill({ status: 204, body: '' })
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
      if ((scenario === 'sheet-review' || scenario === 'sheet-review-own') && method === 'GET' && url.pathname.endsWith('/rest/v1/daily_sheets')) {
        const row = scenario === 'sheet-review-own' ? sheetToday('system-asa', 'Fixture asa') : sheetToday('system-admin', 'Fixture admin')
        const wantsObject = request.headers()['accept']?.includes('vnd.pgrst.object')
        await route.fulfill({ json: wantsObject ? row : [row] })
        return
      }
      if ((scenario === 'sheet-review' || scenario === 'sheet-review-own') && method === 'GET' && url.pathname.endsWith('/rest/v1/sales')) {
        await route.fulfill({ json: DAILY_SHEET_DAY_SALES })
        return
      }
      if ((scenario === 'sheet-review' || scenario === 'sheet-review-own') && method === 'POST' && ['cash_advance_ledger', 'staff_display_names'].includes(rpcName)) {
        await route.fulfill({ json: [] })
        return
      }
      if (scenario === 'customer-inbox' && method === 'GET' && url.pathname.endsWith('/rest/v1/user_notifications')) {
        await route.fulfill({ json: CUSTOMER_INBOX_ROWS })
        return
      }
      if (scenario === 'finance-day' && (method === 'GET' || method === 'HEAD')) {
        const table = url.pathname.split('/rest/v1/')[1]
        const all = FINANCE_DAY_TABLES[table]
        if (all) {
          // Honour simple eq filters (status=eq.approved ...) so a list never shows rows the screen filtered out.
          const rows = all.filter((row) =>
            [...url.searchParams].every(([col, val]) => !val.startsWith('eq.') || !(col in row) || String(row[col]) === val.slice(3)),
          )
          const wantsObject = request.headers()['accept']?.includes('vnd.pgrst.object')
          await route.fulfill(
            method === 'HEAD'
              ? { status: 200, body: '', headers: { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}`, 'access-control-expose-headers': 'content-range' } }
              : {
                  json: wantsObject ? rows[0] ?? null : rows,
                  headers: { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` },
                },
          )
          return
        }
      }
      if (scenario === 'finance-day' && method === 'POST' && ['cash_advance_ledger', 'staff_display_names'].includes(rpcName)) {
        await route.fulfill({ json: [] })
        return
      }
      if (scenario === 'daily-sheet-day' && method === 'POST' && ['cash_advance_ledger', 'staff_display_names'].includes(rpcName)) {
        await route.fulfill({ json: [] })
        return
      }
      if (scenario === 'daily-sheet-day' && method === 'GET' && url.pathname.endsWith('/rest/v1/sales')) {
        await route.fulfill({ json: DAILY_SHEET_DAY_SALES, headers: { 'content-range': `0-${DAILY_SHEET_DAY_SALES.length - 1}/${DAILY_SHEET_DAY_SALES.length}` } })
        return
      }
      // The app's audit trail (write_audit_event: actor = the signed-in user). Recorded, never refused.
      if (method === 'POST' && rpcName === 'write_audit_event') {
        fixtureWrites.push({ action: 'audit', payload: request.postDataJSON() })
        await route.fulfill({ json: 'audit-fixture' })
        return
      }
      if (payrollState) {
        const accept = request.headers()['accept'] || ''
        const many = (rows) => route.fulfill({ json: accept.includes('vnd.pgrst.object') ? rows[0] ?? null : rows })
        if (method === 'GET' && url.pathname.endsWith('/rest/v1/branches')) { await many(PAYROLL_SCENARIO.branches); return }
        if (method === 'GET' && url.pathname.endsWith('/rest/v1/staff_profiles') && url.searchParams.get('id') !== `eq.${profile.id}`) {
          await many(PAYROLL_SCENARIO.staff); return
        }
        if (method === 'GET' && url.pathname.endsWith('/rest/v1/payroll_period_locks')) { await many([]); return }
        if (method === 'GET' && url.pathname.endsWith('/rest/v1/payslips')) {
          const eq = (k) => url.searchParams.get(k)?.replace(/^eq\./, '')
          const rows = payrollState.payslips.filter((r) => (!eq('staff_id') || r.staff_id === eq('staff_id'))
            && (!eq('period_start') || r.period_start === eq('period_start')) && !url.searchParams.get('period_end')?.startsWith('lt.'))
          await many(rows); return
        }
        if (method === 'POST' && rpcName === 'send_payslip') {
          const a = request.postDataJSON()
          fixtureWrites.push({ action: 'send_payslip', payload: a })
          payrollState.payslips.push({ id: `payslip-${payrollState.payslips.length + 1}`, staff_id: a.p_staff, branch: a.p_branch, period_start: a.p_start, period_end: a.p_end,
            salary_minor: a.p_salary, incentive_minor: a.p_incentive, paid_from: a.p_paid_from, note: a.p_note, status: 'sent', signed_name: null, signed_at: null, created_at: new Date().toISOString() })
          await route.fulfill({ json: payrollState.payslips.at(-1).id }); return
        }
        if (method === 'POST' && ['mark_payslip_received', 'sign_payslip'].includes(rpcName)) {
          const a = request.postDataJSON()
          fixtureWrites.push({ action: rpcName, payload: a })
          const slip = payrollState.payslips.find((r) => r.id === a.p_id)
          if (rpcName === 'mark_payslip_received') slip.status = 'received'
          else Object.assign(slip, { status: 'signed', signed_name: a.p_name, signed_at: new Date().toISOString() })
          await route.fulfill({ status: 204, body: '' }); return
        }
      }
      if (CREW_CLOCK_SCENARIOS.has(scenario)) {
        if (method === 'POST' && rpcName === 'geo_clock_in') {
          const payload = request.postDataJSON()
          fixtureWrites.push({ action: 'geo_clock_in', payload })
          if (scenario === 'crew-clock-in-blocked') {
            await route.fulfill({ json: { ok: false, alert_id: 'alert-fixture', reasons: ['mock_location'] } })
          } else {
            await route.fulfill({ json: { ok: true, status: 'present' } })
          }
          return
        }
        if (method === 'POST' && rpcName === 'attendance_staff_directory') {
          await route.fulfill({ json: [] })
          return
        }
        if (method === 'GET' && url.pathname.endsWith('/rest/v1/branches')) {
          const wantsObject = request.headers()['accept']?.includes('vnd.pgrst.object')
          await route.fulfill({ json: wantsObject ? CREW_CLOCK_BRANCH : [CREW_CLOCK_BRANCH] })
          return
        }
      }
      const blockedMutation = !['GET', 'HEAD', 'OPTIONS'].includes(method) && !READ_ONLY_RPC.has(rpcName)
      if (blockedMutation) {
        writeCalls.push({ method, path: url.pathname, query: url.search.slice(0, 160), body: (request.postData() || '').slice(0, 240) })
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
      // The app's own background job: any staff screen asks the server to run due reminders
      // (server-side cooldown and once-per-customer checks). Not a user's write; logged apart.
      if (request.method() === 'POST' && requestPath === '/api/notifications' && new URL(request.url()).searchParams.get('operation') === 'automation-sweep') {
        backgroundCalls.push({ method: 'POST', path: requestPath, operation: 'automation-sweep' })
        await route.fulfill({ json: { ok: true, skipped: true, reason: 'mock', ran: [], results: {} } })
        return
      }
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
        if (!READ_ONLY_API_ACTIONS.has(apiAction(request.postData()))) writeCalls.push({ method: request.method(), path: requestPath, query: new URL(request.url()).search.slice(0, 160), body: (request.postData() || '').slice(0, 240) })
        await route.fulfill({ status: 409, json: { error: 'Writes are disabled in isolated browser audit' } })
        return
      }
      await route.fulfill({ json: [] })
    })

    // Playwright fixture lifecycle callback; this is not a React hook.
     
    await use({ calls, writeCalls, backgroundCalls, fixtureWrites })
  },
})

export { expect }
