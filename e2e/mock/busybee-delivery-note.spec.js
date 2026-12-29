// D-070 on screen: the Owner's BusyBee card shows the balance AND says when the phone network has not confirmed
// the latest texts, so a gateway that accepts but never delivers is not mistaken for a healthy one.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const boss = { id: 'system-boss', email: 'boss@fixture.example.invalid', role: ROLES.SUPER_ADMIN, full_name: 'Fixture Boss', branch_slug: null, permission_grants: {} }

const health = (delivery) => ({
  ok: true, status: 200, configured: true, redacted: false,
  json: { ErrorCode: 0, ErrorDescription: 'Success', Data: [{ PluginType: 'SMS', Credits: 'PHP691.500000' }] },
  delivery,
})

async function openCard(page, delivery) {
  await page.route('**/api/notification-config', async (route) => {
    await route.fulfill({ json: { can_edit: true, provider_health: health(delivery) } })
  })
  await page.goto('/operations/notifications', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Available SMS Balance')).toBeVisible({ timeout: 30_000 })
}

test.describe('BusyBee card', () => {
  test.use({ profile: boss })

  test('shows the balance and warns when the network confirmed none of the latest texts', async ({ page, backend: _backend }) => {
    await openCard(page, { checked: 8, delivered: 0, unconfirmed: 8, failed: 0, pending: 0, noReport: 0, level: 'warn' })
    await expect(page.getByText('₱691.50')).toBeVisible()
    const note = page.getByTestId('sms-delivery-note')
    await expect(note).toContainText('0 of 8 recent texts confirmed by the phone network')
    await expect(note).toContainText('accepted and charged')
  })

  test('is calm when the network confirmed them, and shows nothing when no texts were checked', async ({ page, backend: _backend }) => {
    await openCard(page, { checked: 4, delivered: 4, unconfirmed: 0, failed: 0, pending: 0, noReport: 0, level: 'ok' })
    await expect(page.getByTestId('sms-delivery-note')).toContainText('4 of 4 recent texts confirmed')
    await expect(page.getByTestId('sms-delivery-note')).not.toContainText('has not confirmed')
  })

  test('no note at all when nothing was checked', async ({ page, backend: _backend }) => {
    await openCard(page, { checked: 0, level: 'none' })
    await expect(page.getByTestId('sms-delivery-note')).toHaveCount(0)
  })
})
