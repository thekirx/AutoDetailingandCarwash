// Save a session that YOU sign in to, for live runs that can't use the QA sign-in
// (hakumautocare.com, or your own customer account with real SMS).
//
//   npm run e2e:signin -- me                    your customer account on hakumautocare.com
//   npm run e2e:signin -- boss                  a staff account on hakumautocare.com
//   npm run e2e:signin -- me --local            your customer account on the local dev server (port 4175)
//
// A browser window opens on the sign-in page. Sign in yourself (password / OTP); the window closes once the
// session is saved to .auth/<target>-<name>.json (git-ignored). Nothing you type is read or stored by this
// script: it only copies the session token the app saves after you sign in. Sessions expire; run it again then.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const name = args.find((a) => !a.startsWith('--')) || 'me'
const local = args.includes('--local')
const target = local ? 'local' : 'prod'
const base = local ? `http://127.0.0.1:${process.env.E2E_PORT || 4175}` : (process.env.E2E_BASE_URL || 'https://hakumautocare.com')
const customer = name === 'me' || name === 'customer'
const start = new URL(customer ? '/signin' : '/operations/login', base).toString()

const browser = await chromium.launch({ headless: false })
const page = await (await browser.newContext()).newPage()
await page.goto(start)
console.log(`Sign in as "${name}" in the window that just opened (${start}). Waiting up to 5 minutes…`)

const deadline = Date.now() + 5 * 60_000
let session = null
while (Date.now() < deadline && !session) {
  session = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (/^sb-.*-auth-token$/.test(k)) {
        try { const v = JSON.parse(localStorage.getItem(k)); if (v?.access_token && v?.user) return v } catch { /* keep waiting */ }
      }
    }
    return null
  }).catch(() => null)
  if (!session) await page.waitForTimeout(1500)
}
await browser.close()
if (!session) { console.error('No sign-in seen within 5 minutes. Nothing saved.'); process.exit(1) }

fs.mkdirSync('.auth', { recursive: true })
const file = path.join('.auth', `${target}-${name}.json`)
fs.writeFileSync(file, JSON.stringify(session))
console.log(`Saved ${file} (expires ${new Date(session.expires_at * 1000).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}).`)
