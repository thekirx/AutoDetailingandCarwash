// Page Object: Employees → Create employee account (src/pages/PeopleManagePage.jsx).
// Journeys call these methods; when the screen changes, only this file changes.
import { expect } from '@playwright/test'

export class StaffAdminPage {
  constructor(page) { this.page = page }

  async open() {
    await this.page.goto('/operations/employees', { waitUntil: 'domcontentloaded' })
    await expect(this.page.getByRole('button', { name: /add employee|create employee|new employee/i }).first()).toBeVisible({ timeout: 20_000 })
  }

  async openCreate() {
    this.dialog = this.page.getByRole('dialog', { name: 'Create employee account' })
    // The header button only opens the dialog once the employee list below it has loaded; retry until it does.
    await expect(async () => {
      if (!(await this.dialog.isVisible())) await this.page.getByRole('button', { name: /add employee|create employee|new employee/i }).last().click()
      await expect(this.dialog).toBeVisible({ timeout: 3_000 })
    }).toPass({ timeout: 30_000 })
  }

  /** Fills and submits the form. Leaves the temporary password empty: the server makes a random one. */
  async create({ fullName, email, roleOption, branchName }) {
    const d = this.dialog
    await d.getByLabel('Full name').fill(fullName)
    await d.getByLabel('Email').fill(email)
    // Role and Branch are select menus without a linked label; find them by their position under the label text.
    await d.locator('div:has(> label:text-is("Role")) [role=combobox]').click()
    await this.page.getByRole('option', { name: roleOption }).click()
    const single = d.locator('div:has(> label:text-is("Branch")) [role=combobox]')
    const multi = d.locator('div:has(> label:text-is("Branches (multi)"))')
    if (await single.count()) {
      await single.click()
      await this.page.getByRole('option', { name: branchName }).click()
    } else if (await multi.count()) {
      // The form pre-ticks a default branch and keeps ticks between creations: leave exactly one ticked.
      const boxes = multi.getByRole('checkbox')
      for (let i = 0; i < await boxes.count(); i++) if (await boxes.nth(i).isChecked()) await boxes.nth(i).uncheck()
      await multi.getByLabel(branchName).check()
      await expect(multi.getByRole('checkbox', { checked: true })).toHaveCount(1)
    }
    await d.getByRole('button', { name: 'Create account' }).click()
  }

  /** Waits for the app's own answer: the success toast, or fails with the error toast's text. */
  async expectCreated() {
    const ok = this.page.getByText('Employee account created')
    const toastError = this.page.locator('[data-sonner-toast][data-type="error"]')
    await expect(ok.or(toastError).first()).toBeVisible({ timeout: 30_000 })
    if (await toastError.count()) throw new Error(`Create employee account refused: ${await toastError.first().innerText()}`)
    await expect(this.dialog).toBeHidden()
  }
}
