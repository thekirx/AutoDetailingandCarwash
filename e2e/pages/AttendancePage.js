// Page Object: Attendance register (src/pages/crew/CrewAttendancePanels.jsx). A Branch Admin corrects a row with
// Override (saved with source "admin" and who marked it); a Team Lead cannot. Labels are the ones staff read.
import { expect } from '@playwright/test'

export class AttendancePage {
  constructor(page) { this.page = page }

  async openRegister(name) {
    await this.page.goto(`/operations/attendance?q=${encodeURIComponent(name)}`, { waitUntil: 'domcontentloaded' })
    const p = this.page.getByRole('button', { name: /Not now|Got it/ })
    await p.waitFor({ state: 'visible', timeout: 3_000 }).then(() => p.click()).catch(() => {})
    // Employees → Attendance & Register hub: the correctable register is its own tab.
    await this.page.getByRole('tab', { name: 'Register' }).click()
    await expect(this.page.getByRole('heading', { name: 'Attendance register' })).toBeVisible({ timeout: 30_000 })
    await this.page.getByRole('button', { name: 'daily', exact: true }).click()
    await this.page.locator('#att-search').fill(name)
  }

  /** Override → "Clocked in" (time in = now) or "Absent" → Save override. */
  async override(name, mode) {
    const row = this.page.getByRole('row').filter({ hasText: name })
    await expect(row).toHaveCount(1, { timeout: 30_000 })
    await row.getByRole('button', { name: 'Override' }).click()
    const dialog = this.page.getByRole('dialog', { name: 'Override attendance' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: mode, exact: true }).click()
    await dialog.getByRole('button', { name: 'Save override' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })
  }
}
