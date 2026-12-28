// Page Object: Customers & CRM (src/pages/CrmPage.jsx + crm/CustomerProfileDialog.jsx).
import { expect } from '@playwright/test'

export class CrmPage {
  constructor(page) { this.page = page }

  async open() {
    await this.page.goto('/operations/crm', { waitUntil: 'domcontentloaded' })
    await expect(this.page.getByRole('heading', { name: 'Customer Users & CRM' })).toBeVisible({ timeout: 30_000 })
  }

  /** Searches the directory and opens the customer's profile ("View <name>"). */
  async openCustomer(query, fullName) {
    await this.page.getByRole('textbox', { name: 'Search customer accounts' }).fill(query)
    const view = this.page.getByRole('button', { name: `View ${fullName}` }).first()
    await expect(view).toBeVisible({ timeout: 30_000 })
    await view.click()
    this.profile = this.page.getByRole('dialog').filter({ has: this.page.getByRole('tab', { name: /^Vehicles/ }) })
    await expect(this.profile).toBeVisible()
  }

  async vehiclesTab() {
    await this.profile.getByRole('tab', { name: /^Vehicles/ }).click()
    return this.profile.getByRole('tabpanel')
  }

  /** Adds a car to the open customer through the profile's "Add vehicle" form. Make/model are optional there. */
  async addVehicle({ plate, color }) {
    const panel = await this.vehiclesTab()
    await panel.getByRole('button', { name: 'Add vehicle' }).click()
    const form = this.page.getByRole('dialog', { name: 'Add vehicle' })
    await expect(form).toBeVisible()
    await form.locator('div:has(> label:text-is("Plate / sticker")) input').fill(plate)
    if (color) await form.locator('div:has(> label:text-is("Color")) input').fill(color)
    await form.getByRole('button', { name: 'Add vehicle' }).click()
    const ok = this.page.getByText('Vehicle added')
    const err = this.page.locator('[data-sonner-toast][data-type="error"]')
    await expect(ok.or(err).first()).toBeVisible({ timeout: 30_000 })
    if (await err.count()) throw new Error(`Add vehicle refused: ${await err.first().innerText()}`)
  }
}
