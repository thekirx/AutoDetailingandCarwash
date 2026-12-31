// The staff notification bell and its history dialog: read/unread, delete one, clear read, and "only my own rows" (D-128).
// Mock backend only: the delete policy is proven on production by a rolled-back transaction, not by this screen test.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const staff = (role, id) => ({ id: 'system-' + id, email: id + '@fixture.example.invalid', role, full_name: 'Fixture ' + id, branch_slug: null, permission_grants: {} })
const now = Date.now()
const seed = () => [
  { id: 'n-new', kind: 'system', title: 'Ready for payment', body: 'DB4135 to POS at Batangas', url: '/operations/pos', read_at: null, created_at: new Date(now - 5 * 60_000).toISOString() },
  { id: 'n-void', kind: 'system', title: 'A Branch Admin asked to void a sale', body: 'bacoor · 500.00', url: '/operations/finance?tab=approvals', read_at: null, created_at: new Date(now - 90 * 60_000).toISOString() },
  { id: 'n-old', kind: 'sheet_submitted', title: 'Daily Sheet submitted', body: 'Bacoor sent today’s sheet.', url: '/operations/finance?tab=sheets', read_at: new Date(now - 3_600_000).toISOString(), created_at: new Date(now - 26 * 3_600_000).toISOString() },
]

test.describe('Staff notification inbox @journey', () => {
  test.use({ profile: staff(ROLES.SUPER_ADMIN, 'boss') })

  /** A small in-memory user_notifications table behind the REST route. */
  async function mountInbox(page) {
    const state = { rows: seed(), requests: [] }
    await page.route('**/rest/v1/user_notifications*', (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const method = req.method()
      const idEq = url.searchParams.get('id')?.replace('eq.', '')
      state.requests.push({ method, id: idEq, userFilter: url.searchParams.get('user_id'), readFilter: url.searchParams.get('read_at') })
      const unread = state.rows.filter((r) => !r.read_at).length
      if (method === 'HEAD') return route.fulfill({ status: 200, headers: { 'content-range': `*/${unread}` }, body: '' })
      if (method === 'GET') return route.fulfill({ json: [...state.rows].sort((a, b) => b.created_at.localeCompare(a.created_at)) })
      if (method === 'PATCH') {
        const body = req.postDataJSON()
        state.rows = state.rows.map((r) => (r.id === idEq ? { ...r, read_at: body.read_at } : r))
        return route.fulfill({ status: 204, body: '' })
      }
      if (method === 'DELETE') {
        const gone = idEq ? state.rows.filter((r) => r.id === idEq) : state.rows.filter((r) => r.read_at)
        state.rows = state.rows.filter((r) => !gone.includes(r))
        return route.fulfill({ json: gone.map((r) => ({ id: r.id })) })
      }
      return route.fallback()
    })
    return state
  }

  test('marks one unread again, deletes one, and every fetch names the signed-in user', async ({ page, backend }) => {
    const inbox = await mountInbox(page)
    await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: 'Notifications, 2 unread' }).first()
    await expect(bell).toBeVisible({ timeout: 30_000 })
    await bell.click()

    const panel = page.getByRole('dialog', { name: 'Notifications' })
    await expect(panel.getByText('2 unread')).toBeVisible()
    // Unread rows say so in words as well as colour.
    await expect(panel.getByRole('list').getByText('Unread', { exact: true })).toHaveCount(2)

    // The read row can be turned back into an unread one.
    await panel.getByRole('button', { name: 'Mark as unread: Daily Sheet submitted' }).click()
    await expect(panel.getByText('3 unread')).toBeVisible()
    await expect.poll(() => inbox.rows.find((r) => r.id === 'n-old').read_at).toBeNull()

    // Delete removes that one row, and only it.
    await panel.getByRole('button', { name: 'Delete: A Branch Admin asked to void a sale' }).click()
    await expect(panel.getByText('A Branch Admin asked to void a sale')).toHaveCount(0)
    expect(inbox.rows.map((r) => r.id).sort()).toEqual(['n-new', 'n-old'])

    // Every read of the table asked for this user's rows only.
    const reads = inbox.requests.filter((r) => r.method === 'GET' || r.method === 'HEAD')
    expect(reads.length).toBeGreaterThan(0)
    for (const r of reads) expect(r.userFilter, 'GET/HEAD carries a user_id filter').toMatch(/^eq\./)
    expect(backend.writeCalls.filter((w) => !/user_notifications/.test(w.path))).toEqual([])
  })

  test('the history dialog filters unread, and "Clear read" deletes read rows only after a confirm', async ({ page, backend }) => {
    expect(backend, 'signed in').toBeTruthy()
    const inbox = await mountInbox(page)
    await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: 'Notifications, 2 unread' }).first()
    await expect(bell).toBeVisible({ timeout: 30_000 })
    await bell.click()
    await page.getByRole('button', { name: 'See all history' }).click()

    const dialog = page.getByRole('dialog', { name: 'All notifications' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'Today' })).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'Yesterday' })).toBeVisible()

    await dialog.getByRole('tab', { name: /Unread/ }).click()
    await expect(dialog.getByText('Daily Sheet submitted')).toHaveCount(0)
    await expect(dialog.getByText('Ready for payment')).toBeVisible()
    await dialog.getByRole('tab', { name: 'All' }).click()

    // Nothing is deleted until it is confirmed, and keeping stops it.
    await dialog.getByRole('button', { name: 'Clear read' }).click()
    await expect(dialog.getByText(/Delete 1 read notification\?/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Keep' }).click()
    expect(inbox.rows).toHaveLength(3)

    await dialog.getByRole('button', { name: 'Clear read' }).click()
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect.poll(() => inbox.rows.map((r) => r.id).sort()).toEqual(['n-new', 'n-void'])
    await expect(dialog.getByText('Daily Sheet submitted')).toHaveCount(0)
    await expect(dialog.getByText('Ready for payment')).toBeVisible()
  })

  test('Escape closes the panel and returns focus to the bell', async ({ page, backend }) => {
    expect(backend, 'signed in').toBeTruthy()
    await mountInbox(page)
    await page.goto('/operations/finance', { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: /^Notifications/ }).first()
    await expect(bell).toBeVisible({ timeout: 30_000 })
    await bell.click()
    await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Notifications' })).toHaveCount(0)
    await expect(bell).toBeFocused()
  })
})
