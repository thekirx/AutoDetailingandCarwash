// Page Object: POS (src/pages/PosPage.jsx). Branch Admin charges a ticket the floor sent to payment.
import { expect } from '@playwright/test'

export class PosPage {
  constructor(page) { this.page = page }

  async open() {
    await this.page.goto('/operations/pos', { waitUntil: 'domcontentloaded' })
    const install = this.page.getByRole('dialog', { name: 'Install Hakum on this device' })
    if (await install.isVisible().catch(() => false)) await install.getByRole('button', { name: 'Not now' }).click()
    await expect(this.page.getByRole('heading', { name: 'Waiting to pay' })).toBeVisible({ timeout: 30_000 })
  }

  /** Picks the waiting ticket for this plate, enters exact cash and charges. Returns the confirmation text. */
  async chargeCash(plateRe, pesos) {
    const ticket = this.page.getByRole('button').filter({ hasText: plateRe })
    await expect(ticket).toHaveCount(1, { timeout: 30_000 })
    await ticket.click()
    await this.page.getByLabel('Cash received').fill(String(pesos))
    const charge = this.page.locator('button:visible').filter({ hasText: /^Charge/ }).last()
    await expect(charge).toBeEnabled()
    await charge.click()
    const done = this.page.getByText(/Ticket paid · ₱/)
    await expect(done).toBeVisible({ timeout: 30_000 })
    return done.innerText()
  }
}
