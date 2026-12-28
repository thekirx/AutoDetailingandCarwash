// Detailing board (/operations/bookings) as the floor sees it (Team Lead, Branch Admin).
import { expect } from '@playwright/test'

const SEARCH = 'Search name, phone, plate, branch…'

export class DetailingBoardPage {
  constructor(page) {
    this.page = page
  }

  async open() {
    await this.page.goto('/operations/bookings', { waitUntil: 'domcontentloaded' })
    await expect(this.page.getByRole('button', { name: /^Maintenance:? \d/ })).toBeVisible({ timeout: 30_000 })
  }

  /** Maintenance card → search the plate → "Car arrived · Start intake" → confirm "Check in". */
  async arriveForMaintenance(plate) {
    await this.page.getByRole('button', { name: /^Maintenance:? \d/ }).click()
    await this.page.getByPlaceholder(SEARCH).fill(plate)
    const card = this.page.locator('article.bk-floor-maint', { hasText: plate }).first()
    await expect(card).toBeVisible({ timeout: 30_000 })
    await card.getByRole('button', { name: 'Car arrived · Start intake' }).click()
    const confirm = this.page.getByRole('alertdialog').or(this.page.getByRole('dialog')).filter({ hasText: `Check in ${plate}` })
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Check in' }).click()
    await expect(confirm).toBeHidden({ timeout: 30_000 })
  }

  /** Opens a booking by its link (`?open=<id>`) and cancels it with "Others" + reason. */
  async cancelBooking(bookingId, reason) {
    await this.page.goto(`/operations/bookings?open=${bookingId}`, { waitUntil: 'domcontentloaded' })
    const cancel = this.page.getByRole('button', { name: 'Cancel booking' })
    await expect(cancel).toBeVisible({ timeout: 30_000 })
    // The window names the booked service; a raw id (e.g. 44444444-…) means it is not in the list.
    await expect(this.page.getByRole('dialog').getByText(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)).toHaveCount(0)
    await cancel.click()
    const confirm = this.page.getByRole('dialog', { name: 'Cancel booking' })
    await expect(confirm).toBeVisible()
    await confirm.getByLabel('Others').check()
    await confirm.getByLabel('Reason').fill(reason)
    await confirm.getByRole('button', { name: 'Cancel ticket' }).click()
    await expect(confirm).toBeHidden({ timeout: 30_000 })
  }
}
