/** Bounded real customer claim → staff UI handover. No existing customer/product is mutated. */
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
const boss = createClient(url, env.VITE_SUPABASE_ANON_KEY, opts)
const tag = randomUUID().slice(0, 8)
const name = `QA POINTS ${tag}`
const productId = randomUUID()
const dir = `e2e-evidence/qa-2026-12-13/customer-points-${tag}`
mkdirSync(dir, { recursive: true })
const receipt = { tag, name, engine, productId, customers: [], checks: [], cleanup: [] }
const save = () => writeFileSync(`${dir}/receipt.json`, JSON.stringify(receipt, null, 2))
const ok = async (promise, label) => {
  const r = await promise
  assert.equal(r.error, null, label)
  return r.data
}
const check = (label, condition) => { assert.ok(condition, label); receipt.checks.push(label); save(); console.log(`Pass: ${label}`) }
let browser
let createdProduct = false
try {
  const account = OPS_DEMO_ACCOUNTS.find(a => a.id === 'boss')
  const signed = await ok(boss.auth.signInWithPassword({ email: account.email, password: env[account.passwordEnv] }), 'Staff sign-in')
  const branches = await ok(admin.from('branches').select('slug,name').eq('is_active', true)
    .eq('is_archived', false).eq('coming_soon', false).eq('is_public', true).order('name').limit(1), 'Branch lookup')
  assert.ok(branches[0], 'Operational branch required')
  const branch = branches[0].slug
  receipt.branch = branch
  const sessions = []
  for (const suffix of ['a', 'b']) {
    const email = `qa-points-${tag}-${suffix}@example.invalid`
    const password = `${randomUUID()}Aa7!`
    const created = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true,
      user_metadata: { role: 'customer', full_name: `${name} ${suffix}`, must_set_password: false } }), 'Create synthetic Auth account')
    const id = created.user.id
    receipt.customers.push({ id, name: `${name} ${suffix}` }); save()
    await ok(admin.from('customers').upsert({ id, role: 'customer', full_name: `${name} ${suffix}`,
      first_name: 'QA', last_name: `POINTS ${tag} ${suffix}`, email, loyalty_points: 300,
      notify_sms: false, notify_push: false, is_archived: false }), 'Seed own fixture profile')
    const client = createClient(url, env.VITE_SUPABASE_ANON_KEY, opts)
    const auth = await ok(client.auth.signInWithPassword({ email, password }), 'Customer real Auth session')
    sessions.push(auth.session)
  }
  await ok(boss.from('products').insert({ id: productId, name, category: 'general', price_minor: 1,
    points_price: 137, show_in_app: true, show_in_pos: false, is_active: true, usage_kind: 'resellable' }), 'Seed own fixture item')
  createdProduct = true
  await ok(boss.from('product_branch_stock').insert({ product_id: productId, branch_slug: branch, size_key: '', qty: 1 }), 'Seed one fixture stock')
  const channel = ['chrome', 'msedge'].includes(engine) ? engine : undefined
  browser = await (channel ? engines.chromium : engines[engine]).launch({ headless: true, ...(channel ? { channel } : {}) })
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addInitScript(({ key, session, branch }) => {
    globalThis.localStorage.setItem(key, JSON.stringify(session))
    globalThis.localStorage.setItem('hakum-customer-branch', branch)
  }, { key: storageKey, session: sessions[0], branch })
  const page = await context.newPage()
  await page.goto(`${base}/account/loyalty`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('region', { name: 'Points shop', exact: true }).waitFor({ state: 'visible', timeout: 30000 })
  const expand = page.getByRole('button', { name: /See all \d+ items/ })
  if (await expand.isVisible()) await expand.click()
  await page.getByRole('article').filter({ hasText: name }).getByRole('button', { name: 'Claim', exact: true }).click()
  await page.getByRole('dialog', { name }).getByRole('button', { name: 'Use 137 points', exact: true }).click()
  await page.waitForURL('**/account/pickup/**', { timeout: 30000 })
  const pickupCode = (await page.locator('.capp-pickup-code b').innerText()).trim()
  check('Customer UI shows pickup pass', /^HK-[A-F0-9]{8}$/.test(pickupCode))
  const redemptionId = new URL(page.url()).pathname.split('/').at(-1)
  receipt.redemptionId = redemptionId; save()
  await page.screenshot({ path: `${dir}/customer-pickup.png` })
  const balance = await ok(admin.from('customers').select('loyalty_points').eq('id', receipt.customers[0].id).single(), 'Read fixture balance')
  check('One customer claim deducts exactly 137 points', balance.loyalty_points === 163)
  const stock = await ok(admin.from('product_branch_stock').select('qty').eq('product_id', productId).single(), 'Read fixture stock')
  check('Claim reserves exactly one branch item', stock.qty === 0)
  const other = await fetch(`${base}/api/customer?operation=customer-portal`, { headers: { Authorization: `Bearer ${sessions[1].access_token}` } })
  assert.equal(other.status, 200)
  const otherPortal = await other.json()
  check('Second customer cannot see first pickup or code', !(otherPortal.rewards?.redemptions || []).some(r => r.id === redemptionId))
  const denied = await fetch(`${base}/api/points-shop`, { method: 'POST', headers: {
    'Content-Type': 'application/json', Authorization: `Bearer ${sessions[0].access_token}` },
    body: JSON.stringify({ action: 'handover', id: redemptionId, branch_slug: branch, code: pickupCode }) })
  check('Customer cannot fulfill own pickup through staff API', denied.status === 403)
  const staffContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await staffContext.addInitScript(({ key, session }) => globalThis.localStorage.setItem(key, JSON.stringify(session)),
    { key: storageKey, session: signed.session })
  const staffPage = await staffContext.newPage()
  await staffPage.goto(`${base}/operations/rewards?tab=points-shop`, { waitUntil: 'domcontentloaded' })
  await staffPage.getByRole('tab', { name: /Waiting for pickup/ }).click({ timeout: 30000 })
  await staffPage.getByLabel('Search customer name').fill(name)
  await staffPage.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Enter code' }).click()
  await staffPage.getByLabel('Ask the customer for their pickup code').fill(pickupCode)
  await staffPage.getByText('Code matches', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
  await staffPage.getByRole('button', { name: 'Hand over', exact: true }).click()
  await staffPage.getByRole('dialog').waitFor({ state: 'hidden', timeout: 20000 })
  const fulfilled = await ok(admin.from('accessory_redemptions').select('status,fulfilled_by').eq('id', redemptionId).single(), 'Read fulfilled fixture')
  check('Staff UI completes handover once', fulfilled.status === 'fulfilled' && fulfilled.fulfilled_by === signed.user.id)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByText('Picked up', { exact: true }).first().waitFor({ state: 'visible', timeout: 20000 })
  await page.screenshot({ path: `${dir}/customer-picked-up.png` })
  check('Customer sees completed pickup after refresh', true)
} catch (error) {
  receipt.error = error.message; process.exitCode = 1; console.error(`Fail: ${error.message}`)
} finally {
  await browser?.close()
  const clean = async (label, promise) => {
    try { await ok(promise, label); receipt.cleanup.push({ label, pass: true }) }
    catch (error) { receipt.cleanup.push({ label, pass: false, error: error.message }); process.exitCode = 1 }
    save()
  }
  for (const { id } of receipt.customers) {
    await clean('Remove fixture redemptions', admin.from('accessory_redemptions').delete().eq('customer_id', id))
    await clean('Remove fixture ledger', admin.from('loyalty_ledger').delete().eq('customer_id', id))
    await clean('Remove fixture inbox', admin.from('user_notifications').delete().eq('user_id', id))
    await clean('Archive fixture profile', admin.from('customers').update({ is_archived: true, is_disabled: true }).eq('id', id))
    await clean('Remove fixture Auth', admin.auth.admin.deleteUser(id))
  }
  if (createdProduct) {
    await clean('Remove fixture stock movements', admin.from('product_stock_movements').delete().eq('product_id', productId))
    await clean('Remove fixture stock', boss.from('product_branch_stock').delete().eq('product_id', productId))
    await clean('Remove fixture product', boss.from('products').delete().eq('id', productId))
  }
  await boss.auth.signOut({ scope: 'local' }).catch(() => {})
  save()
  console.log(`Receipt: ${dir}/receipt.json; archived synthetic profiles require final bounded SQL cleanup`)
}
