/* global document, window, getComputedStyle */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'
import { launchPuppeteer, newPreparedPage } from '../tests/puppeteerLaunch.js'

const root = process.cwd()
for (const envFile of ['.env', '.env.local']) {
  try {
    for (const line of readFileSync(resolve(root, envFile), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim()
    }
  } catch {
    /* optional */
  }
}

const base = (process.env.BASE_URL || 'https://hakumauto.vercel.app').replace(/\/+$/, '')

async function getBossSession() {
  const boss = OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss')
  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: boss.email, password: boss.password }),
  })
  const session = await res.json()
  assert.ok(res.ok && session?.access_token, `Boss login failed: ${res.status}`)
  const ref = new URL(url).hostname.split('.')[0]
  return { storageKey: `sb-${ref}-auth-token`, session }
}

async function run() {
  const { storageKey, session } = await getBossSession()
  const browser = await launchPuppeteer()
  try {
    // 1. Collapsed tablet rail at 820px: ONLY core 6 icons + visible More toggle
    const p820 = await newPreparedPage(browser, { width: 820, height: 1024 })
    await p820.evaluateOnNewDocument((sk, s) => {
      if (!localStorage.getItem(sk)) localStorage.setItem(sk, JSON.stringify(s))
    }, storageKey, session)
    await p820.goto(`${base}/operations/dashboard`, { waitUntil: 'networkidle0' })
    await p820.waitForSelector('.command-rail')
    const rail820Initial = await p820.evaluate(() => {
      const logo = document.querySelector('.command-rail-logo')
      const mark = document.querySelector('.command-rail-mark')
      const links = [...document.querySelectorAll('.command-rail a.command-nav-btn[href^="/operations"]')]
      const spans = [...document.querySelectorAll('.command-rail .command-nav-btn > span')]
      const visibleSpans = spans.filter((s) => getComputedStyle(s).display !== 'none')
      const moreBtn = document.querySelector('[data-command-more-toggle="true"]')
      const state = document.querySelector('[data-collapsible]')?.getAttribute('data-collapsible')
      return {
        state,
        linkCount: links.length,
        labelsMissingAria: links.filter((l) => !l.getAttribute('aria-label')).length,
        moreVisible: Boolean(moreBtn && getComputedStyle(moreBtn).display !== 'none'),
        moreExpanded: moreBtn?.getAttribute('aria-expanded'),
        logoDisplay: logo ? getComputedStyle(logo).display : null,
        markDisplay: mark ? getComputedStyle(mark).display : null,
        visibleSpanCount: visibleSpans.length,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      }
    })
    console.log('820px collapsed rail check (initial):', rail820Initial)
    assert.equal(rail820Initial.state, 'icon')
    assert.equal(rail820Initial.linkCount, 6)
    assert.equal(rail820Initial.labelsMissingAria, 0)
    assert.equal(rail820Initial.moreVisible, true)
    assert.equal(rail820Initial.moreExpanded, 'false')
    assert.equal(rail820Initial.logoDisplay, 'none')
    assert.notEqual(rail820Initial.markDisplay, 'none')
    assert.equal(rail820Initial.visibleSpanCount, 0)
    assert.equal(rail820Initial.overflow, false)

    await p820.click('[data-command-more-toggle="true"]')
    await p820.waitForSelector('.command-rail a[href="/operations/inventory"]')
    const rail820ExpandedCount = await p820.$$eval('.command-rail a.command-nav-btn[href^="/operations"]', (els) => els.length)
    console.log('820px collapsed link count after More:', rail820ExpandedCount)
    assert.ok(rail820ExpandedCount > 6)
    await p820.close()

    // 2. Desktop 1280px: 6 core modules + collapsible More
    const p1280 = await newPreparedPage(browser, { width: 1280, height: 900 })
    await p1280.evaluateOnNewDocument((sk, s) => {
      if (!localStorage.getItem(sk)) localStorage.setItem(sk, JSON.stringify(s))
    }, storageKey, session)
    await p1280.goto(`${base}/operations/dashboard`, { waitUntil: 'networkidle0' })
    await p1280.waitForSelector('.command-rail a[href^="/operations"]')
    const initialLinks = await p1280.$$eval('.command-rail a.command-nav-btn[href^="/operations"]', (els) =>
      els.map((e) => e.textContent.trim()),
    )
    console.log('1280px initial top-level nav:', initialLinks)
    assert.deepEqual(initialLinks, ['Floor Insight', 'Carwash Queue', 'Detailing', 'Team P', 'POS', 'Financials'])
    await p1280.click('[data-command-more-toggle="true"]')
    await p1280.waitForSelector('.command-rail a[href="/operations/inventory"]')
    const expandedLinks = await p1280.$$eval('.command-rail a[href^="/operations"]', (els) =>
      els.filter((e) => !e.getAttribute('href').includes('?')).map((e) => e.textContent.trim()),
    )
    console.log('1280px after More expand:', expandedLinks)
    assert.ok(expandedLinks.includes('Catalog & Inventory'))
    assert.ok(expandedLinks.includes('Employees'))
    assert.ok(expandedLinks.includes('Settings'))
    await p1280.close()
    console.log('820px + 1280px SIDEBAR CHECKS PASSED')
  } finally {
    await browser.close()
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
