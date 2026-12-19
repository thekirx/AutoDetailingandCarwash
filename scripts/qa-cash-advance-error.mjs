/** Read-only UAT fault injection: an unavailable ledger must not mean zero debt. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { loadEnv } from 'vite'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const base = env.QA_BASE_URL || 'http://127.0.0.1:5174'
const { chromium } = await import(pathToFileURL(env.PLAYWRIGHT_MODULE).href)
const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } })
const account = OPS_DEMO_ACCOUNTS.find(a => a.id === 'admin')
const { data, error } = await client.auth.signInWithPassword({ email: account.email, password: env[account.passwordEnv] })
assert.equal(error, null)
const out = 'e2e-evidence/uat-2026-12-14'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
let page
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const key = `sb-${new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`
  await context.addInitScript(({ key, session }) => globalThis.localStorage.setItem(key, JSON.stringify(session)), { key, session: data.session })
  let injected = 0
  await context.route('**/rest/v1/rpc/cash_advance_ledger', route => {
    injected++
    return route.fulfill({ status: 503, contentType: 'application/json',
      body: JSON.stringify({ message: 'Forced UAT ledger failure', code: 'UAT503' }) })
  })
  page = await context.newPage()
  await page.goto(`${base}/operations/pos?tab=advances`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('alert').filter({ hasText: 'Could not load cash advances.' }).waitFor({ state: 'visible', timeout: 30000 })
  assert.ok(injected > 0, 'The ledger request must actually fail')
  assert.equal(await page.getByText('Nobody still owes a cash advance.', { exact: true }).count(), 0)
  await page.screenshot({ path: `${out}/cash-advance-error.png` })
  writeFileSync(`${out}/cash-advance-error.json`, JSON.stringify({ result: 'Pass', actor: 'admin', injectedLedgerFailures: injected,
    errorVisible: true, falseZeroDebtMessage: false, databaseWrites: 0 }, null, 2))
  console.log('PASS: ledger outage displays an error and never reports zero debt')
} catch (error) {
  if (page) {
    await page.screenshot({ path: `${out}/cash-advance-error-failed.png` }).catch(() => {})
    console.error('Failure state:', new URL(page.url()).pathname, (await page.locator('body').innerText()).slice(0, 2200))
  }
  throw error
} finally {
  await browser.close()
  await client.auth.signOut({ scope: 'local' })
}
