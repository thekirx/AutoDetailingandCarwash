import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

/* global document, getComputedStyle, innerHeight, innerWidth */

const require = createRequire(import.meta.url)
const { chromium } = require('C:/Users/jcuad/AppData/Local/hermes/hermes-agent/node_modules/playwright')
const baseUrl = process.env.TEAM_LEAD_QUEUE_QA_URL || 'http://127.0.0.1:4173'
const outDir = 'e2e-evidence/team-lead-queue-2026-12-18'
mkdirSync(outDir, { recursive: true })
const uid = '00000000-0000-4000-8000-000000000001'
const staffA = '00000000-0000-4000-8000-000000000011'
const staffB = '00000000-0000-4000-8000-000000000012'
const now = new Date().toISOString()
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const queueRows = [
  { booking_id: '00000000-0000-4000-8000-000000000101', status: 'waiting', branch: 'bacoor', queue_date: today, created_at: now, waiting_at: now, queue_number: 'Q-001', vehicle_plate: 'TST 1001', vehicle_make: 'Toyota', vehicle_model: 'Vios', customer_name: 'Jamie Cruz', service_name: 'Basic Wash', service_names: ['Basic Wash'], vehicle_type: 'medium', service_pay_category: 'wash', pay_category: 'wash', assigned_staff_name: null, assigned_staff_id: null, notes: '' },
  { booking_id: '00000000-0000-4000-8000-000000000102', status: 'in_progress', branch: 'bacoor', queue_date: today, created_at: now, in_progress_at: now, queue_number: 'Q-002', vehicle_plate: 'TST 1002', vehicle_make: 'Honda', vehicle_model: 'City', customer_name: 'Pat Reyes', service_name: 'Wash + Wax', service_names: ['Wash + Wax'], vehicle_type: 'medium', service_pay_category: 'wash', pay_category: 'wash', assigned_staff_name: null, assigned_staff_id: null, notes: '' },
  { booking_id: '00000000-0000-4000-8000-000000000103', status: 'in_progress', branch: 'bacoor', queue_date: today, created_at: now, in_progress_at: now, queue_number: 'Q-003', vehicle_plate: 'TST 1003', vehicle_make: 'Mitsubishi', vehicle_model: 'Xpander', customer_name: 'Taylor Santos', service_name: 'Wash + Wax', service_names: ['Wash + Wax'], vehicle_type: 'large', service_pay_category: 'wash', pay_category: 'wash', assigned_staff_name: 'Jun Dela Cruz', assigned_staff_id: staffA, notes: '' },
  { booking_id: '00000000-0000-4000-8000-000000000104', status: 'final_checking', branch: 'bacoor', queue_date: today, created_at: now, final_checking_at: now, queue_number: 'Q-004', vehicle_plate: 'TST 1004', vehicle_make: 'Suzuki', vehicle_model: 'Ertiga', customer_name: 'Morgan Lee', service_name: 'Premium Wash', service_names: ['Premium Wash'], vehicle_type: 'large', service_pay_category: 'wash', pay_category: 'wash', assigned_staff_name: 'Mika Ramos', assigned_staff_id: staffB, notes: '' },
]
const staff = [
  { id: staffA, full_name: 'Jun Dela Cruz', role: 'staff', branch_slug: 'bacoor', is_active: true },
  { id: staffB, full_name: 'Mika Ramos', role: 'staff', branch_slug: 'bacoor', is_active: true },
]
const present = staff.map((member) => ({ id: `att-${member.id}`, staff_id: member.id, branch_slug: 'bacoor', attendance_date: today, status: 'present', checked_in_at: now }))
const jwtPayload = Buffer.from(JSON.stringify({ sub: uid, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now()/1000) + 3600 })).toString('base64url')
const session = {
  access_token: `eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.${jwtPayload}.fixture`,
  refresh_token: 'local-fixture', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now()/1000) + 3600,
  user: { id: uid, aud: 'authenticated', role: 'authenticated', email: 'tl.fixture@example.invalid', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: now },
}
const storageKey = 'sb-lybxhpzzqqyqswvuwpxv-auth-token'
const viewports = [
  ['mobile-320', 320, 568], ['mobile-375', 375, 667], ['mobile-393', 393, 852], ['mobile-430', 430, 932],
  ['tablet-768', 768, 1024], ['tablet-1024', 1024, 1366], ['laptop-1280', 1280, 800], ['desktop-1440', 1440, 900], ['wide-1920', 1920, 1080],
  ['mobile-landscape-667x375', 667, 375],
]

function respond(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'cache-control': 'no-store' } })
}
function fixtureFor(url) {
  const table = new URL(url).pathname.split('/').pop()
  const params = new URL(url).searchParams
  if (table === 'staff_profiles') {
    if (params.get('id')?.includes(uid)) return [{ id: uid, full_name: 'Alex Team Lead', role: 'team_lead', branch_slug: 'bacoor', phone: null, is_active: true, is_archived: false, permission_grants: {}, attendance_enabled: true, geofence_enabled: false, employment_type: 'full_time', custom_role_key: null, date_of_birth: null, date_of_birth_locked_at: null, role_definitions: null }]
    return params.get('role')?.includes('staff') ? staff : [...staff, { id: uid, full_name: 'Alex Team Lead', role: 'team_lead', branch_slug: 'bacoor', is_active: true }]
  }
  if (table === 'staff_branch_assignments') return [{ branch_slug: 'bacoor' }]
  if (table === 'staff_role_overrides') return []
  if (table === 'operations_queue_board') {
    const bookingFilter = params.get('booking_id') || ''
    const bookingId = bookingFilter.startsWith('eq.') ? bookingFilter.slice(3) : ''
    return bookingId ? queueRows.filter((row) => row.booking_id === bookingId) : queueRows
  }
  if (table === 'queue_assignments') {
    const bookingFilter = params.get('booking_id') || ''
    const bookingId = bookingFilter.startsWith('eq.') ? bookingFilter.slice(3) : ''
    const assignmentByBooking = {
      '00000000-0000-4000-8000-000000000103': { id: 'assign-103', booking_id: '00000000-0000-4000-8000-000000000103', staff_id: staffA, status: 'active' },
      '00000000-0000-4000-8000-000000000104': { id: 'assign-104', booking_id: '00000000-0000-4000-8000-000000000104', staff_id: staffB, status: 'active' },
    }
    return bookingId && assignmentByBooking[bookingId] ? [assignmentByBooking[bookingId]] : []
  }
  if (table === 'staff_attendance') return present
  if (table === 'busy_staff_view' || table === 'queue_events' || table === 'pos_handoffs' || table === 'customers' || table === 'app_settings' || table === 'services' || table === 'bookings') return []
  return []
}

const browser = await chromium.launch({ headless: true })
const report = { fixture: 'synthetic local responses only; no Supabase database reads/writes', viewports: [], journey: {} }
try {
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 768 ? 2 : 1, isMobile: width < 768, hasTouch: width < 1024 })
    await context.addInitScript(({ key, value }) => {
      localStorage.setItem(key, JSON.stringify(value))
      localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
    }, { key: storageKey, value: session })
    const page = await context.newPage()
    await page.route('**/rest/v1/**', async (route) => respond(route, fixtureFor(route.request().url())))
    await page.route('**/auth/v1/**', async (route) => respond(route, session.user))
    await page.route('**/api/**', async (route) => respond(route, { ok: true, rows: [], bookings: [] }))
    await page.goto(`${baseUrl}/operations/queue`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: /Carwash queue/i }).first().waitFor({ state: 'visible', timeout: 20000 })
    await page.locator('.daylight-car').first().waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(400)
    await page.locator('button').filter({ hasText: 'QA Switch' }).evaluateAll((els) => els.forEach((el) => el.remove()))
    const metrics = await page.evaluate(() => {
      const targets = [...document.querySelectorAll('button,a,input,select,summary,[role="button"]')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
        .map((el) => { const r = el.getBoundingClientRect(); return { tag: el.tagName, text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 50), width: Math.round(r.width), height: Math.round(r.height), fontSize: getComputedStyle(el).fontSize } })
      return {
        viewport: { width: innerWidth, height: innerHeight },
        documentWidth: document.documentElement.scrollWidth,
        overflowPx: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        mainActions: targets.filter((x) => /Start|Final|Send to pay|Redo/i.test(x.text)),
        smallTargets: targets.filter((x) => x.width < 44 || x.height < 44).slice(0, 15),
        queueCards: document.querySelectorAll('.daylight-car').length,
      }
    })
    await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true })
    if (name === 'mobile-375') {
      await page.setViewportSize({ width: 430, height: 932 })
      await page.getByRole('button', { name: /Open ticket TST 1002/ }).click()
      const crewInstruction = page.getByText(/No one is assigned yet\. Choose an available team member/i)
      await crewInstruction.waitFor({ state: 'attached', timeout: 15000 })
      await crewInstruction.scrollIntoViewIfNeeded()
      report.journey.unassignedTicketOpensCrewPicker = await crewInstruction.isVisible()
      report.journey.recoveryCopyVisible = await crewInstruction.isVisible()
      const dialog = page.locator('.queue-ticket-dialog--team-lead')
      report.journey.workAndNextActionOnFirstScreen = await dialog.locator('.queue-ticket-steps button').first().getAttribute('aria-current') === 'step'
      const nextStepPanel = dialog.locator('.queue-ticket-team-lead-actions')
      report.journey.nextStepWaitsUntilCrewIsSaved = await nextStepPanel.count() === 0
      report.journey.lessCommonActionsStartCollapsed = !(await dialog.locator('.queue-ticket-team-lead-more').getAttribute('open'))
      report.journey.redoAndCancelHiddenUntilRequested =
        !(await dialog.getByRole('button', { name: 'Mark as redo' }).isVisible()) &&
        !(await dialog.getByRole('button', { name: 'Cancel ticket' }).isVisible())
      report.journey.priceAdjustmentHiddenFromWork = !(await dialog.getByText('Adjust price (optional)').isVisible())
      report.journey.finalCheckUnavailableWithoutCrew = await dialog.getByRole('button', { name: /Move to final check/i }).count() === 0
      await page.screenshot({ path: `${outDir}/mobile-430-unassigned-ticket-recovery.png` })
      await dialog.locator('.queue-ticket-steps button').nth(1).click()
      report.journey.ticketInfoShowsOptionalPrice = await dialog.getByText('Adjust price (optional)').isVisible()
      await dialog.screenshot({ path: `${outDir}/mobile-430-ticket-info.png` })
      await dialog.locator('.queue-ticket-steps button').first().click()
      assert.equal(report.journey.unassignedTicketOpensCrewPicker, true)
      assert.equal(report.journey.recoveryCopyVisible, true)
      assert.equal(report.journey.workAndNextActionOnFirstScreen, true)
      assert.equal(report.journey.nextStepWaitsUntilCrewIsSaved, true)
      assert.equal(report.journey.lessCommonActionsStartCollapsed, true)
      assert.equal(report.journey.redoAndCancelHiddenUntilRequested, true)
      assert.equal(report.journey.priceAdjustmentHiddenFromWork, true)
      assert.equal(report.journey.ticketInfoShowsOptionalPrice, true)
      assert.equal(report.journey.finalCheckUnavailableWithoutCrew, true)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: /Open ticket TST 1001/ }).click()
      const startAction = page.getByRole('dialog').getByRole('button', { name: /Assign crew and start service/i })
      await startAction.waitFor({ state: 'visible', timeout: 15000 })
      report.journey.waitingCarRequiresCrewSelection = await startAction.isDisabled()
      await page.getByRole('checkbox', { name: /Jun Dela Cruz/i }).check()
      report.journey.startEnabledAfterCrewSelection = await startAction.isEnabled()
      await page.locator('.queue-ticket-dialog--team-lead').screenshot({ path: `${outDir}/mobile-430-assign-crew-and-start.png` })
      assert.equal(report.journey.waitingCarRequiresCrewSelection, true)
      assert.equal(report.journey.startEnabledAfterCrewSelection, true)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: /Open ticket TST 1003/ }).click()
      const assignedCrewDialog = page.locator('.queue-ticket-dialog--team-lead')
      await assignedCrewDialog.getByRole('button', { name: 'Change crew' }).waitFor({ state: 'visible', timeout: 15000 })
      report.journey.assignedCrewIsCompactWithOneChangeAction = await assignedCrewDialog.getByRole('button', { name: 'Change crew' }).isVisible()
      report.journey.finalCheckAppearsAfterCrewIsAssigned = await assignedCrewDialog.getByRole('button', { name: /Move to final check/i }).isEnabled()
      await assignedCrewDialog.screenshot({ path: `${outDir}/mobile-430-crew-assigned-next-step.png` })
      await assignedCrewDialog.getByRole('button', { name: 'Change crew' }).click()
      report.journey.nextStepWaitsWhileCrewIsBeingChanged = await assignedCrewDialog.locator('.queue-ticket-team-lead-actions').count() === 0
      await assignedCrewDialog.screenshot({ path: `${outDir}/mobile-430-change-crew.png` })
      assert.equal(report.journey.assignedCrewIsCompactWithOneChangeAction, true)
      assert.equal(report.journey.finalCheckAppearsAfterCrewIsAssigned, true)
      assert.equal(report.journey.nextStepWaitsWhileCrewIsBeingChanged, true)
      await page.getByRole('link', { name: /Open full ticket page/i }).click()
      await page.locator('.queue-ticket-editor-page .queue-ticket-steps').waitFor({ state: 'visible', timeout: 15000 })
      const pageTabs = await page.locator('.queue-ticket-editor-page .queue-ticket-steps button').allTextContents()
      report.journey.fullTicketPageKeepsSameWorkAndInfoFlow = pageTabs.some((text) => text.trim() === 'Work') && pageTabs.some((text) => text.trim() === 'Ticket info')
      await page.screenshot({ path: `${outDir}/mobile-430-full-ticket-page.png`, fullPage: true })
      assert.equal(report.journey.fullTicketPageKeepsSameWorkAndInfoFlow, true)
    }
    report.viewports.push({ name, ...metrics })
    await context.close()
  }
} finally {
  await browser.close()
}
report.summary = {
  viewportCount: report.viewports.length,
  overflowFailures: report.viewports.filter((v) => v.overflowPx > 1).map((v) => ({ name: v.name, overflowPx: v.overflowPx })),
  touchTargetFailures: report.viewports.filter((v) => v.name.startsWith('mobile') || v.name.startsWith('tablet')).flatMap((v) => v.smallTargets.map((t) => ({ viewport: v.name, ...t }))),
}
writeFileSync(`${outDir}/responsive-report.json`, JSON.stringify(report, null, 2))
writeFileSync(`${outDir}/README.md`, `# Team Lead Queue — responsive fixture capture\n\nCaptured from the local production build with synthetic browser responses only. It contains no live Supabase data and writes no database rows.\n\n- Viewport screenshots: ${report.summary.viewportCount}\n- Horizontal overflow: ${report.summary.overflowFailures.length ? JSON.stringify(report.summary.overflowFailures) : 'none'}\n- Crew-recovery journey: ${JSON.stringify(report.journey)}\n- Touch-target exceptions: ${report.summary.touchTargetFailures.length}\n\nThis verifies local UI layout and affordances, not a live database transaction.\n`)
console.log(JSON.stringify(report.summary, null, 2))
