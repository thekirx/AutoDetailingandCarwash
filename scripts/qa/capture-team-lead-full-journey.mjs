import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('C:/Users/jcuad/AppData/Local/hermes/hermes-agent/node_modules/playwright')
const baseUrl = process.env.TEAM_LEAD_QUEUE_QA_URL || 'http://127.0.0.1:4173'
const outDir = 'e2e-evidence/team-lead-full-journey-2026-12-18'
mkdirSync(outDir, { recursive: true })
const uid = '00000000-0000-4000-8000-000000000001'
const crewId = '00000000-0000-4000-8000-000000000011'
const now = new Date().toISOString()
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const bookingId = '00000000-0000-4000-8000-000000000101'
let currentStatus = 'waiting'
const mockedWrites = []
const createdBookingLines = []
const staff = [{ id: crewId, full_name: 'Jun Dela Cruz', role: 'staff', branch_slug: 'bacoor', is_active: true }]
const services = [
  { id: 'svc-wash', name: 'Basic Wash', slug: 'basic-wash', price_minor: 25000, duration_minutes: 30, pay_category: 'wash', parent_service_id: null, service_size_prices: [] },
  { id: 'svc-wax', name: 'Wash + Wax', slug: 'wash-wax', price_minor: 35000, duration_minutes: 45, pay_category: 'wash', parent_service_id: null, service_size_prices: [] },
]
const bookings = [{
  booking_id: bookingId, visit_group_id: 'visit-101', branch: 'bacoor', status: 'waiting', queue_date: today,
  created_at: now, waiting_at: now, queue_number: '001', vehicle_plate: 'TST 1024', vehicle_make: 'Honda',
  vehicle_model: 'City', customer_name: '', service_id: 'svc-wash', service_name: 'Basic Wash',
  service_names: ['Basic Wash', 'Wash + Wax'], linked_booking_ids: [bookingId, '00000000-0000-4000-8000-000000000102'],
  vehicle_type: 'medium', service_pay_category: 'wash', pay_category: 'wash', final_price_minor: 60000,
  assigned_staff_name: 'Jun Dela Cruz', assigned_staff_id: crewId, notes: 'Please check rear seat',
}]
const jwtPayload = Buffer.from(JSON.stringify({ sub: uid, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
const session = {
  access_token: `eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.${jwtPayload}.fixture`, refresh_token: 'local-fixture', token_type: 'bearer',
  expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: uid, aud: 'authenticated', role: 'authenticated', email: 'tl.fixture@example.invalid', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: now },
}
const storageKey = 'sb-lybxhpzzqqyqswvuwpxv-auth-token'
const profile = { id: uid, full_name: 'Alex Team Lead', role: 'team_lead', branch_slug: 'bacoor', phone: null, is_active: true, is_archived: false, permission_grants: {}, attendance_enabled: true, geofence_enabled: false, employment_type: 'full_time', custom_role_key: null, date_of_birth: null, date_of_birth_locked_at: null }
function json(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'cache-control': 'no-store' } })
}
function fixture(url) {
  const parsed = new URL(url)
  const table = parsed.pathname.split('/').pop()
  const params = parsed.searchParams
  if (table === 'staff_profiles') return params.get('id')?.includes(uid) ? [profile] : staff
  if (table === 'staff_branch_assignments') return [{ branch_slug: 'bacoor' }]
  if (table === 'staff_role_overrides') return []
  if (table === 'staff_attendance') return [{ staff_id: crewId, branch_slug: 'bacoor', attendance_date: today, status: 'present', checked_in_at: now }]
  if (table === 'vehicle_catalog') return [
    { make: 'Honda', model: 'City', vehicle_type: 'medium', is_active: true },
    { make: 'Toyota', model: 'Vios', vehicle_type: 'medium', is_active: true },
  ]
  if (table === 'vehicle_sizes') return [
    { slug: 'small', label: 'Small', display_order: 1, is_active: true },
    { slug: 'medium', label: 'Medium', display_order: 2, is_active: true },
    { slug: 'large', label: 'Large', display_order: 3, is_active: true },
  ]
  if (table === 'services') return services
  if (table === 'operations_queue_board') {
    const status = params.get('status')
    const row = { ...bookings[0], status: currentStatus, [`${currentStatus}_at`]: now }
    return status ? [row].filter((item) => status.includes(item.status)) : [row]
  }
  if (table === 'queue_assignments') return [{ id: 'assign-101', booking_id: bookingId, staff_id: crewId, status: 'active', started_at: now }]
  if (table === 'bookings') return []
  if (table === 'busy_staff_view' || table === 'queue_events' || table === 'pos_handoffs' || table === 'customers' || table === 'app_settings' || table === 'branches') return []
  return []
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await context.addInitScript(({ key, value }) => {
  localStorage.setItem(key, JSON.stringify(value))
  localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
}, { key: storageKey, value: session })
const page = await context.newPage()
const calls = []
await page.route('**/rest/v1/**', async (route) => {
  calls.push({ method: route.request().method(), url: route.request().url() })
  const table = new URL(route.request().url()).pathname.split('/').pop()
  if (route.request().method() === 'POST') {
    const payload = route.request().postDataJSON()
    mockedWrites.push({ table, payload })
    if (table === 'vehicles') return json(route, { id: 'vehicle-fixture-101' })
    if (table === 'bookings') {
      createdBookingLines.push(payload)
      const index = createdBookingLines.length
      return json(route, { id: index === 1 ? bookingId : `00000000-0000-4000-8000-${String(100 + index).padStart(12, '0')}`, queue_number: index === 1 ? '002' : payload.queue_number || '002' })
    }
    return json(route, {})
  }
  await json(route, fixture(route.request().url()))
})
await page.route('**/auth/v1/**', async (route) => json(route, session.user))
await page.route('**/api/**', async (route) => json(route, { ok: true, rows: [], bookings: [] }))

try {
  const journey = { fixture: 'synthetic local responses only; no Supabase database reads/writes', mobileViewport: '390 × 844 CSS px', steps: [] }
  await page.goto(`${baseUrl}/operations/queue/new`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Add vehicle to queue' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(500)
  await page.locator('.hakum-new-ticket').screenshot({ path: `${outDir}/01-vehicle-details.png` })
  journey.steps.push({ screen: 'Vehicle details', fields: await page.locator('input.floor-control').evaluateAll((els) => els.map((el) => ({ placeholder: el.placeholder, value: el.value }))) })

  const plate = page.locator('input[placeholder^="ABC 1234"]')
  await plate.fill('TST 1024')
  await page.getByRole('combobox', { name: 'Vehicle brand' }).fill('Honda')
  await page.getByRole('combobox', { name: 'Vehicle model' }).fill('City')
  await page.getByRole('textbox', { name: 'Color' }).fill('Silver')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: /2 · Services & price/ }).waitFor({ state: 'visible' })
  await page.getByRole('option', { name: /Basic Wash/ }).click()
  await page.getByRole('option', { name: /Wash \+ Wax/ }).click()
  await page.locator('.hakum-new-ticket').screenshot({ path: `${outDir}/02-select-services-and-packages.png` })
  journey.steps.push({ screen: 'Services and price', selectedServices: await page.locator('[aria-label="Selected services"] .floor-chip-selected').allTextContents(), finalPrice: await page.locator('input[type="number"]').last().inputValue() })

  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: /3 · Review & create/ }).waitFor({ state: 'visible' })
  await page.locator('.hakum-new-ticket').screenshot({ path: `${outDir}/03-review-before-create.png` })
  journey.steps.push({ screen: 'Review and create', reviewRows: await page.locator('.ntw-review-row').allTextContents() })

  await page.getByRole('button', { name: 'Create Queue Ticket' }).click()
  await page.waitForURL(/\/operations\/queue\?open=/, { timeout: 20000 })
  assert.equal(createdBookingLines.length, 2, 'one booking line should be created for each of the two selected services')
  assert.equal(new Set(createdBookingLines.map((line) => line.visit_group_id)).size, 1, 'multi-service lines should share one visit group')
  assert.deepEqual(createdBookingLines.map((line) => line.final_price_minor), [25000, 35000], 'service prices should add to the ₱600 visit total')
  journey.steps.push({ screen: 'Create ticket', bookingLines: createdBookingLines.length, sharedVisitGroup: true, linePricesMinor: createdBookingLines.map((line) => line.final_price_minor) })

  const statusStages = [
    ['waiting', '04-waiting-and-crew-assignment.png', 'Waiting · choose an available crew member and start'],
    ['in_progress', '05-in-progress-next-step.png', 'In progress · move the car to final check'],
    ['final_checking', '06-final-check-send-to-payment.png', 'Final check · send the approved car to payment'],
    ['for_payment', '07-for-payment-pos-handoff.png', 'For payment · Branch Admin completes payment at POS'],
  ]
  for (const [status, screenshot, label] of statusStages) {
    currentStatus = status
    await page.goto(`${baseUrl}/operations/queue/${bookingId}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(350)
    const ticket = page.locator('.queue-ticket-editor-page')
    await ticket.waitFor({ state: 'visible', timeout: 20000 })
    await ticket.screenshot({ path: `${outDir}/${screenshot}` })
    journey.steps.push({ screen: label, visible: await ticket.innerText() })
  }

  assert.ok(calls.every((call) => ['GET', 'HEAD', 'POST'].includes(call.method)), 'all requests should stay within mocked fixture methods')
  writeFileSync(`${outDir}/journey.json`, JSON.stringify(journey, null, 2))
  writeFileSync(`${outDir}/README.md`, `# Team Lead full journey screenshots\n\nMobile viewport: ${journey.mobileViewport}.\n\nCaptured from the local production build using synthetic local API fixtures. The create action was intercepted: it mocked a vehicle and two booking-line responses, confirmed both lines share one visit group and their prices total ₱600, then continued with synthetic ticket status fixtures. No live Supabase reads or writes were made. This verifies the local UI/request contract, not a live UAT transaction.\n\n1. Vehicle details\n2. Service and package selection\n3. Review before ticket creation\n4. Waiting and crew assignment\n5. In progress\n6. Final check\n7. For payment and POS handoff\n\nThe Branch Admin / Super Admin completes checkout in POS. Team Lead queue actions stop at Send to payment.\n`)
  console.log(JSON.stringify({ output: outDir, journey: journey.steps.map((step) => step.screen), networkRequests: calls.length, mockedDatabaseWrites: mockedWrites.length, bookingLines: createdBookingLines.length }, null, 2))
} finally {
  await context.close()
  await browser.close()
}
