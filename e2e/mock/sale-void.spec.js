// D-036 Void sale in the browser (mock backend; the database side is proven by scripts/qa/prove-sale-void.mjs).
//   1. Branch Admin, POS -> Today: each paid sale has "Ask to void"; a reason under 5 letters keeps the button off;
//      sending calls request_sale_void with the sale and reason, and the row then shows "Void asked".
//   2. Owner, Finance -> Approvals: the waiting void shows its reason; "Approve void" calls decide_sale_void and
//      says what was undone; "Reject" sends p_approve false.
//   3. Owner, POS -> Today: the button says "Void sale" (no approval step).
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const staff = (role, id, extra = {}) => ({
  id: `system-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `Fixture ${id}`, branch_slug: null, permission_grants: {}, ...extra,
})
const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const PENDING = {
  id: 'svr-1', sale_id: 'ds-a', branch: 'bacoor', reason: 'Charged twice by mistake', status: 'pending',
  requested_at: `${TODAY}T09:30:00+08:00`, requested_by: 'system-admin',
  sales: { total_minor: 50_000, payment_method: 'cash', occurred_at: `${TODAY}T09:15:00+08:00`, customers: { full_name: 'Fixture Customer' } },
}

/** The push the app asks for after the database wrote the bell (D-109). */
async function capturePushes(page) {
  const pushes = []
  await page.route('**/api/notify-ops-event', (route) => {
    pushes.push(route.request().postDataJSON())
    return route.fulfill({ json: { ok: true } })
  })
  return pushes
}

async function serveRequests(page, rows) {
  await page.route('**/rest/v1/sale_void_requests*', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: rows() }) : route.fallback(),
  )
}

test.describe('Void sale: Branch Admin asks from POS Today @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.ADMIN, 'admin', { branch_slug: 'bacoor' }), scenario: 'daily-sheet-day' })

  test('asks with a reason and the sale then shows "Void asked"', async ({ page, backend }) => {
    let asked = null
    const pushes = await capturePushes(page)
    await serveRequests(page, () => (asked ? [{ id: 'svr-new', sale_id: asked.p_sale_id, status: 'pending', reason: asked.p_reason }] : []))
    await page.route('**/rest/v1/rpc/request_sale_void', (route) => {
      asked = route.request().postDataJSON()
      return route.fulfill({ json: { request_id: 'svr-new', status: 'pending' } })
    })

    await page.goto('/operations/pos?tab=dashboard', { waitUntil: 'domcontentloaded' })
    const list = page.getByRole('list', { name: 'Today’s paid sales' })
    await expect(list).toBeVisible({ timeout: 30_000 })
    // Five paid sales; the refunded one is not offered.
    await expect(list.getByRole('listitem')).toHaveCount(5)
    const row = list.locator('[data-sale-id="ds-a"]')
    await row.getByRole('button', { name: 'Ask to void' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Ask to void this sale')).toBeVisible()
    const send = dialog.getByRole('button', { name: 'Ask to void' })
    await dialog.getByLabel('Reason').fill('oops')
    await expect(send).toBeDisabled()
    await dialog.getByLabel('Reason').fill('Charged twice by mistake')
    await send.click()

    await expect.poll(() => asked).toEqual({ p_sale_id: 'ds-a', p_reason: 'Charged twice by mistake' })
    await expect(page.getByText('Void asked. The Owner or an assistant owner will approve it.')).toBeVisible()
    await expect(row.getByText('Void asked · waiting for approval')).toBeVisible()
    await expect(row.getByRole('button', { name: 'Ask to void' })).toHaveCount(0)
    await expect.poll(() => pushes, { message: "the approvers' phones are told (D-109)" }).toEqual([{ event: 'sale_void_requested', id: 'svr-new' }])
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Void sale: Owner approves or rejects in Finance -> Approvals @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss') })

  test('approve says what was undone; reject sends p_approve false', async ({ page, backend }) => {
    let pending = true
    const decisions = []
    const pushes = await capturePushes(page)
    await serveRequests(page, () => (pending ? [PENDING] : []))
    await page.route('**/rest/v1/rpc/decide_sale_void', (route) => {
      const body = route.request().postDataJSON()
      decisions.push(body)
      pending = false
      return route.fulfill({
        json: { request_id: body.p_request_id, status: body.p_approve ? 'approved' : 'rejected', reversed: body.p_approve ? { points_removed: 5, tickets_reopened: 1 } : null },
      })
    })

    await page.goto('/operations/finance?tab=approvals', { waitUntil: 'domcontentloaded' })
    const waiting = page.getByRole('list', { name: 'Sale voids waiting' })
    await expect(waiting).toBeVisible({ timeout: 30_000 })
    await expect(waiting.getByText('Reason: Charged twice by mistake')).toBeVisible()
    await waiting.getByRole('button', { name: 'Approve void' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Approve void' }).click()
    await expect(page.getByText(/Sale voided\. 5 points removed, 1 car back to For payment\./)).toBeVisible()
    expect(decisions[0]).toMatchObject({ p_request_id: 'svr-1', p_approve: true })
    await expect(page.getByText('No sale void is waiting.')).toBeVisible()

    pending = true
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('list', { name: 'Sale voids waiting' }).getByRole('button', { name: 'Reject' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Note (optional)').fill('The sale was right')
    await dialog.getByRole('button', { name: 'Reject void' }).click()
    await expect(page.getByText('Void rejected. The sale stays in the books.')).toBeVisible()
    expect(decisions[1]).toMatchObject({ p_request_id: 'svr-1', p_approve: false, p_note: 'The sale was right' })
    await expect.poll(() => pushes, { message: "the Branch Admin's phone is told each answer (D-109)" }).toEqual([{ event: 'sale_void_decided', id: 'svr-1' }, { event: 'sale_void_decided', id: 'svr-1' }])
    expect(backend.writeCalls).toEqual([])
  })
})

test.describe('Void sale: the Owner voids directly from POS Today @journey @desktop-only', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss', { branch_slug: 'bacoor' }), scenario: 'daily-sheet-day' })

  test('the button says "Void sale" and the answer says what was undone', async ({ page, backend }) => {
    await serveRequests(page, () => [])
    await page.route('**/rest/v1/rpc/request_sale_void', (route) =>
      route.fulfill({ json: { request_id: 'svr-x', status: 'approved', reversed: { stock_returned: 1 } } }),
    )
    await page.route('**/rest/v1/branches*', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: [{ id: 'br-bacoor', slug: 'bacoor', name: 'Bacoor', is_active: true, is_archived: false, sort_order: 1 }] })
        : route.fallback(),
    )
    await page.goto('/operations/pos?tab=dashboard', { waitUntil: 'domcontentloaded' })
    const row = page.getByRole('list', { name: 'Today’s paid sales' }).locator('[data-sale-id="ds-b"]')
    await expect(row).toBeVisible({ timeout: 30_000 })
    await row.getByRole('button', { name: 'Void sale' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Reason').fill('Wrong price rung up')
    await dialog.getByRole('button', { name: 'Void sale' }).click()
    await expect(page.getByText('Sale voided. 1 item back in stock.')).toBeVisible()
    expect(backend.writeCalls).toEqual([])
  })
})
