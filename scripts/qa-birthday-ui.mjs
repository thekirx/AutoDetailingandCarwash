/* global document */
/**
 * Bounded ordinary-session UI E2E: Customer Birthday Perk gate, claim, cross-customer denial,
 * and POS checkout consumption. Zero existing customer/sale/booking rows touched.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'

assert.equal(process.env.QA_ALLOW_FIXTURES, 'current-project-synthetic-only', 'Explicit synthetic-fixture scope required')
const env = { ...loadEnv('development', process.cwd(), ''), ...process.process?.env ? process.process.env : process.env }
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

const tag = randomUUID().slice(0, 8)
const dir = `e2e-evidence/qa-2026-12-13/birthday-ui-${tag}`
mkdirSync(dir, { recursive: true })
const receipt = { tag, engine, customers: [], saleId: null, checks: [], cleanup: [] }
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

function manilaMmDd(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const m = parts.find((p) => p.type === 'month').value
  const day = parts.find((p) => p.type === 'day').value
  return `${m}-${day}`
}

let browser
try {
  const bossAcct = OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss')
  const bossSigned = await ok(bossClient.auth.signInWithPassword({ email: bossAcct.email, password: env[bossAcct.passwordEnv] }), 'Boss sign-in')

  const todayDob = `1995-${manilaMmDd(0)}`
  const otherDob = `1995-${manilaMmDd(4)}`
  const sessions = []
  for (const spec of [
    { suffix: 'today', dob: todayDob },
    { suffix: 'other', dob: otherDob },
  ]) {
    const email = `qa-bday-${tag}-${spec.suffix}@example.invalid`
    const fullName = `QA BDAY ${tag} ${spec.suffix}`
    const password = `${randomUUID()}Aa7!`
    const created = await ok(admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'customer', full_name: fullName, must_set_password: false, sms_opt_in: false },
    }), `Create ${spec.suffix} auth user`)
    const id = created.user.id
    receipt.customers.push({ id, email, fullName, dob: spec.dob })
    save()
    await ok(admin.from('customers').upsert({
      id,
      role: 'customer',
      full_name: fullName,
      first_name: 'QA',
      last_name: `BDAY ${tag} ${spec.suffix}`,
      email,
      phone: null,
      date_of_birth: spec.dob,
      notify_sms: false,
      notify_push: false,
      is_archived: false,
    }), `Seed ${spec.suffix} customer profile`)
    const c = createClient(url, env.VITE_SUPABASE_ANON_KEY, opts)
    const auth = await ok(c.auth.signInWithPassword({ email, password }), `Sign in ${spec.suffix}`)
    sessions.push({ id, email, fullName, session: auth.session })
  }

  const channel = ['chrome', 'msedge'].includes(engine) ? engine : undefined
  browser = await (channel ? engines.chromium : engines[engine]).launch({ headless: true, ...(channel ? { channel } : {}) })
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`

  // 1. Non-birthday customer sees disabled button & API gate refuses claim
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(({ key, session }) => {
      globalThis.localStorage.setItem(key, JSON.stringify(session))
    }, { key: storageKey, session: sessions[1].session })
    const p = await ctx.newPage()
    await p.goto(`${base}/account/vouchers`, { waitUntil: 'domcontentloaded' })
    const section = p.getByRole('region', { name: 'Birthday car wash', exact: true })
    await section.waitFor({ state: 'visible', timeout: 30000 })
    const btn = section.getByRole('button', { name: 'Claim free car wash' })
    await btn.waitFor({ state: 'visible', timeout: 15000 })
    check('Non-birthday customer button is disabled on /account/vouchers', await btn.isDisabled())
    const deniedRes = await fetch(`${base}/api/customer?operation=customer-portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessions[1].session.access_token}` },
      body: JSON.stringify({ action: 'claim-birthday' }),
    })
    check('Non-birthday customer claim rejected by portal API (400)', deniedRes.status === 400)
    await ctx.close()
  }

  // 2. Birthday-today customer claims via UI -> code generated & persists across reload
  let birthdayCode = ''
  const custCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await custCtx.addInitScript(({ key, session }) => {
    globalThis.localStorage.setItem(key, JSON.stringify(session))
  }, { key: storageKey, session: sessions[0].session })
  const custPage = await custCtx.newPage()
  await custPage.goto(`${base}/account/vouchers`, { waitUntil: 'domcontentloaded' })
  const bdaySection = custPage.getByRole('region', { name: 'Birthday car wash', exact: true })
  await bdaySection.waitFor({ state: 'visible', timeout: 30000 })
  await bdaySection.getByRole('button', { name: 'Claim free car wash' }).click()
  await bdaySection.getByRole('button', { name: 'Claimed & ready' }).waitFor({ state: 'visible', timeout: 20000 })
  birthdayCode = (await bdaySection.locator('strong').first().innerText()).trim()
  check('Birthday-today customer claims perk via UI & gets live code', /^BD[A-Z0-9]{4,}$/.test(birthdayCode))
  await custPage.screenshot({ path: `${dir}/customer-claimed.png` })

  await custPage.reload({ waitUntil: 'domcontentloaded' })
  await bdaySection.getByRole('button', { name: 'Claimed & ready' }).waitFor({ state: 'visible', timeout: 20000 })
  check('Claimed birthday code persists across refresh and button stays Claimed & ready', (await bdaySection.locator('strong').first().innerText()).trim() === birthdayCode)

  // Cross-customer mismatch refusal at RPC level
  const { data: wrongCustMatch } = await bossClient.rpc('birthday_code_matches', {
    p_customer_id: sessions[1].id,
    p_code: birthdayCode,
  })
  check('Cross-customer birthday_code_matches returns false', wrongCustMatch === false)

  // 3. BossMich POS consumes birthday perk via UI (rejects wrong code, accepts exact code, charges ₱0)
  const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await staffCtx.addInitScript(({ key, session }) => {
    globalThis.localStorage.setItem(key, JSON.stringify(session))
  }, { key: storageKey, session: bossSigned.session })
  const staffPage = await staffCtx.newPage()
  await staffPage.goto(`${base}/operations/pos`, { waitUntil: 'domcontentloaded' })
  // BossMich opens on 'All branches'; wait for enabled branch SelectTrigger and pick Bacoor so checkout has a saleBranch
  const branchSelectTrigger = staffPage.locator('button[data-slot="select-trigger"]').filter({ hasText: /All branches/i }).first()
  await branchSelectTrigger.waitFor({ state: 'visible', timeout: 30000 })
  await staffPage.waitForFunction(
    () => {
      const btn = [...document.querySelectorAll('button[data-slot="select-trigger"]')].find((b) => /All branches/i.test(b.textContent || ''))
      return Boolean(btn && !btn.disabled)
    },
    { timeout: 20000 },
  )
  await branchSelectTrigger.click()
  await staffPage.getByRole('option', { name: /Bacoor/i }).first().click()
  const customerSummary = staffPage.locator('summary').filter({ hasText: 'Customer' }).first()
  await customerSummary.waitFor({ state: 'visible', timeout: 20000 })
  if (!(await staffPage.getByPlaceholder('Name, phone, or plate').first().isVisible().catch(() => false))) {
    await customerSummary.click()
  }
  await staffPage.getByPlaceholder('Name, phone, or plate').first().waitFor({ state: 'visible', timeout: 15000 })
  await staffPage.getByPlaceholder('Name, phone, or plate').first().fill(sessions[0].fullName)
  await staffPage.getByRole('button', { name: 'Search', exact: true }).click()
  await staffPage.getByRole('button', { name: new RegExp(sessions[0].fullName) }).first().click({ timeout: 20000 })
  const codeInput = staffPage.getByLabel('Birthday code', { exact: true })
  await codeInput.waitFor({ state: 'visible', timeout: 20000 })

  // Enter wrong code (valid shape, non-matching customer code) first and add Birthday line from any wash tile
  await codeInput.fill('BDZZZZ')
  const bdayTileBtn = staffPage.getByRole('button', { name: 'Birthday', exact: true }).first()
  await bdayTileBtn.waitFor({ state: 'visible', timeout: 20000 })
  await bdayTileBtn.click()
  const chargeBtn = staffPage.getByRole('button', { name: /Charge ₱0/i }).first()
  await chargeBtn.waitFor({ state: 'visible', timeout: 15000 })
  await chargeBtn.click()
  // Wrong code must NOT complete the sale
  await new Promise((r) => setTimeout(r, 1200))
  const { data: beforeSales } = await admin.from('sales').select('id').eq('customer_id', sessions[0].id)
  check('Wrong birthday code does not create a POS sale', (beforeSales || []).length === 0)

  // Enter exact code and charge ₱0
  await codeInput.fill(birthdayCode)
  await chargeBtn.click()
  await staffPage.waitForFunction(
    () => /Sale saved|complete/i.test(document.body?.innerText || '') && !document.querySelector('input[aria-label="Birthday code"]'),
    { timeout: 25000 },
  )
  await new Promise((r) => setTimeout(r, 800))
  const { data: afterSales } = await admin.from('sales').select('id, total_minor, status').eq('customer_id', sessions[0].id)
  check('Exact birthday code completes ₱0 POS sale once', (afterSales || []).length === 1 && Number(afterSales[0].total_minor) === 0 && afterSales[0].status === 'paid')
  receipt.saleId = afterSales[0].id
  save()

  const { data: perkRow } = await admin.from('customer_birthday_perks').select('status, claimed_sale_id').eq('customer_id', sessions[0].id).single()
  check('customer_birthday_perks transitions to claimed linked to sale', perkRow?.status === 'claimed' && perkRow?.claimed_sale_id === receipt.saleId)

  await custPage.reload({ waitUntil: 'domcontentloaded' })
  await bdaySection.getByText(/This year's birthday car wash is already used/i).waitFor({ state: 'visible', timeout: 20000 })
  check('Customer UI shows Used this year after POS consumption', true)
  await custPage.screenshot({ path: `${dir}/customer-used.png` })

  await staffCtx.close()
  await custCtx.close()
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
  if (receipt.saleId) {
    await clean('Remove fixture sale_line_items', admin.from('sale_line_items').delete().eq('sale_id', receipt.saleId))
  }
  for (const c of receipt.customers) {
    await clean(`Remove transactions (${c.id.slice(0, 6)})`, admin.from('transactions').delete().eq('customer_id', c.id))
    await clean(`Remove birthday perks (${c.id.slice(0, 6)})`, admin.from('customer_birthday_perks').delete().eq('customer_id', c.id))
    await clean(`Remove sales (${c.id.slice(0, 6)})`, admin.from('sales').delete().eq('customer_id', c.id))
    await clean(`Remove loyalty_ledger (${c.id.slice(0, 6)})`, admin.from('loyalty_ledger').delete().eq('customer_id', c.id))
    await clean(`Remove user_notifications (${c.id.slice(0, 6)})`, admin.from('user_notifications').delete().eq('user_id', c.id))
    await clean(`Archive customer (${c.id.slice(0, 6)})`, admin.from('customers').update({ is_archived: true, is_disabled: true }).eq('id', c.id))
    await clean(`Delete Auth user (${c.id.slice(0, 6)})`, admin.auth.admin.deleteUser(c.id))
  }
  await bossClient.auth.signOut({ scope: 'local' }).catch(() => {})
  save()
  console.log(`Receipt: ${dir}/receipt.json`)
}
