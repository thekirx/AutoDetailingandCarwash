/**
 * Interactive UAT E2E Suite against current UAT Supabase project (zero new DB branches, zero real SMS/emails).
 * Covers:
 *  1) Customer /account/cars add + reload + duplicate plate guard
 *  2) Team Lead Floor Queue (/operations/queue/new -> assign -> start -> final check -> Mark Redo -> Final Checking
 *     -> Send to payment) -> Admin POS Return to Queue -> Team Lead Resend -> Admin POS Cash Checkout -> Customer /account/visit
 *  3) Daily Sheet interactive lifecycle on disposable 2000-01-03 (Admin draft/submit -> self-approve block
 *     -> BossMich Return -> Admin resubmit -> BossMich Approve -> BossMich Reopen)
 *  4) Public /shop, /tint-finder, /book & Operations interactive filters/tabs/dialogs
 *  Strict listener: ZERO HTTP >= 400 Supabase/API errors, ZERO console.error, ZERO pageerror, 100% synthetic cleanup.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'
import { selectOwnedUatSheets } from './qa/fixtureScope.mjs'

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const supabaseUrl = env.VITE_SUPABASE_URL
const anonKey = env.VITE_SUPABASE_ANON_KEY
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:5174'
assert.equal(new URL(supabaseUrl).hostname, 'lybxhpzzqqyqswvuwpxv.supabase.co', 'Unexpected Supabase host')

const pwPath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/jcuad/AppData/Local/hermes/hermes-agent/node_modules/playwright/index.mjs'
const engines = await import(pathToFileURL(pwPath).href)

const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
const tag = randomUUID().slice(0, 6).toUpperCase()
const num4 = String(Math.floor(1000 + Math.random() * 8999))
const CAR_PLATE = `QAC ${num4}`
const QUEUE_PLATE = CAR_PLATE
const queuePlateRe = new RegExp(`QAC\\s*${num4}`, 'i')
const SYNTH_EMAIL = `qa-uat-${tag.toLowerCase()}@example.invalid`
const SYNTH_PASS = `QaUat!${tag}99`
const SYNTH_PHONE = `0918${Math.floor(1000000 + Math.random() * 8999999)}`

const outDir = process.env.QA_EVIDENCE_DIR || 'e2e-evidence/qa-2026-12-13'
mkdirSync(outDir, { recursive: true })
const outFile = `${outDir}/interactive-uat-suite.json`
const receipt = {
  ranAt: new Date().toISOString(),
  base,
  tag,
  steps: [],
  errors: [],
  cleanup: [],
}
const save = () => writeFileSync(outFile, JSON.stringify(receipt, null, 2))
const pass = (step, detail = '') => {
  receipt.steps.push({ ok: true, step, detail })
  console.log(`PASS: ${step}${detail ? ` (${detail})` : ''}`)
  save()
}

async function signInAcct(email, password) {
  const c = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  assert.equal(error, null, `Sign-in failed (${email}): ${error?.message}`)
  return data.session
}

function attachStrictMonitors(page, label, { allowApi4xxOnExpectedValidation = false } = {}) {
  const badHttp = []
  const consoleErrs = []
  const pageErrs = []

  const onResp = async (res) => {
    const status = res.status()
    const u = res.url()
    if (status < 400) return
    const isSupabase = u.includes('supabase.co')
    const isApi = u.startsWith(base) && u.includes('/api/')
    if (!isSupabase && !isApi && status < 500) return
    let body = ''
    try {
      body = (await res.text()).slice(0, 400)
    } catch {
      body = ''
    }
    if (allowApi4xxOnExpectedValidation && (status === 409 || status === 400) && u.includes('customer-portal')) return
    badHttp.push({ label, status, url: u, body })
  }
  const onCon = (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (/favicon\.ico/i.test(t)) return
    if (allowApi4xxOnExpectedValidation && /status of (409|400)/i.test(t)) return
    consoleErrs.push({ label, text: t })
  }
  const onErr = (e) => pageErrs.push({ label, message: e.message })

  page.on('response', onResp)
  page.on('console', onCon)
  page.on('pageerror', onErr)

  return {
    assertClean(stepName) {
      if (badHttp.length || consoleErrs.length || pageErrs.length) {
        const errObj = { stepName, badHttp: [...badHttp], consoleErrs: [...consoleErrs], pageErrs: [...pageErrs] }
        receipt.errors.push(errObj)
        save()
        throw new Error(`Strict monitor failed at ${stepName}: ${JSON.stringify(errObj)}`)
      }
    },
    reset() {
      badHttp.length = 0
      consoleErrs.length = 0
      pageErrs.length = 0
    },
  }
}

async function openContext(browser, session, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(({ k, s }) => {
    if (s) localStorage.setItem(k, JSON.stringify(s))
    localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
    localStorage.setItem('hakum-push-prompt-v1', '1')
  }, { k: storageKey, s: session })
  const page = await ctx.newPage()
  return { ctx, page }
}

async function dismissCookieBanner(page) {
  const btn = page.locator('.cookie-consent-secondary, .cookie-consent-primary').first()
  if (await btn.isVisible().catch(() => false)) {
    await btn.click().catch(() => {})
  }
}

const created = {
  authUserId: null,
  customerId: null,
  staffUserId: null,
  vehicleIds: [],
  bookingIds: [],
  saleIds: [],
  attendanceId: null,
  sheetIds: [],
}
receipt.fixtures = created

const manilaToday = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())

const DISPOSABLE_SHEET_DATE = '2000-01-03'

const browser = await engines.chromium.launch({ headless: true })

try {
  // Preflight: confirm disposable date 2000-01-03 has 0 sheets & 0 sales
  const [{ data: preSheets, error: preSheetsError }, { data: preSales, error: preSalesError }] = await Promise.all([
    admin.from('daily_sheets').select('id').eq('branch', 'bacoor').eq('business_date', DISPOSABLE_SHEET_DATE),
    admin.from('sales').select('id').gte('occurred_at', '2000-01-03T00:00:00+08:00').lte('occurred_at', '2000-01-03T23:59:59+08:00'),
  ])
  assert.equal(preSheetsError, null, 'Disposable sheet preflight must succeed')
  assert.equal(preSalesError, null, 'Disposable sales preflight must succeed')
  assert.equal((preSheets || []).length, 0, 'Expected empty disposable daily_sheets for 2000-01-03')
  assert.equal((preSales || []).length, 0, 'Expected empty disposable sales for 2000-01-03')
  const platePreflight = await admin.from('vehicles').select('id')
    .in('normalized_plate_number', [CAR_PLATE.replace(/\s/g, ''), QUEUE_PLATE.replace(/\s/g, '')])
  assert.equal(platePreflight.error, null, 'Plate preflight must succeed')
  assert.equal(platePreflight.data.length, 0, 'Fixture plates already exist; refuse to modify another account')

  // Provision temporary synthetic QA customer (SMS + push disabled)
  const { data: userCreated, error: uErr } = await admin.auth.admin.createUser({
    email: SYNTH_EMAIL,
    password: SYNTH_PASS,
    email_confirm: true,
    user_metadata: { full_name: `QA UAT ${tag}` },
  })
  assert.equal(uErr, null, `Create synthetic customer user: ${uErr?.message}`)
  created.authUserId = userCreated.user.id
  created.customerId = userCreated.user.id
  save()

  await admin.from('customers').upsert({
    id: created.customerId,
    role: 'customer',
    full_name: `QA UAT ${tag}`,
    first_name: 'QA',
    last_name: `UAT ${tag}`,
    phone: SYNTH_PHONE,
    email: SYNTH_EMAIL,
    notify_sms: false,
    notify_push: false,
    is_archived: false,
    is_disabled: false,
  })

  // Provision a temporary idle Bacoor crew member clocked in today (cleaned up completely in finally)
  const crewEmail = `qa-crew-${tag.toLowerCase()}@example.invalid`
  const { data: crewAuth, error: cAuthErr } = await admin.auth.admin.createUser({
    email: crewEmail,
    password: SYNTH_PASS,
    email_confirm: true,
    user_metadata: { full_name: `QA Crew ${tag}` },
  })
  assert.equal(cAuthErr, null, `Create temp crew auth: ${cAuthErr?.message}`)
  created.staffUserId = crewAuth.user.id
  save()
  const { error: spErr } = await admin.from('staff_profiles').insert({
    id: created.staffUserId,
    full_name: `QA Crew ${tag}`,
    login_email: crewEmail,
    role: 'staff',
    branch_slug: 'bacoor',
    is_active: true,
    is_archived: false,
    attendance_enabled: true,
    geofence_enabled: false,
  })
  assert.equal(spErr, null, `Temp staff_profiles insert: ${spErr?.message}`)
  await admin.from('staff_branch_assignments').insert({
    staff_id: created.staffUserId,
    branch_slug: 'bacoor',
  })
  const { data: attInserted, error: attErr } = await admin
    .from('staff_attendance')
    .insert({
      staff_id: created.staffUserId,
      branch_slug: 'bacoor',
      attendance_date: manilaToday,
      status: 'present',
      checked_in_at: new Date().toISOString(),
      notes: `QA temporary attendance ${tag}`,
    })
    .select('id')
    .single()
  assert.equal(attErr, null, `Temp attendance insert: ${attErr?.message}`)
  created.attendanceId = attInserted.id

  const [custSession, tlSession, adminSession, asaSession, bossSession] = await Promise.all([
    signInAcct(SYNTH_EMAIL, SYNTH_PASS),
    signInAcct(OPS_DEMO_ACCOUNTS.find((a) => a.id === 'tl').email, env[OPS_DEMO_ACCOUNTS.find((a) => a.id === 'tl').passwordEnv]),
    signInAcct(OPS_DEMO_ACCOUNTS.find((a) => a.id === 'admin').email, env[OPS_DEMO_ACCOUNTS.find((a) => a.id === 'admin').passwordEnv]),
    signInAcct(OPS_DEMO_ACCOUNTS.find((a) => a.id === 'asa').email, env[OPS_DEMO_ACCOUNTS.find((a) => a.id === 'asa').passwordEnv]),
    signInAcct(OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss').email, env[OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss').passwordEnv]),
  ])

  // =========================================================================
  // LANE 1: Customer /account/cars interactive add + reload + duplicate plate guard
  // =========================================================================
  {
    const { ctx, page } = await openContext(browser, custSession, { width: 390, height: 844 })
    const mon = attachStrictMonitors(page, 'customer-cars', { allowApi4xxOnExpectedValidation: true })
    await page.goto(`${base}/account/cars`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(page)
    await page.getByRole('button', { name: 'Add a car' }).first().click()
    await page.getByLabel(/Plate number/i).fill(CAR_PLATE)
    await page.getByLabel(/^Brand/i).fill('Toyota')
    await page.getByLabel(/^Model/i).fill('Vios')
    await page.getByRole('button', { name: 'Save car' }).click()
    const plateRe = new RegExp(`QAC\\s?${num4}`, 'i')
    await page.getByText(plateRe).first().waitFor({ state: 'visible', timeout: 15000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByText(plateRe).first().waitFor({ state: 'visible', timeout: 15000 })
    mon.assertClean('customer-cars-add-reload')

    // Track created vehicle ID for cleanup
    const { data: vRows } = await admin.from('vehicles').select('id').eq('customer_id', created.customerId)
    for (const v of vRows || []) created.vehicleIds.push(v.id)

    // Duplicate plate check
    await page.getByRole('button', { name: 'Add a car' }).first().click()
    await page.getByLabel(/Plate number/i).fill(CAR_PLATE)
    await page.getByLabel(/^Brand/i).fill('Toyota')
    await page.getByLabel(/^Model/i).fill('Vios')
    await page.getByRole('button', { name: 'Save car' }).click()
    await page.locator('[data-sonner-toast], [role="alert"]').first().waitFor({ state: 'visible', timeout: 10000 })
    mon.assertClean('customer-cars-duplicate-plate')
    await ctx.close()
    pass('Lane 1: Customer /account/cars add + reload + duplicate guard', CAR_PLATE)
  }

  // =========================================================================
  // LANE 2: Floor Queue -> Mark Redo -> Final Checking -> Send to Pay -> POS Return -> Resend -> Checkout -> Visit UI
  // =========================================================================
  {
    const { ctx: tlCtx, page: tlPage } = await openContext(browser, tlSession)
    const { ctx: adminCtx, page: adminPage } = await openContext(browser, adminSession)
    const { ctx: custCtx, page: custPage } = await openContext(browser, custSession, { width: 390, height: 844 })
    const tlMon = attachStrictMonitors(tlPage, 'tl-queue')
    const adminMon = attachStrictMonitors(adminPage, 'admin-pos')
    const custMon = attachStrictMonitors(custPage, 'customer-visit')

    // TL creates walk-in ticket
    await tlPage.goto(`${base}/operations/queue/new`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(tlPage)
    await tlPage.getByPlaceholder(/ABC 1234/i).fill(QUEUE_PLATE)
    await tlPage.getByLabel(/Vehicle brand/i).fill('Honda')
    await tlPage.getByLabel(/Vehicle model/i).fill('City')
    await tlPage.getByRole('button', { name: /^Next$/i }).click()

    // Step 2: Select first Wash service checkbox/button in ServiceKindPicker
    const firstSvc = tlPage.locator('button, input[type="checkbox"], label').filter({ hasText: /wash|carwash|basic/i }).first()
    await firstSvc.waitFor({ state: 'visible', timeout: 15000 })
    await firstSvc.click()
    await tlPage.getByRole('button', { name: /^Next$/i }).click()

    // Step 3: Create Queue Ticket
    await tlPage.getByRole('button', { name: /Create Queue Ticket/i }).click()
    await tlPage.waitForURL((u) => u.pathname === '/operations/queue', { timeout: 20000 })

    // Lookup ticket ID for deterministic cleanup
    const { data: qBooking } = await admin
      .from('bookings')
      .select('id, vehicle_id, vehicle_plate, status, customer_id')
      .eq('branch', 'bacoor')
      .in('vehicle_plate', [QUEUE_PLATE, QUEUE_PLATE.replace(/\s/g, '')])
      .gte('created_at', receipt.ranAt)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    assert.ok(qBooking?.id, 'Queue booking must exist after Create Queue Ticket')
    created.bookingIds.push(qBooking.id)
    if (qBooking.vehicle_id) created.vehicleIds.push(qBooking.vehicle_id)
    save()
    assert.equal(qBooking.customer_id, created.customerId, 'Queue ticket must belong to the synthetic customer whose portal is tested')

    // Wait for card to appear on /operations/queue & open ticket modal
    tlMon.assertClean('tl-create-queue-ticket')

    // Open ticket modal -> assign idle present crew -> Save crew (auto-starts waiting -> in_progress)
    const ticketArticle = tlPage.locator('article').filter({ hasText: queuePlateRe }).first()
    await ticketArticle.waitFor({ state: 'visible', timeout: 25000 })
    const startPickBtn = ticketArticle.getByRole('button', { name: /Start|Open ticket/i }).first()
    await startPickBtn.click()
    await tlPage.locator('[role="dialog"]').waitFor({ state: 'visible', timeout: 15000 })
    const firstCrewChk = tlPage.getByRole('dialog').getByRole('checkbox', { name: new RegExp(`QA Crew ${tag}`) })
    try {
      await firstCrewChk.waitFor({ state: 'visible', timeout: 15000 })
    } catch (err) {
      const dlgText = await tlPage.locator('[role="dialog"]').innerText().catch(() => '<none>')
      throw new Error(`${err.message}\nDIALOG TEXT:\n${dlgText}`)
    }
    if (!(await firstCrewChk.isChecked())) await firstCrewChk.check()
    const saveCrewBtn = tlPage.getByRole('button', { name: /Save crew/i })
    await saveCrewBtn.click()
    await tlPage.waitForTimeout(800)
    // Close modal if still open so DaylightQueueCard buttons are ready
    const closeModalBtn = tlPage.locator('[role="dialog"] button[aria-label*="Close"], [role="dialog"] button:has-text("Close")').first()
    if (await closeModalBtn.isVisible().catch(() => false)) await closeModalBtn.click()
    tlMon.assertClean('tl-start-service')

    // Final Checking -> Mark Redo -> Final Checking -> Send to pay
    const article = tlPage.locator('article').filter({ hasText: queuePlateRe }).first()
    await article.getByRole('button', { name: /Final Checking/i }).click()
    await article.getByRole('button', { name: /Mark Redo/i }).waitFor({ state: 'visible', timeout: 15000 })
    await article.getByRole('button', { name: /Mark Redo/i }).click()
    await tlPage.getByLabel(/Redo reason/i).fill(`QA redo ${tag}`)
    await tlPage.locator('[role="dialog"]').getByRole('button', { name: /Mark Redo/i }).click()

    // Confirm Failed QA section shows card, move back to Final Checking -> Send to pay
    const redoArticle = tlPage.locator('article').filter({ hasText: queuePlateRe }).first()
    await redoArticle.getByRole('button', { name: /Final Checking/i }).waitFor({ state: 'visible', timeout: 15000 })
    await redoArticle.getByRole('button', { name: /Final Checking/i }).click()
    await redoArticle.getByRole('button', { name: /Send to pay/i }).waitFor({ state: 'visible', timeout: 15000 })
    await redoArticle.getByRole('button', { name: /Send to pay/i }).click()
    await tlPage.waitForTimeout(800)
    tlMon.assertClean('tl-redo-and-send-to-pay')

    // Admin POS opens pending handoff -> Return to Queue
    await adminPage.goto(`${base}/operations/pos`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(adminPage)
    await adminPage.locator('section[aria-labelledby="pos-open-tickets-title"] ul li').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    const showMoreBtn = adminPage.getByRole('button', { name: /Show \d+ more waiting/i }).first()
    if (await showMoreBtn.isVisible().catch(() => false)) await showMoreBtn.click()
    const handoffBtn = adminPage.locator('button').filter({ hasText: queuePlateRe }).first()
    try {
      await handoffBtn.waitFor({ state: 'visible', timeout: 15000 })
    } catch (err) {
      const openTxt = await adminPage.locator('section[aria-labelledby="pos-open-tickets-title"]').innerText().catch(() => '')
      throw new Error(`${err.message}\nPOS OPEN TICKETS:\n${openTxt}`)
    }
    await handoffBtn.click()
    const returnBtn = adminPage.getByRole('button', { name: /Return to Queue/i })
    await returnBtn.waitFor({ state: 'visible', timeout: 15000 })
    await returnBtn.click()
    await adminPage.waitForTimeout(1000)
    adminMon.assertClean('admin-pos-return-to-queue')

    // Team Lead resends returned ticket cleanly -> Send to pay
    await tlPage.reload({ waitUntil: 'domcontentloaded' })
    const resendArticle = tlPage.locator('article').filter({ hasText: queuePlateRe }).first()
    await resendArticle.waitFor({ state: 'visible', timeout: 15000 })
    const sendBtn = resendArticle.getByRole('button', { name: /Send to pay/i })
    if (await sendBtn.isVisible().catch(() => false)) {
      await sendBtn.click()
    } else {
      await resendArticle.getByRole('button', { name: /Final Checking/i }).click()
      await resendArticle.getByRole('button', { name: /Send to pay/i }).waitFor({ state: 'visible', timeout: 15000 })
      await resendArticle.getByRole('button', { name: /Send to pay/i }).click()
    }
    await tlPage.waitForTimeout(800)
    tlMon.assertClean('tl-resend-to-payment')

    // Admin checks out on POS with Cash
    await adminPage.reload({ waitUntil: 'domcontentloaded' })
    await adminPage.locator('section[aria-labelledby="pos-open-tickets-title"] ul li').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    const showMoreBtn2 = adminPage.getByRole('button', { name: /Show \d+ more waiting/i }).first()
    if (await showMoreBtn2.isVisible().catch(() => false)) await showMoreBtn2.click()
    const handoffBtn2 = adminPage.locator('button').filter({ hasText: queuePlateRe }).first()
    await handoffBtn2.waitFor({ state: 'visible', timeout: 15000 })
    await handoffBtn2.click()
    const customerPhone = adminPage.locator('#pos-ticket-cust-phone')
    if (await customerPhone.isVisible()) {
      await customerPhone.fill(SYNTH_PHONE)
      await adminPage.locator('#pos-ticket-cust-email').fill(SYNTH_EMAIL)
      await adminPage.getByRole('status').filter({ hasText: 'Existing customer:' }).waitFor({ state: 'visible', timeout: 15000 })
    }
    await adminPage.getByText('Loading catalogue…', { exact: true }).waitFor({ state: 'hidden', timeout: 30000 })
    const cashInput = adminPage.locator('#pos-cash-received').first()
    await cashInput.waitFor({ state: 'visible', timeout: 10000 })
    await cashInput.fill('9999')
    const chargeBtn = adminPage.getByRole('button', { name: /^Charge /i }).first()
    await chargeBtn.waitFor({ state: 'visible', timeout: 10000 })
    await chargeBtn.click()
    await adminPage.locator('[data-sonner-toast]').filter({ hasText: /Payment|Paid|Saved|Complete/i }).first().waitFor({ state: 'visible', timeout: 15000 })
    adminMon.assertClean('admin-pos-checkout')

    // Assert single paid sale in DB & customer queue/visit renders cleanly
    const { data: paidSales } = await admin.from('sales').select('id, status, total_minor').eq('booking_id', qBooking.id)
    assert.equal((paidSales || []).length, 1, 'Expected exactly 1 sale linked to booking (no duplicate on resend)')
    assert.equal(paidSales[0].status, 'paid')
    created.saleIds.push(paidSales[0].id)

    await custPage.goto(`${base}/account/queue`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await custPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await custPage.goto(`${base}/account/visit`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await custPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    custMon.assertClean('customer-portal-after-visit')
    const portalResponse = await fetch(`${base}/api/customer?operation=customer-portal`, {
      headers: { Authorization: `Bearer ${custSession.access_token}` },
    })
    assert.equal(portalResponse.status, 200)
    const portal = await portalResponse.json()
    assert.ok(portal.history?.some(row => row.id === qBooking.id), 'Completed ticket must appear in this customer’s own history')
    assert.ok(portal.purchases?.some(row => row.id === paidSales[0].id), 'Paid sale must appear in this customer’s own purchases')

    await tlCtx.close()
    await adminCtx.close()
    await custCtx.close()
    pass('Lane 2: Interactive Floor Queue -> Redo -> Return -> Resend -> Cash POS Checkout -> Customer Portal', `${QUEUE_PLATE} sale=${paidSales[0].id}`)
  }

  // =========================================================================
  // LANE 3: Daily Sheet 2000-01-03 interactive Submit -> Self-Approve Block -> Return -> Resubmit -> Approve -> Reopen
  // =========================================================================
  {
    const { ctx: adminCtx, page: adminPage } = await openContext(browser, adminSession)
    const { ctx: bossCtx, page: bossPage } = await openContext(browser, bossSession)
    const adminMon = attachStrictMonitors(adminPage, 'admin-sheet')
    const bossMon = attachStrictMonitors(bossPage, 'boss-sheet')

    await adminPage.goto(`${base}/operations/pos?tab=sheet&date=${DISPOSABLE_SHEET_DATE}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(adminPage)
    await adminPage.locator('h2.ds-title').filter({ hasText: /January 3, 2000/i }).waitFor({ state: 'visible', timeout: 15000 })
    const countInput = adminPage.locator('#ds-count')
    await countInput.waitFor({ state: 'visible', timeout: 15000 })
    await countInput.fill('0')
    await adminPage.locator('#ds-notes').fill(`QA Sheet ${tag}`)
    const submitBtn = adminPage.getByRole('button', { name: /Submit for approval/i })
    try {
      await submitBtn.waitFor({ state: 'visible', timeout: 10000 })
    } catch (err) {
      const dsTxt = await adminPage.locator('.ds-root').innerText().catch(() => '<none>')
      throw new Error(`${err.message}\nDS TEXT:\n${dsTxt}`)
    }
    await submitBtn.click()
    await adminPage.getByRole('status').getByText('Waiting for approval').waitFor({ state: 'visible', timeout: 15000 })
    adminMon.assertClean('admin-sheet-submit')

    const { data: sRow } = await admin
      .from('daily_sheets')
      .select('id, status')
      .eq('branch', 'bacoor')
      .eq('business_date', DISPOSABLE_SHEET_DATE)
      .single()
    assert.equal(sRow.status, 'submitted')
    created.sheetIds.push(sRow.id)

    // Verify Branch Admin cannot access Finance › Daily Sheets reviewer drawer (0 Approve buttons),
    // while Lucy (ASA) CAN open the drawer & sees Approve on Admin's submitted sheet.
    await adminPage.goto(`${base}/operations/finance?tab=sheets&sheet=${sRow.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await adminPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    assert.equal(await adminPage.getByRole('button', { name: /^Approve$/i }).count(), 0, 'Branch Admin must never see Approve on sheets')
    assert.equal(await adminPage.getByRole('heading', { name: /Review daily sheet/i }).count(), 0, 'Branch Admin must not open reviewer drawer')
    adminMon.assertClean('admin-self-approve-block')

    const { ctx: asaCtx, page: asaPage } = await openContext(browser, asaSession)
    const asaMon = attachStrictMonitors(asaPage, 'asa-sheet-review')
    await asaPage.goto(`${base}/operations/finance?tab=sheets&sheet=${sRow.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(asaPage)
    await asaPage.getByRole('heading', { name: /Review daily sheet/i }).waitFor({ state: 'visible', timeout: 15000 })
    await asaPage.getByRole('button', { name: /^Approve$/i }).waitFor({ state: 'visible', timeout: 15000 })
    asaMon.assertClean('asa-sheet-reviewer-visibility')
    await asaCtx.close()

    // BossMich returns sheet -> Admin resubmits -> BossMich approves -> BossMich reopens
    await bossPage.goto(`${base}/operations/finance?tab=sheets&sheet=${sRow.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(bossPage)
    await bossPage.getByRole('button', { name: /Return with a note/i }).click()
    await bossPage.locator('#ds-return').fill(`QA fix note ${tag}`)
    await bossPage.getByRole('button', { name: /Send back/i }).click()
    await bossPage.waitForTimeout(800)
    bossMon.assertClean('boss-sheet-return')

    await adminPage.goto(`${base}/operations/pos?tab=sheet&date=${DISPOSABLE_SHEET_DATE}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await adminPage.getByText(`QA fix note ${tag}`).waitFor({ state: 'visible', timeout: 15000 })
    await adminPage.locator('#ds-notes').fill(`QA Sheet fixed ${tag}`)
    await adminPage.getByRole('button', { name: /Submit for re-approval/i }).click()
    await adminPage.getByRole('status').getByText('Waiting for approval').waitFor({ state: 'visible', timeout: 15000 })
    adminMon.assertClean('admin-sheet-resubmit')

    await bossPage.goto(`${base}/operations/finance?tab=sheets&sheet=${sRow.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.getByRole('button', { name: /^Approve$/i }).click()
    await bossPage.waitForTimeout(800)
    await bossPage.goto(`${base}/operations/finance?tab=sheets&sheet=${sRow.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.getByText(/Expenses and salaries are posted to the books/i).waitFor({ state: 'visible', timeout: 15000 })
    await bossPage.getByRole('button', { name: /Reopen \(Super Admin\)/i }).click()
    await bossPage.locator('#ds-reopen').fill(`QA reopen cleanup ${tag}`)
    await bossPage.getByRole('button', { name: /Reopen sheet/i }).click()
    await bossPage.waitForTimeout(800)
    bossMon.assertClean('boss-sheet-approve-reopen')

    await adminCtx.close()
    await bossCtx.close()
    pass('Lane 3: Daily Sheet interactive Submit -> Self-Approve Block -> Return -> Resubmit -> Approve -> Reopen', `sheet=${sRow.id}`)
  }

  // =========================================================================
  // LANE 4: Public interactive UI (/shop, /tint-finder, /book) & Boss Interactive Filters
  // =========================================================================
  {
    const { ctx: pubCtx, page: pubPage } = await openContext(browser, null)
    const pubMon = attachStrictMonitors(pubPage, 'public-interactive')
    await pubPage.goto(`${base}/shop`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(pubPage)
    const pill = pubPage.locator('.bd-pill').nth(1)
    if (await pill.isVisible().catch(() => false)) await pill.click()
    await pubPage.goto(`${base}/tint-finder`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await pubPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await pubPage.goto(`${base}/book`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await pubPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    pubMon.assertClean('public-interactive')
    await pubCtx.close()

    const { ctx: bossCtx, page: bossPage } = await openContext(browser, bossSession)
    const bossMon = attachStrictMonitors(bossPage, 'boss-controls')
    await bossPage.goto(`${base}/operations/crm?tab=directory`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissCookieBanner(bossPage)
    const crmSearch = bossPage.getByLabel(/Search customer accounts/i)
    await crmSearch.waitFor({ state: 'visible', timeout: 15000 })
    await crmSearch.fill('Demo')
    await bossPage.waitForTimeout(400)
    const viewBtn = bossPage.getByRole('button', { name: /^View$/i }).first()
    if (await viewBtn.isVisible().catch(() => false)) {
      await viewBtn.click()
      await bossPage.locator('[role="dialog"]').waitFor({ state: 'visible', timeout: 10000 })
      await bossPage.keyboard.press('Escape')
    }

    await bossPage.goto(`${base}/operations/finance?tab=pl`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await bossPage.goto(`${base}/operations/bookings?tab=table`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await bossPage.goto(`${base}/operations/employees?tab=employees`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await bossPage.goto(`${base}/operations/inventory?tab=services`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await bossPage.goto(`${base}/operations/planning?tab=board`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await bossPage.goto(`${base}/operations/rewards?tab=memberships`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await bossPage.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    bossMon.assertClean('boss-interactive-filters')
    await bossCtx.close()
    pass('Lane 4: Public interactive UI & Boss Operations interactive filters/tabs clean')
  }
} catch (error) {
  receipt.failure = error.message
  let capture = 0
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      await page.screenshot({ path: `${outDir}/failure-${tag}-${capture++}.png` }).catch(() => {})
    }
  }
  throw error
} finally {
  // Complete deterministic cleanup
  if (created.bookingIds.length) {
    const salesLookup = await admin.from('sales').select('id').in('booking_id', created.bookingIds)
    if (salesLookup.error) receipt.cleanup.push({ saleLookup: true, ok: false, error: salesLookup.error.message })
    for (const row of salesLookup.data || []) if (!created.saleIds.includes(row.id)) created.saleIds.push(row.id)
  }
  for (const sid of created.saleIds) {
    const r2 = await admin.from('sale_line_items').delete().eq('sale_id', sid)
    const r3 = await admin.from('sales').delete().eq('id', sid)
    receipt.cleanup.push({ saleCleanup: sid, ok: !r2.error && !r3.error })
  }
  for (const bid of created.bookingIds) {
    const assigned = await admin.from('queue_assignments').delete().eq('booking_id', bid)
    const events = await admin.from('queue_events').delete().eq('booking_id', bid)
    const handoffs = await admin.from('pos_handoffs').delete().eq('booking_id', bid)
    const transactions = await admin.from('transactions').delete().eq('booking_id', bid)
    const r = await admin.from('bookings').delete().eq('id', bid)
    receipt.cleanup.push({ bookingCleanup: bid, ok: !assigned.error && !events.error && !handoffs.error && !transactions.error && !r.error })
  }
  for (const vid of [...new Set(created.vehicleIds)]) {
    const r = await admin.from('vehicles').delete().eq('id', vid)
    receipt.cleanup.push({ vehicleCleanup: vid, ok: !r.error })
  }
  // Clean any disposable 2000-01-03 sheet created during this run even if exited early
  const { data: cleanupSheets, error: cleanupReadError } = await admin.from('daily_sheets')
    .select('id,branch,business_date,notes').eq('branch', 'bacoor').eq('business_date', DISPOSABLE_SHEET_DATE)
  if (cleanupReadError) receipt.cleanup.push({ sheetLookup: true, ok: false, error: cleanupReadError.message })
  const ownedSheets = selectOwnedUatSheets(cleanupSheets || [], { tag, branch: 'bacoor', businessDate: DISPOSABLE_SHEET_DATE })
  for (const { id: shid } of ownedSheets) {
    const auditCleanup = await admin.from('audit_logs').delete().eq('entity_type', 'daily_sheets').eq('entity_id', shid)
    const lineCleanup = await admin.from('daily_sheet_lines').delete().eq('sheet_id', shid)
    const r = await admin.from('daily_sheets').delete().eq('id', shid)
    receipt.cleanup.push({ sheetCleanup: shid, ok: !auditCleanup.error && !lineCleanup.error && !r.error })
  }
  if (created.attendanceId) {
    const r = await admin.from('staff_attendance').delete().eq('id', created.attendanceId)
    receipt.cleanup.push({ attendanceCleanup: created.attendanceId, ok: !r.error })
  }
  if (created.staffUserId) {
    await admin.from('staff_branch_assignments').delete().eq('staff_id', created.staffUserId)
    await admin.from('staff_profiles').delete().eq('id', created.staffUserId)
    const { error } = await admin.auth.admin.deleteUser(created.staffUserId)
    receipt.cleanup.push({ staffCleanup: created.staffUserId, ok: !error })
  }
  if (created.customerId) {
    const inboxCleanup = await admin.from('user_notifications').delete().eq('user_id', created.customerId)
    const ledgerCleanup = await admin.from('loyalty_ledger').delete().eq('customer_id', created.customerId)
    receipt.cleanup.push({ customerChildrenCleanup: created.customerId, ok: !inboxCleanup.error && !ledgerCleanup.error })
    const r = await admin.from('customers').delete().eq('id', created.customerId)
    receipt.cleanup.push({ customerCleanup: created.customerId, ok: !r.error, retention: 'archive trigger retains profile' })
  }
  if (created.authUserId) {
    const { error } = await admin.auth.admin.deleteUser(created.authUserId)
    receipt.cleanup.push({ authUserCleanup: created.authUserId, ok: !error })
  }
  if (created.bookingIds.length) {
    const remainingTransactions = await admin.from('transactions').select('id', { count: 'exact', head: true })
      .in('booking_id', created.bookingIds).eq('is_archived', false)
    const remainingSales = await admin.from('sales').select('id', { count: 'exact', head: true })
      .in('booking_id', created.bookingIds)
    receipt.cleanup.push({ verifyFinancialCleanup: true,
      ok: !remainingTransactions.error && !remainingSales.error && remainingTransactions.count === 0 && remainingSales.count === 0 })
  }
  if (created.customerId) {
    const remainingLedger = await admin.from('loyalty_ledger').select('id', { count: 'exact', head: true }).eq('customer_id', created.customerId)
    receipt.cleanup.push({ verifyLoyaltyCleanup: true, ok: !remainingLedger.error && remainingLedger.count === 0 })
  }
  await browser.close()
  save()
}

if (receipt.errors.length) {
  console.error('INTERACTIVE SUITE ERRORS:', JSON.stringify(receipt.errors, null, 2))
  process.exitCode = 1
}
if (receipt.cleanup.some(row => !row.ok)) process.exitCode = 1
