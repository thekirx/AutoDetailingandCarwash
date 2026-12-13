/* global document */
/**
 * Bounded ordinary-session UI E2E: Super Admin promo voucher UI creation -> Customer invalid/valid check
 * -> Customer /account/book apply -> cross-customer refusal -> single-use consumption & clean teardown.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'

assert.equal(process.env.QA_ALLOW_FIXTURES, 'current-project-synthetic-only', 'Explicit synthetic-fixture scope required')
const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const url = env.VITE_SUPABASE_URL
assert.equal(new URL(url).hostname, 'lybxhpzzqqyqswvuwpxv.supabase.co', 'Unexpected database target')
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:5174'
assert.equal(new URL(base).hostname, '127.0.0.1', 'Use the inspected local gateway')
const engines = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
const engine = process.env.QA_BROWSER_ENGINE || 'chromium'
assert.ok(['chromium', 'firefox', 'webkit', 'chrome', 'msedge'].includes(engine), 'Unknown browser')

const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, opts)
const bossClient = createClient(url, env.VITE_SUPABASE_ANON_KEY, opts)

const tag = randomUUID().slice(0, 8).toUpperCase()
const voucherCode = `QAV${tag.slice(0, 6)}`
const voucherTitle = `QA VOUCHER ${tag}`
const plate = `QAV${tag.slice(0, 4)}`
const dir = `e2e-evidence/qa-2026-12-13/vouchers-ui-${tag.toLowerCase()}`
mkdirSync(dir, { recursive: true })
const receipt = { tag, voucherCode, plate, engine, customers: [], voucherId: null, bookingId: null, saleId: null, checks: [], cleanup: [] }
const save = () => writeFileSync(`${dir}/receipt.json`, JSON.stringify(receipt, null, 2))
const check = (label, condition) => {
  assert.ok(condition, label)
  receipt.checks.push(label)
  save()
  console.log(`Pass: ${label}`)
}
const ok = async (promise, label) => {
  const r = await promise
  assert.equal(r.error, null, `${label}: ${r.error?.message || ''}`)
  return r.data
}

let browser
try {
  const bossAcct = OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss')
  const bossSigned = await ok(bossClient.auth.signInWithPassword({ email: bossAcct.email, password: env[bossAcct.passwordEnv] }), 'Boss sign-in')

  const sessions = []
  for (const suffix of ['a', 'b']) {
    const email = `qa-vchr-${tag.toLowerCase()}-${suffix}@example.invalid`
    const fullName = `QA VOUCHER ${tag} ${suffix.toUpperCase()}`
    const password = `${randomUUID()}Aa7!`
    const created = await ok(admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'customer', full_name: fullName, must_set_password: false, sms_opt_in: false },
    }), `Create customer ${suffix}`)
    const id = created.user.id
    receipt.customers.push({ id, email, fullName })
    save()
    await ok(admin.from('customers').upsert({
      id,
      role: 'customer',
      full_name: fullName,
      first_name: 'QA',
      last_name: `VOUCHER ${tag} ${suffix.toUpperCase()}`,
      email,
      phone: null,
      notify_sms: false,
      notify_push: false,
      is_archived: false,
    }), `Seed customer ${suffix} profile`)
    const c = createClient(url, env.VITE_SUPABASE_ANON_KEY, opts)
    const auth = await ok(c.auth.signInWithPassword({ email, password }), `Sign in ${suffix}`)
    sessions.push({ id, email, fullName, session: auth.session })
  }

  const channel = ['chrome', 'msedge'].includes(engine) ? engine : undefined
  browser = await (channel ? engines.chromium : engines[engine]).launch({ headless: true, ...(channel ? { channel } : {}) })
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`

  // 1. BossMich creates synthetic 10% detailing voucher through /operations/vouchers UI
  const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await staffCtx.addInitScript(({ key, session }) => {
    globalThis.localStorage.setItem(key, JSON.stringify(session))
  }, { key: storageKey, session: bossSigned.session })
  const staffPage = await staffCtx.newPage()
  await staffPage.goto(`${base}/operations/vouchers`, { waitUntil: 'domcontentloaded' })
  await staffPage.locator('#voucher-title').waitFor({ state: 'visible', timeout: 30000 })
  await staffPage.locator('input[placeholder="Auto-mint (VK…)"]').fill(voucherCode)
  await staffPage.locator('#voucher-title').fill(voucherTitle)
  await staffPage.locator('#voucher-pct').fill('10')
  await staffPage.locator('#voucher-applies-to').click()
  await staffPage.getByRole('option', { name: 'Detailing only' }).click()
  await staffPage.locator('#voucher-max').fill('1')
  await staffPage.locator('#voucher-per').fill('1')
  await staffPage.getByRole('button', { name: 'Create voucher', exact: true }).click()
  await staffPage.getByText(`Voucher ${voucherCode} is ready.`).waitFor({ state: 'visible', timeout: 25000 })
  const vRow = await ok(admin.from('promo_vouchers').select('id, applies_to, discount_percent, max_uses').eq('code', voucherCode).single(), 'Verify created voucher')
  receipt.voucherId = vRow.id
  save()
  check('BossMich UI created single-use detailing promo voucher', vRow.applies_to === 'detailing' && vRow.discount_percent === 10 && vRow.max_uses === 1)

  // 2. Customer A verifies invalid & valid voucher on /account/vouchers -> books detailing via /account/book UI
  const custACtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await custACtx.addInitScript(({ key, session }) => {
    globalThis.localStorage.setItem(key, JSON.stringify(session))
  }, { key: storageKey, session: sessions[0].session })
  const pageA = await custACtx.newPage()
  await pageA.goto(`${base}/account/vouchers`, { waitUntil: 'domcontentloaded' })
  const codeField = pageA.getByLabel('Voucher code', { exact: true })
  await codeField.waitFor({ state: 'visible', timeout: 30000 })
  await codeField.fill('QANOTREAL')
  await pageA.getByRole('button', { name: 'Check code', exact: true }).click()
  await pageA.getByRole('region', { name: 'Enter voucher code', exact: true }).getByRole('alert').waitFor({ state: 'visible', timeout: 15000 })
  check('Invalid voucher code displays customer error alert', true)

  await codeField.fill(voucherCode)
  await pageA.getByRole('button', { name: 'Check code', exact: true }).click()
  await pageA.getByRole('link', { name: /Use on next booking/i }).waitFor({ state: 'visible', timeout: 20000 })
  check('Valid voucher verified in /account/vouchers UI', true)

  await pageA.getByRole('link', { name: /Use on next booking/i }).click()
  await pageA.waitForURL(`**/account/book?voucher=${voucherCode}`, { timeout: 20000 })

  // Walk through CustomerBookPage wizard (Car -> Coated -> Pick -> Package -> When -> Details -> Review)
  const serviceCards = pageA.locator('.capp-svc-list button.capp-svc').filter({ hasText: '₱' })
  await serviceCards.first().waitFor({ state: 'visible', timeout: 30000 })
  await serviceCards.first().click()
  const dialog = pageA.getByRole('dialog', { name: 'Book a service' })
  await dialog.waitFor({ state: 'visible', timeout: 15000 })
  await new Promise((r) => setTimeout(r, 350))

  const continueBtn = dialog.getByRole('button', { name: /Continue/i })
  for (let stepIdx = 0; stepIdx < 8; stepIdx += 1) {
    const submitBtn = dialog.getByRole('button', { name: /Request booking/i })
    if (await submitBtn.isVisible().catch(() => false)) break
    const curStepTitle = await dialog.locator('.capp-flow-count').innerText().catch(() => '')

    // Car step: plate + Brand + Model
    const plateInp = dialog.getByPlaceholder('ABC 1234 or CS 123456')
    if (await plateInp.isVisible().catch(() => false)) {
      await plateInp.fill(plate)
      const makeInp = dialog.getByLabel(/Brand/i).first()
      await makeInp.waitFor({ state: 'visible', timeout: 15000 })
      await makeInp.fill('Toyota')
      await makeInp.evaluate((el) => el.blur())
      const modelInp = dialog.getByLabel(/Model/i).first()
      await modelInp.fill('Vios')
      await modelInp.evaluate((el) => el.blur())
    }

    // Coated / Pick / Package steps: choose first available radio card if present
    const coatedGroup = dialog.getByRole('radiogroup', { name: 'Already coated' })
    if (await coatedGroup.isVisible().catch(() => false)) {
      await coatedGroup.getByRole('radio').last().click()
    }
    const pkgGroup = dialog.getByRole('radiogroup', { name: 'Package' })
    if (await pkgGroup.isVisible().catch(() => false)) {
      const pricedRadio = pkgGroup.getByRole('radio').filter({ hasText: '₱' }).first()
      if (await pricedRadio.count()) await pricedRadio.click()
      else await pkgGroup.getByRole('radio').first().click()
    }

    // Details step: Branch + ReferralSourceFields select
    const branchGroup = dialog.getByRole('radiogroup', { name: 'Branch' })
    if (await branchGroup.isVisible().catch(() => false)) {
      const firstBranch = branchGroup.getByRole('radio').first()
      if ((await firstBranch.getAttribute('aria-checked')) !== 'true') {
        await firstBranch.click()
      }
      const heardSelect = dialog.getByLabel(/Where did you hear about us/i)
      if (await heardSelect.isVisible().catch(() => false)) {
        await heardSelect.selectOption({ index: 1 })
      }
    }

    if (await submitBtn.isVisible().catch(() => false)) break
    if (await continueBtn.isVisible().catch(() => false) && await continueBtn.isEnabled().catch(() => false)) {
      await continueBtn.click()
      await pageA.waitForFunction(
        (prev) => {
          const dlg = document.querySelector('[role="dialog"][aria-label="Book a service"]')
          if (!dlg) return true
          const lbl = dlg.querySelector('.capp-flow-count')?.textContent || ''
          return lbl !== prev || Boolean([...dlg.querySelectorAll('button')].find((b) => /Request booking/i.test(b.textContent || '')))
        },
        curStepTitle,
        { timeout: 10000 },
      ).catch(() => {})
    } else {
      await new Promise((r) => setTimeout(r, 300))
    }
  }

  // On final review step ensure phone/first/last are filled and promo voucher applied
  const phoneReview = dialog.locator('input[inputmode="tel"], input[type="tel"]').first()
  if (await phoneReview.isVisible().catch(() => false)) {
    const val = await phoneReview.inputValue()
    if (!val || val.replace(/\D/g, '').length < 10) await phoneReview.fill('09170009999')
  }
  const submitBtn = dialog.getByRole('button', { name: /Request booking/i })
  await submitBtn.waitFor({ state: 'visible', timeout: 15000 })
  // Wait for auto-apply (?voucher=) or manual Apply to actually show applied discount row (`Voucher (CODE)`)
  const appliedSummary = dialog.getByText(new RegExp(`Voucher \\(${voucherCode}\\)`))
  await appliedSummary.waitFor({ state: 'visible', timeout: 15000 })
  await submitBtn.click()
  await dialog.getByText(/Thank you for submitting/i).waitFor({ state: 'visible', timeout: 25000 })
  check('Customer A submits /account/book detailing request with promo voucher applied', true)
  await pageA.screenshot({ path: `${dir}/customer-booking-done.png` })

  const bRow = await ok(admin.from('bookings').select('id, branch, price_minor, final_price_minor, promo_voucher_id, promo_discount_minor').eq('customer_id', sessions[0].id).single(), 'Read Customer A booking')
  receipt.bookingId = bRow.id
  save()
  const expectedFinal = bRow.price_minor ? Math.max(0, Math.round(bRow.price_minor * 0.9)) : 0
  const expectedDiscount = bRow.price_minor - expectedFinal
  const discountOk = bRow.promo_voucher_id === vRow.id && bRow.promo_discount_minor === expectedDiscount && bRow.final_price_minor === expectedFinal
  if (!discountOk) console.log('BOOKED_ROW_MISMATCH:', JSON.stringify({ bRow, vRow, expectedFinal, expectedDiscount }))
  check('Booked row persisted 10% promo discount accurately', discountOk)

  // 3. Cross-customer isolation: Customer B cannot apply promo voucher to Customer A's booking
  const denial = await fetch(`${base}/api/customer?operation=customer-portal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessions[1].session.access_token}` },
    body: JSON.stringify({ action: 'apply-booking-voucher', booking_id: bRow.id, code: voucherCode }),
  })
  check('Customer B denied applying voucher to Customer A booking', denial.status === 400 || denial.status === 403 || denial.status === 404)

  // 4. Simulate paid checkout consumption once & verify max_uses=1 blocks reuse
  const { data: saleRow, error: sErr } = await admin.from('sales').insert({
    branch: bRow.branch,
    status: 'paid',
    subtotal_minor: bRow.price_minor,
    discount_minor: bRow.promo_discount_minor,
    total_minor: bRow.final_price_minor,
    payment_method: 'cash',
    customer_id: sessions[0].id,
    occurred_at: '2000-02-20T10:00:00Z',
  }).select('id').single()
  assert.equal(sErr, null, sErr?.message)
  receipt.saleId = saleRow.id
  save()
  const { data: cons } = await bossClient.rpc('consume_booking_promo_voucher', { p_booking_id: bRow.id, p_sale_id: saleRow.id })
  check('consume_booking_promo_voucher marks single-use voucher consumed', Boolean(cons?.ok))

  const afterUseCheck = await fetch(`${base}/api/customer?operation=customer-portal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessions[1].session.access_token}` },
    body: JSON.stringify({ action: 'check-voucher', code: voucherCode }),
  })
  check('Exhausted single-use voucher rejected for Customer B (400)', afterUseCheck.status === 400)

  await custACtx.close()
  await staffCtx.close()
} catch (error) {
  receipt.error = error.message
  process.exitCode = 1
  console.error(`Fail: ${error.message}`)
} finally {
  await browser?.close()
  const clean = async (label, promise) => {
    try {
      await ok(promise, label)
      receipt.cleanup.push({ label, pass: true })
    } catch (err) {
      receipt.cleanup.push({ label, pass: false, error: err.message })
      process.exitCode = 1
    }
    save()
  }
  if (receipt.bookingId) {
    await clean('Remove fixture redemptions by booking', admin.from('promo_voucher_redemptions').delete().eq('booking_id', receipt.bookingId))
    await clean('Remove fixture handoffs', admin.from('pos_handoffs').delete().eq('booking_id', receipt.bookingId))
    await clean('Remove fixture bookings', admin.from('bookings').delete().eq('id', receipt.bookingId))
  }
  if (receipt.saleId) {
    await clean('Remove fixture sales', admin.from('sales').delete().eq('id', receipt.saleId))
  }
  if (receipt.voucherId) {
    await clean('Remove fixture redemptions by voucher', admin.from('promo_voucher_redemptions').delete().eq('voucher_id', receipt.voucherId))
    await clean('Remove fixture promo_vouchers', admin.from('promo_vouchers').delete().eq('id', receipt.voucherId))
  } else {
    await clean('Remove fixture promo_vouchers by code', admin.from('promo_vouchers').delete().eq('code', voucherCode))
  }
  for (const c of receipt.customers) {
    await clean(`Remove customer notifications (${c.id.slice(0, 6)})`, admin.from('user_notifications').delete().eq('user_id', c.id))
    await clean(`Remove customer vehicles (${c.id.slice(0, 6)})`, admin.from('vehicles').delete().eq('customer_id', c.id))
    await clean(`Archive customer (${c.id.slice(0, 6)})`, admin.from('customers').update({ is_archived: true, is_disabled: true }).eq('id', c.id))
    await clean(`Delete Auth user (${c.id.slice(0, 6)})`, admin.auth.admin.deleteUser(c.id))
  }
  await bossClient.auth.signOut({ scope: 'local' }).catch(() => {})
  save()
  console.log(`Receipt: ${dir}/receipt.json`)
}
