// Page Object: Team Lead carwash queue (OperationsPages.jsx NewQueueTicketPage + QueueTicketEditor.jsx).
// Labels and messages are the ones the Team Lead reads; when the screen changes, only this file changes.
import { expect } from '@playwright/test'

const PLATE_INPUT = 'ABC 1234 · CS 123456 · TMP 1234'

export class QueuePage {
  constructor(page) { this.page = page }

  async dismissInstallPrompt() {
    const p = this.page.getByRole('button', { name: /Not now|Got it/ })
    await p.waitFor({ state: 'visible', timeout: 3_000 }).then(() => p.click()).catch(() => {})
  }

  async openBoard() {
    await this.page.goto('/operations/queue', { waitUntil: 'domcontentloaded' })
    await expect(this.page.getByRole('heading', { name: 'Carwash queue' })).toBeVisible({ timeout: 30_000 })
    await this.dismissInstallPrompt()
  }

  /**
   * New car: plate → (existing customer found) → first service offered → review → Create Queue Ticket.
   * Returns the service name picked. Expects an existing vehicle, so the customer (and their phone) is reused.
   */
  async intakeExisting(plate, { service: want } = {}) {
    await this.page.goto('/operations/queue/new', { waitUntil: 'domcontentloaded' })
    await expect(this.page.getByRole('heading', { name: 'Add vehicle to queue' })).toBeVisible({ timeout: 30_000 })
    await this.dismissInstallPrompt()
    await this.page.getByPlaceholder(PLATE_INPUT).fill(plate)
    await expect(this.page.getByText('Existing customer found')).toBeVisible({ timeout: 20_000 })
    await this.page.getByRole('button', { name: 'Next' }).click()
    const option = want ? this.page.getByRole('option').filter({ has: this.page.getByText(want, { exact: true }) }).first() : this.page.getByRole('option').first()
    await expect(option).toBeVisible({ timeout: 20_000 })
    const service = ((await option.innerText()).split('\n')[0] || '').trim()
    await option.click()
    await expect(this.page.getByText('1 picked')).toBeVisible()
    await this.page.getByRole('button', { name: 'Next' }).click()
    await expect(this.page.getByText(plate.replace(/^([A-Z]+)(\d+)$/, '$1 $2')).or(this.page.getByText(plate)).first()).toBeVisible()
    await this.page.getByRole('button', { name: 'Create Queue Ticket' }).click()
    await expect(this.page).toHaveURL(/\/operations\/queue(?:\?|$)/, { timeout: 15_000 })
    // The new ticket opens by itself (D-044); close it to return to the board.
    const opened = this.page.getByRole('dialog', { name: 'Edit queue ticket' })
    await expect(opened).toBeVisible({ timeout: 15_000 })
    await this.page.keyboard.press('Escape')
    return service
  }

  /** Opens a ticket the way the app links to one (`/operations/queue?open=<id>`, used after intake and by alerts). */
  async openTicket(bookingId) {
    await this.page.goto(`/operations/queue?open=${bookingId}`, { waitUntil: 'domcontentloaded' })
    const dialog = this.page.getByRole('dialog', { name: 'Edit queue ticket' })
    await expect(dialog).toBeVisible({ timeout: 30_000 })
    await this.dismissInstallPrompt()
    await expect(dialog.getByText(/Step \d|Waiting|In progress|Final check|Redo|payment/i).first()).toBeVisible({ timeout: 30_000 })
    return dialog
  }

  /** Cancel ticket → "Others" → reason → confirm. The app keeps the ticket (no delete) with the reason. */
  async cancelTicket(dialog, reason) {
    await this.openActionsStep(dialog)
    // Team Lead: Cancel lives in the folded "More actions" section of the ticket.
    // Wait for either the button or the folded section: counting at once raced the dialog drawing (25 Dec flake).
    const more = dialog.locator('details.queue-ticket-team-lead-more')
    const cancel = dialog.getByRole('button', { name: 'Cancel ticket' })
    await expect(cancel.or(more.locator('summary')).first()).toBeVisible()
    if (!(await cancel.isVisible()) && !(await more.evaluate((d) => d.open))) await more.locator('summary').click()
    await cancel.click()
    const confirm = this.page.getByRole('dialog', { name: 'Cancel ticket' })
    await expect(confirm).toBeVisible()
    await confirm.getByLabel('Others').check()
    await confirm.getByLabel('Reason').fill(reason)
    await confirm.getByRole('button', { name: 'Cancel ticket' }).click()
    await expect(confirm).toBeHidden({ timeout: 30_000 })
  }

  /** Waiting ticket → tick the clocked-in crew → start → final check → send to payment. */
  async washAndSendToPayment(dialog, crewName) {
    await dialog.getByLabel(new RegExp(crewName)).check()
    await dialog.getByRole('button', { name: 'Assign crew and start service' }).click()
    await expect(dialog.getByText(`Assigned: ${crewName}`)).toBeVisible({ timeout: 30_000 })
    await dialog.getByRole('button', { name: 'Move to final check' }).click()
    await dialog.getByRole('button', { name: 'Send to payment' }).click()
    await expect(dialog.getByText('Waiting for payment')).toBeVisible({ timeout: 30_000 })
  }

  /** "Move ticket to an earlier step" (Team Lead / Owner): the reason goes to the audit log. */
  async moveBack(dialog, targetLabel, reason) {
    await this.openActionsStep(dialog)
    const adv = dialog.locator('details').filter({ hasText: 'Move ticket to an earlier step' })
    if (await adv.count() && !(await adv.evaluate((d) => d.open))) await adv.locator('summary').click()
    await dialog.getByRole('button', { name: new RegExp(`(Move )?[Bb]ack to ${targetLabel}`) }).first().click()
    const prompt = this.page.getByRole('dialog', { name: `Move ticket back to ${targetLabel}` })
    await expect(prompt).toBeVisible()
    await prompt.getByLabel('Override reason').fill(reason)
    await prompt.getByRole('button', { name: 'Confirm override' }).click()
    await expect(prompt).toBeHidden({ timeout: 30_000 })
  }

  /** Owner / admin window is a 3-step wizard; status actions live on step 3. The Team Lead window has no wizard. */
  async openActionsStep(dialog) {
    const step = dialog.getByRole('button', { name: 'Status & next step' })
    if (await step.count()) await step.click()
  }
}
