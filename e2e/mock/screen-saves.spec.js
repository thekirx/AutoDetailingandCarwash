// B-006 The screens' half of the save buttons whose database half is proven by scripts/prove-flow-contracts.mjs (K26).
// Each test opens the real screen on the mocked backend, presses the button, and checks the exact call it sends.
// Anything else the screen tries to write is refused by the mock and fails the test (backend.writeCalls).
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const staff = (role, id, extra = {}) => ({
  id: `system-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `Fixture ${id}`, branch_slug: null, permission_grants: {}, ...extra,
})

/** Record every call to these database functions and answer each with `reply(name, body)`. */
async function recordRpcs(page, names, reply = () => ({})) {
  const sent = []
  for (const name of names) {
    await page.route(`**/rest/v1/rpc/${name}`, (route) => {
      const body = route.request().postDataJSON()
      sent.push({ name, body })
      return route.fulfill({ json: reply(name, body) })
    })
  }
  return sent
}

/** Serve GET rows for a table; other methods fall through to the mock (which refuses writes). */
async function serveTable(page, table, rows) {
  await page.route(new RegExp(`/rest/v1/${table}(\\?|$)`), (route) => {
    const request = route.request()
    if (request.method() !== 'GET') return route.fallback()
    const one = request.headers()['accept']?.includes('vnd.pgrst.object')
    return route.fulfill({ json: one ? rows()[0] ?? null : rows() })
  })
}

// ---------------------------------------------------------------- Branches (Owner)
const IMUS = {
  id: 'branch-imus', slug: 'imus', name: 'Imus', code: 'IMS', address: 'Imus, Cavite', latitude: 14.43, longitude: 120.94,
  coming_soon: false, is_active: true, is_archived: false, google_review_url: '',
}

async function branchesScreen(page) {
  let rows = [IMUS]
  await serveTable(page, 'branches', () => rows)
  await serveTable(page, 'branch_operating_hours', () => [])
  // The form saves the weekly hours as plain rows (delete the old week, insert the new one).
  const hourWrites = []
  await page.route(/\/rest\/v1\/branch_operating_hours(\?|$)/, (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fallback()
    hourWrites.push(request.method())
    return route.fulfill({ status: request.method() === 'DELETE' ? 204 : 201, body: '' })
  })
  return { hourWrites, setRows: (next) => { rows = next } }
}

test.describe('Branches: the Owner opens, edits and archives a branch @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss') })

  test('"Create branch" sends create_branch as coming soon, then the review link', async ({ page, backend }) => {
    const screen = await branchesScreen(page)
    const sent = await recordRpcs(page, ['create_branch', 'set_branch_google_review_url'], (name) => (name === 'create_branch' ? 'zz-e2e' : null))
    await page.goto('/operations/branches', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Imus', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'New branch' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name').fill('ZZ Fixture')
    await dialog.getByLabel('Code').fill('ZZF')
    await dialog.getByLabel('Slug').fill('zz-e2e')
    await dialog.getByRole('radio', { name: /Coming soon/ }).check()
    await dialog.getByLabel('Google review link').fill('https://g.page/r/fixture/review')
    await dialog.getByRole('button', { name: 'Create branch' }).click()

    await expect.poll(() => sent.map((c) => c.name)).toEqual(['create_branch', 'set_branch_google_review_url'])
    expect(sent[0].body).toMatchObject({ input_name: 'ZZ Fixture', input_slug: 'zz-e2e', input_code: 'ZZF', input_coming_soon: true, input_is_active: false })
    expect(sent[1].body).toEqual({ input_slug: 'zz-e2e', input_url: 'https://g.page/r/fixture/review' })
    await expect(page.getByText('Branch announced as coming soon')).toBeVisible()
    expect(screen.hourWrites.length, 'the new branch gets its weekly hours').toBeGreaterThan(0)
    expect(backend.writeCalls).toEqual([])
  })

  test('"Save changes" sends update_branch for the branch being edited', async ({ page, backend }) => {
    await branchesScreen(page)
    const sent = await recordRpcs(page, ['update_branch', 'set_branch_google_review_url'], () => null)
    await page.goto('/operations/branches', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Imus', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Edit' }).filter({ visible: true }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name').fill('Imus Cavite')
    await dialog.getByLabel('Google review link').fill('https://g.page/r/imus/review')
    await dialog.getByRole('button', { name: 'Save changes' }).click()

    await expect.poll(() => sent.map((c) => c.name)).toEqual(['update_branch', 'set_branch_google_review_url'])
    expect(sent[0].body).toMatchObject({ input_branch_slug: 'imus', input_name: 'Imus Cavite', input_code: 'IMS', input_is_active: true, input_coming_soon: false })
    expect(sent[1].body).toEqual({ input_slug: 'imus', input_url: 'https://g.page/r/imus/review' })
    await expect(page.getByText('Branch updated')).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })

  test('"Archive" asks first, then sends archive_branch for that branch only', async ({ page, backend }) => {
    const screen = await branchesScreen(page)
    const sent = await recordRpcs(page, ['archive_branch'], () => {
      screen.setRows([{ ...IMUS, is_active: false, is_archived: true }])
      return null
    })
    await page.goto('/operations/branches', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Imus', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'More actions for Imus' }).filter({ visible: true }).first().click()
    await page.getByRole('menuitem', { name: 'Archive' }).click()
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(confirm.getByText('Archive branch imus?')).toBeVisible()
    expect(sent, 'nothing is sent before the Owner confirms').toEqual([])
    await confirm.getByRole('button', { name: 'Archive' }).click()

    await expect.poll(() => sent).toEqual([{ name: 'archive_branch', body: { input_branch_slug: 'imus' } }])
    await expect(page.getByText('Branch archived')).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })

  // B-017: a status change used to apply the moment it was picked from the menu.
  test('"Deactivate" asks first; Cancel sends nothing and Confirm sends update_branch as off', async ({ page, backend }) => {
    await branchesScreen(page)
    const sent = await recordRpcs(page, ['update_branch'], () => null)
    await page.goto('/operations/branches', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Imus', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'More actions for Imus' }).filter({ visible: true }).first().click()
    await page.getByRole('menuitem', { name: 'Deactivate' }).click()
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(confirm.getByText('Deactivate Imus?')).toBeVisible()
    await expect(confirm).toContainText('can no longer make a booking')
    expect(sent, 'nothing is sent before the Owner confirms').toEqual([])
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(confirm).toBeHidden()
    expect(sent).toEqual([])

    await page.getByRole('button', { name: 'More actions for Imus' }).filter({ visible: true }).first().click()
    await page.getByRole('menuitem', { name: 'Deactivate' }).click()
    await confirm.getByRole('button', { name: 'Deactivate' }).click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0].body).toMatchObject({ input_branch_slug: 'imus', input_is_active: false, input_coming_soon: false })
    expect(backend.writeCalls).toEqual([])
  })

  test('the launch checklist shows the real map pin and crew count', async ({ page, backend }) => {
    await branchesScreen(page)
    await page.route('**/rest/v1/staff_profiles*', async (route) => {
      const request = route.request()
      if (/branch_slug=eq\.imus/.test(request.url()) && /is_active=eq\.true/.test(request.url())) {
        return route.fulfill({ status: 200, headers: { 'content-range': '0-2/3', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }, json: [] })
      }
      return route.fallback()
    })
    await page.goto('/operations/branches', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Imus', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'More actions for Imus' }).filter({ visible: true }).first().click()
    await page.getByRole('menuitem', { name: 'Setup links' }).click()
    const guide = page.getByRole('dialog')
    await expect(guide).toContainText('Map pin')
    await expect(guide).toContainText('The location is saved')
    await expect(guide).toContainText('3 active people are assigned here')
    expect(backend.writeCalls).toEqual([])
  })
})

// ---------------------------------------------------------------- Inventory (Branch Admin asks, Owner moves)
const SOAP = { id: 'prod-soap', name: 'Fixture Car Soap', sku: 'SOAP-1', category: 'merch', tags: [], usage_kind: 'resellable', stock_category: 'merchandise', material_role: null, show_in_pos: true, is_active: true, points_price: null }
const OP_BRANCHES = [{ slug: 'bacoor', name: 'Bacoor' }, { slug: 'batangas', name: 'Batangas' }]

async function inventoryScreen(page, stockAt) {
  await serveTable(page, 'branches', () => OP_BRANCHES)
  await serveTable(page, 'products', () => [SOAP])
  await page.route(/\/rest\/v1\/product_branch_stock(\?|$)/, (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const branch = new URL(route.request().url()).searchParams.get('branch_slug')?.replace(/^eq\./, '')
    return route.fulfill({ json: branch === stockAt ? [{ product_id: SOAP.id, qty: 5, size_key: '' }] : [] })
  })
}

test.describe('Inventory: a Branch Admin asks for a restock @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.ADMIN, 'admin', { branch_slug: 'batangas' }) })

  test('"Request Restock" sends request_restock for the admin\'s branch and amount', async ({ page, backend }) => {
    await inventoryScreen(page, 'batangas')
    const sent = await recordRpcs(page, ['request_restock'], () => ({ id: 'restock-1' }))
    await page.goto('/operations/inventory', { waitUntil: 'domcontentloaded' })
    const row = page.getByRole('row').filter({ hasText: SOAP.name })
    await expect(row).toBeVisible({ timeout: 30_000 })

    await row.getByPlaceholder('+ qty').fill('2')
    await row.getByRole('button', { name: 'Request Restock' }).click()

    await expect.poll(() => sent).toEqual([{ name: 'request_restock', body: { p_product: SOAP.id, p_branch: 'batangas', p_qty: 2 } }])
    await expect(page.getByText(/Restock request for 2 Fixture Car Soap submitted/)).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Inventory: the Owner moves stock between branches @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss') })

  test('"Move" sends transfer_branch_stock from this branch to the one picked', async ({ page, backend }) => {
    await inventoryScreen(page, 'bacoor')
    const sent = await recordRpcs(page, ['transfer_branch_stock'], () => null)
    await page.goto('/operations/inventory?tab=recon', { waitUntil: 'domcontentloaded' })
    await page.getByRole('tab', { name: 'Restock' }).click({ timeout: 30_000 })
    const row = page.getByRole('row').filter({ hasText: SOAP.name })
    await expect(row).toBeVisible({ timeout: 30_000 })

    await row.getByPlaceholder('+ qty').fill('1')
    await row.getByLabel(`Move ${SOAP.name} to another branch`).selectOption('batangas')
    await row.getByRole('button', { name: 'Move', exact: true }).click()

    await expect.poll(() => sent).toEqual([{ name: 'transfer_branch_stock', body: { p_product: SOAP.id, p_from: 'bacoor', p_to: 'batangas', p_qty: 1 } }])
    await expect(page.getByText('Moved 1 of Fixture Car Soap')).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })
})

// ---------------------------------------------------------------- Expense report (Owner submits, then approves)
const REPORT = { id: 'er-1', branch: 'batangas', period_start: '2026-12-01', period_end: '2026-12-31', status: 'draft', title: 'Fixture December supplies', review_note: null,
  expense_report_lines: [{ id: 'erl-1', category_id: 'cat-1', amount_minor: 120_000, notes: 'Towels', expense_id: null }] }

test.describe('Expense report: submitted, then approved @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss') })

  test('"Submit" sends submit_expense_report; "Approve" then sends review_expense_report', async ({ page, backend }) => {
    let status = 'draft'
    await serveTable(page, 'expense_reports', () => [{ ...REPORT, status }])
    const sent = await recordRpcs(page, ['submit_expense_report', 'review_expense_report'], (name) => {
      status = name === 'submit_expense_report' ? 'submitted' : 'approved'
      return null
    })
    await page.goto('/operations/finance?tab=expense-reports', { waitUntil: 'domcontentloaded' })
    const item = page.getByRole('listitem').filter({ hasText: REPORT.title })
    await expect(item).toBeVisible({ timeout: 30_000 })

    await item.getByRole('button', { name: 'Submit', exact: true }).click()
    await expect.poll(() => sent).toEqual([{ name: 'submit_expense_report', body: { payload: { id: 'er-1' } } }])
    await expect(page.getByText('Report submitted — expenses pending approval')).toBeVisible()

    await item.getByRole('button', { name: 'Approve · pending payment' }).click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]).toEqual({ name: 'review_expense_report', body: { payload: { id: 'er-1', action: 'approve', review_note: null } } })
    await expect(item.getByText('approved', { exact: true })).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })
})

// ---------------------------------------------------------------- My Tasks (crew acknowledges, then completes)
test.describe('My Tasks: crew acknowledges and completes a car @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.STAFF, 'crew', { branch_slug: 'batangas' }) })

  test('"Acknowledge" then "Mark done" send the two assignment calls for that car', async ({ page, backend }) => {
    let status = 'pending'
    const job = () => ({ id: 'qa-1', booking_id: 'bk-1', task_name: 'Queue service', task_notes: null, status, started_at: null, completed_at: null, released_at: null,
      created_at: new Date().toISOString(), bookings: { vehicle_plate: 'FIX 123', branch: 'batangas', status: 'in_progress', queue_number: 7, notes: null } })
    await serveTable(page, 'queue_assignments', () => (status === 'released' ? [] : [job()]))
    const sent = await recordRpcs(page, ['acknowledge_queue_assignment', 'complete_queue_assignment'], (name) => {
      status = name === 'acknowledge_queue_assignment' ? 'active' : 'released'
      return { id: 'qa-1', status }
    })
    await page.goto('/operations/my-tasks', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText(/FIX 123/).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Acknowledge' }).click()
    await expect.poll(() => sent).toEqual([{ name: 'acknowledge_queue_assignment', body: { p_assignment_id: 'qa-1' } }])
    await page.getByRole('button', { name: 'Mark done' }).click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]).toEqual({ name: 'complete_queue_assignment', body: { p_assignment_id: 'qa-1' } })
    await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(0)
    expect(backend.writeCalls).toEqual([])
  })
})

// ---------------------------------------------------------------- POS: the Branch Admin names the ticket's customer
const WALK_IN_HANDOFF = {
  id: 'handoff-walkin', booking_id: 'booking-pos-fixture', branch: 'bacoor', status: 'pending', amount_minor: 25000,
  created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  bookings: {
    id: 'booking-pos-fixture', customer_id: null, customer_name: 'Walk-in · QA 1001', customer_phone: '', customer_email: null,
    vehicle_plate: 'QA 1001', vehicle_make: 'Honda', vehicle_model: 'City', vehicle_type: 'medium', service_id: 'service-ticket-wash',
    final_price_minor: 25000, price_minor: 25000, status: 'for_payment', queue_number: 1001, visit_group_id: null, promo_voucher_id: null, promo_discount_minor: 0,
    services: { id: 'service-ticket-wash', name: 'Basic Wash', slug: 'basic-wash', pay_category: 'wash', price_minor: 25000, included_service_ids: [] },
  },
}

test.describe('POS: a walk-in ticket gets its customer before the charge @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.ADMIN, 'admin', { branch_slug: 'bacoor' }), scenario: 'pos-checkout' })

  test('"Save customer" sends assign_queue_ticket_customer, then the sale completes on that ticket', async ({ page, backend }) => {
    const order = []
    await page.route(/\/rest\/v1\/pos_handoffs(\?|$)/, (route) =>
      route.request().method() === 'GET' ? route.fulfill({ json: [WALK_IN_HANDOFF] }) : route.fallback())
    const provisions = []
    await page.route('**/api/provision-customer', (route) => {
      const body = route.request().postDataJSON()
      if (body.lookup_only) return route.fulfill({ json: { found: false } })
      provisions.push(body)
      order.push('provision-customer')
      return route.fulfill({ json: { customer_id: 'customer-new', full_name: 'Fixture Buyer', phone: '09171234567' } })
    })
    const sent = await recordRpcs(page, ['assign_queue_ticket_customer'], () => {
      order.push('assign_queue_ticket_customer')
      return { ok: true }
    })
    await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
    const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
    if (await installDialog.isVisible().catch(() => false)) await installDialog.getByRole('button', { name: 'Not now' }).click()
    await page.getByRole('button').filter({ hasText: 'QA 1001' }).first().click({ timeout: 30_000 })
    await expect(page.getByText('Ticket Q-1001')).toBeVisible()

    await page.getByLabel('Mobile number').filter({ visible: true }).first().fill('0917 123 4567')
    await page.getByLabel('First name').filter({ visible: true }).first().fill('Fixture')
    await page.getByLabel('Last name').filter({ visible: true }).first().fill('Buyer')
    await page.getByRole('button', { name: 'Save customer' }).click()
    await expect.poll(() => order, { message: String(JSON.stringify(backend.writeCalls)) }).toEqual(['provision-customer', 'assign_queue_ticket_customer'])

    await page.getByLabel('Cash received').fill('250')
    const charge = page.locator('button:visible').filter({ hasText: /^Charge/ }).last()
    await expect(charge).toBeEnabled({ timeout: 10_000 })
    await charge.click()
    await expect(page.getByText(/Ticket paid · ₱250(?:\.00)?/)).toBeVisible({ timeout: 10_000 })
    expect(provisions[0]).toMatchObject({ customer_first_name: 'Fixture', customer_last_name: 'Buyer', customer_phone: '0917 123 4567' })
    expect(sent).toEqual([{ name: 'assign_queue_ticket_customer', body: { p_booking_id: 'booking-pos-fixture', p_customer_id: 'customer-new' } }])
    expect(order, 'the ticket is moved onto the customer before the money is taken').toEqual(['provision-customer', 'assign_queue_ticket_customer'])
    const sale = backend.fixtureWrites.find(({ action }) => action === 'complete_pos_sale')?.payload
    expect(sale?.payload).toMatchObject({ booking_id: 'booking-pos-fixture', status: 'paid' })
    expect(backend.writeCalls).toEqual([])
  })
})

// ---------------------------------------------------------------- POS: the Owner uses a customer's refer-a-friend reward
// The POS hides this from Branch Admins (PosPage referralOn: !branchAdmin), so the Owner rings it up here.
test.describe('POS: a refer-a-friend reward is used and claimed with the sale @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss', { branch_slug: 'bacoor' }), scenario: 'pos-checkout' })

  test('"Use on" lowers the price, and the paid sale sends claim_referral_reward for that reward', async ({ page, backend }) => {
    await page.route(/\/rest\/v1\/referral_program_settings(\?|$)/, (route) =>
      route.fulfill({ json: { id: 1, enabled: true, reward_label: '₱50 off', reward_kind: 'amount_off', reward_value: 5000, validity_days: 60, yearly_cap: 5 } }))
    await page.route(/\/rest\/v1\/services(\?|$)/, (route) =>
      new URL(route.request().url()).searchParams.has('referral_eligible') ? route.fulfill({ json: [{ id: 'service-wash-wax-package' }] }) : route.fallback())
    await serveTable(page, 'customer_referral_rewards', () => [{ id: 'reward-1', role: 'friend', expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString() }])
    const notices = []
    await page.route('**/api/referral', (route) => { notices.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } }) })
    const sent = await recordRpcs(page, ['claim_referral_reward'], () => ({ ok: true }))

    await page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
    const installDialog = page.getByRole('dialog', { name: 'Install Hakum on this device' })
    if (await installDialog.isVisible().catch(() => false)) await installDialog.getByRole('button', { name: 'Not now' }).click()
    await page.getByRole('button').filter({ hasText: 'QA 1001' }).first().click({ timeout: 30_000 })
    await expect(page.getByText('Ticket Q-1001')).toBeVisible()
    const browseCatalogue = page.getByRole('button', { name: 'Browse catalogue' })
    if (await browseCatalogue.isVisible().catch(() => false)) await browseCatalogue.click()
    await page.getByRole('button', { name: 'Add Wash + Wax Package' }).click()

    await page.getByRole('button', { name: 'Use on Wash + Wax Package' }).click()
    await expect(page.getByText('₱50 refer-a-friend reward applied')).toBeVisible()
    await page.getByLabel('Cash received').fill('295')
    const charge = page.locator('button:visible').filter({ hasText: /^Charge/ }).last()
    await expect(charge).toHaveText(/₱295/)
    await charge.click()

    await expect.poll(() => sent).toEqual([{ name: 'claim_referral_reward', body: { p_customer_id: 'customer-pos-fixture', p_reward_id: 'reward-1', p_sale_id: 'sale-pos-checkout-fixture' } }])
    const sale = backend.fixtureWrites.find(({ action }) => action === 'complete_pos_sale')?.payload
    expect(sale?.payload?.lines?.find((l) => l.service_id === 'service-wash-wax-package')).toMatchObject({ unit_price_minor: 4500 })
    expect(backend.writeCalls).toEqual([])
  })
})
