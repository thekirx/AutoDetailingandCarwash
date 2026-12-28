// I15: a signed-in customer signs up for an event through the event's own form.
// Account → Events shows the upcoming event with "Register now" → /f/:slug (the event's attached Planning form)
// → fill the form, agree to the terms, Submit → one POST /api/public-inquiry carrying that form's slug, the
// answers and the customer's own session → the thank-you screen. Mock backend; this test serves the event and
// the form, and answers the submit itself, so nothing leaves the machine.
import { test, expect } from '../fixtures/mockBackend.js'

const customer = { id: 'system-customer-events', email: 'events.fixture@example.invalid', role: 'customer' }
const FORM = { id: 'form-fixture-meet', name: 'Hakum Car Meet sign-up', slug: 'hakum-car-meet-signup', kind: 'signup', public_enabled: true, status: 'published' }
const EVENT = {
  id: 'event-fixture-meet', title: 'Hakum Car Meet', slug: 'hakum-car-meet', description: 'Bring your ride.', branch: 'bacoor',
  starts_at: new Date(Date.now() + 7 * 86400e3).toISOString(), ends_at: null, is_date_tba: false, banner_url: null,
  content_blocks: [], form_id: FORM.id, ops_forms: FORM,
}
const PUBLIC_FORM = {
  ...FORM, description: 'Reserve your slot.', settings: {},
  fields: [
    { key: 'name', label: 'Full name', type: 'text', required: true },
    { key: 'plate', label: 'Plate number', type: 'text', required: true },
  ],
}

test.describe('Customer signs up for an event through its form (I15) @journey', () => {
  test.use({ profile: customer })

  test('Events → Register now → fill the form → one submit with the form slug, then thank you', async ({ page, backend }) => {
    expect(backend).toBeTruthy() // the backend fixture is what signs the browser in
    const submits = []
    await page.route('**/rest/v1/events*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [EVENT] }) : route.fallback()))
    await page.route('**/rest/v1/ops_forms*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [FORM] }) : route.fallback()))
    await page.route('**/rest/v1/rpc/get_public_ops_form*', (route) => route.fulfill({ json: PUBLIC_FORM }))
    await page.route('**/api/public-inquiry', async (route) => {
      submits.push({ body: route.request().postDataJSON(), auth: route.request().headers().authorization || '' })
      await route.fulfill({ json: { ok: true, id: 'submission-fixture-1', formKind: 'signup' } })
    })

    await page.goto('/account/events', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText(EVENT.title).first()).toBeVisible({ timeout: 30_000 })
    await page.getByRole('link', { name: 'Register now' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/f/${FORM.slug}$`))

    await page.getByLabel('Full name *').fill('Fixture Driver')
    await page.getByLabel('Plate number *').fill('QA 1501')
    await page.locator('#ops-form-legal').check()
    await page.waitForTimeout(2100) // the form's anti-bot guard refuses a submit in under 2 s
    await page.getByRole('button', { name: 'Submit' }).click()

    await expect(page.getByText('Thank you').first()).toBeVisible({ timeout: 10_000 })
    expect(submits).toHaveLength(1)
    const [{ body, auth }] = submits
    expect(body.kind).toBe('ops_form')
    expect(body.slug).toBe(FORM.slug)
    expect(body.payload).toEqual({ name: 'Fixture Driver', plate: 'QA 1501' })
    expect(body.respondent_label).toBe('Fixture Driver')
    expect(body.honeypot).toBe('')
    expect(auth, 'sent with the customer session, so the answer is tied to their account').toMatch(/^Bearer \S+/)
  })
})
