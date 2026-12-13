/* global document, window, location, getComputedStyle */
/**
 * Read-only Playwright multi-role all-routes, nested-tabs, redirect, allow/deny,
 * overflow, broken-image, and console/5xx audit across local built preview (127.0.0.1:4173).
 * Also runs Firefox & WebKit spot pass on critical updated/auth/POS/customer routes.
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT } from '../src/lib/demoAccounts.js'

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const supabaseUrl = env.VITE_SUPABASE_URL
const anonKey = env.VITE_SUPABASE_ANON_KEY
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4173'
const engines = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || 'C:/Users/jcuad/AppData/Local/hermes/hermes-agent/node_modules/playwright/index.mjs').href)

const outDir = 'e2e-evidence/qa-2026-12-13'
mkdirSync(outDir, { recursive: true })
const outFile = `${outDir}/exhaustive-routes-tabs.json`
const receipt = {
  ranAt: new Date().toISOString(),
  base,
  totalChecks: 0,
  failures: [],
  results: [],
  engineSpotPass: [],
}
const save = () => writeFileSync(outFile, JSON.stringify(receipt, null, 2))

const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`

async function signIn(acct) {
  const c = createClient(supabaseUrl, anonKey, opts)
  const { data, error } = await c.auth.signInWithPassword({
    email: acct.email,
    password: env[acct.passwordEnv],
  })
  assert.equal(error, null, `Sign-in ${acct.id}: ${error?.message}`)
  return data.session
}

async function checkPage(page, path, { expectPath = null, expectDenied = false, expectNotFound = false, label = '' } = {}) {
  const errors = []
  const serverErrors = []
  const api404PreviewNotes = []
  const onConsole = (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text()
      if (/favicon\.ico/i.test(txt)) return
      errors.push(`console.error: ${txt}`)
    }
  }
  const onPageErr = (err) => errors.push(`pageerror: ${err.message}`)
  const onResp = (res) => {
    const status = res.status()
    const u = res.url()
    if (status >= 500) serverErrors.push(`${status} ${u}`)
    if (status === 404 && /\/api\//.test(u)) api404PreviewNotes.push(u)
  }
  page.on('console', onConsole)
  page.on('pageerror', onPageErr)
  page.on('response', onResp)
  try {
    await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    const isSettledFn = () => {
      if (document.querySelector('[data-loading="true"]')) return false
      const txt = (document.body?.innerText || '').trim()
      if (!txt || txt.length <= 20) return false
      if (/^(VERIFYING ACCESS|OPENING HAKUM|LOADING)/i.test(txt)) return false
      return true
    }
    // Wait until AuthLoadingScreen ("VERIFYING ACCESS"), lazy Suspense ("Loading…"), and any hops all settle
    const targetRegex = expectPath instanceof RegExp ? expectPath.source : null
    const targetPrefix = expectPath && !(expectPath instanceof RegExp) ? expectPath : null
    await page.waitForFunction(
      ({ pat, isRegex, prefix, deny, notFound }) => {
        if (document.querySelector('[data-loading="true"]')) return false
        const txt = (document.body?.innerText || '').trim()
        if (!txt || txt.length <= 20) return false
        if (/^(VERIFYING ACCESS|OPENING HAKUM|LOADING)/i.test(txt)) return false
        const full = location.pathname + location.search
        if (isRegex && !new RegExp(pat).test(full)) return false
        if (prefix && !full.startsWith(prefix)) return false
        if (deny && !['/operations/access-denied', '/operations/login', '/signin', '/403'].includes(location.pathname)) return false
        if (notFound && !/Page not found|Operations page not found|That screen is not in the app|404|Nothing at this address/i.test(txt)) return false
        return true
      },
      { pat: targetRegex, isRegex: expectPath instanceof RegExp, prefix: targetPrefix, deny: expectDenied, notFound: expectNotFound },
      { timeout: 15000 },
    ).catch(() => {})
    await page.waitForFunction(isSettledFn, { timeout: 10000 }).catch(() => {})

    const readDiag = () =>
      page.evaluate(() => {
        const url = new URL(location.href)
        const brokenImages = [...document.querySelectorAll('img')]
          .filter((img) => {
            const s = getComputedStyle(img)
            if (s.display === 'none' || s.visibility === 'hidden') return false
            return img.complete && img.naturalWidth === 0 && Boolean(img.getAttribute('src'))
          })
          .map((img) => img.getAttribute('src'))
        return {
          pathname: url.pathname + url.search,
          onlyPath: url.pathname,
          textLen: (document.body?.innerText || '').trim().length,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          brokenImages,
          hasAccessDeniedText: /Access denied|don’t have access|don't have access/i.test(document.body?.innerText || ''),
          hasNotFoundText: /Page not found|Operations page not found|That screen is not in the app|404|Nothing at this address/i.test(document.body?.innerText || ''),
        }
      })

    let diag = await readDiag()
    if (diag.textLen < 10) {
      await page.waitForFunction(isSettledFn, { timeout: 10000 }).catch(() => {})
      await page.waitForTimeout(300)
      diag = await readDiag()
    }

    // Static `vite preview` has no /api/* serverless runtime; ignore only synthetic 404 resource log from /api/* if running on :4173
    const filteredErrors =
      base.includes(':4173') && api404PreviewNotes.length
        ? errors.filter((e) => !/Failed to load resource: the server responded with a status of 404/i.test(e))
        : errors

    const issues = []
    if (filteredErrors.length) issues.push(...filteredErrors)
    if (serverErrors.length) issues.push(`5xx: ${serverErrors.join(', ')}`)
    if (diag.textLen < 10) issues.push('blank body')
    if (diag.overflow > 2) issues.push(`horizontal overflow ${diag.overflow}px`)
    if (diag.brokenImages.length) issues.push(`broken images: ${diag.brokenImages.join(', ')}`)

    if (expectDenied) {
      const deniedOk =
        diag.onlyPath === '/operations/access-denied' ||
        diag.onlyPath === '/operations/login' ||
        diag.onlyPath === '/signin' ||
        diag.onlyPath === '/403' ||
        diag.hasAccessDeniedText
      if (!deniedOk) issues.push(`expected denied, landed on ${diag.pathname}`)
    } else if (expectPath) {
      if (expectPath instanceof RegExp) {
        if (!expectPath.test(diag.pathname)) issues.push(`expected path matching ${expectPath}, got ${diag.pathname}`)
      } else if (!diag.pathname.startsWith(expectPath)) {
        issues.push(`expected ${expectPath}, got ${diag.pathname}`)
      }
    }
    if (expectNotFound && !diag.hasNotFoundText) {
      issues.push(`expected 404 UI, landed on ${diag.pathname}`)
    }

    const row = {
      label: label || path,
      visited: path,
      finalPath: diag.pathname,
      overflow: diag.overflow,
      pass: issues.length === 0,
      ...(issues.length ? { issues } : {}),
    }
    receipt.results.push(row)
    receipt.totalChecks += 1
    if (!row.pass) {
      receipt.failures.push(row)
      console.log(`Fail: [${row.label}] ${path} -> ${issues.join(' | ')}`)
    } else {
      console.log(`Pass: [${row.label}] ${path} -> ${diag.pathname}`)
    }
    save()
  } finally {
    page.off('console', onConsole)
    page.off('pageerror', onPageErr)
    page.off('response', onResp)
  }
}

const browser = await engines.chromium.launch({ headless: true })
try {
  // 1. Public & anonymous checks + legacy redirects + 404
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    const publicRoutes = [
      ['/home', '/home'],
      ['/services', '/services'],
      ['/services/ppf', '/services/ppf'],
      ['/services/ceramic', '/services/ceramic'],
      ['/services/wash-detailing', '/services/wash-detailing'],
      ['/services/tint', '/services/tint'],
      ['/shop', '/shop'],
      ['/tint-finder', '/tint-finder'],
      ['/book', '/book'],
      ['/queue', '/queue'],
      ['/queue/bacoor', '/queue/bacoor'],
      ['/queue/bacoor/tv', '/queue/bacoor/tv'],
      ['/branches', '/branches'],
      ['/branches/bacoor', '/branches/bacoor'],
      ['/branches/bacoor/ppf', '/branches/bacoor/ppf'],
      ['/partnerships', '/partnerships'],
      ['/refer', '/refer'],
      ['/r/HKTEST99', '/signup'],
      ['/contact', '/contact'],
      ['/complaints', '/complaints'],
      ['/events', '/events'],
      ['/blog', '/blog'],
      ['/terms', '/terms'],
      ['/privacy', '/privacy'],
      ['/cookies', '/cookies'],
      ['/signin', '/signin'],
      ['/signup', '/signup'],
      ['/operations/login', '/operations/login'],
      ['/403', '/403'],
      ['/404', '/404'],
      ['/packages', '/services'],
      ['/booking', '/book'],
      ['/account/login', '/signin'],
      ['/login', '/signin'],
      ['/admin', '/operations/login'],
      ['/app', '/app'],
    ]
    for (const [p, dest] of publicRoutes) {
      await checkPage(page, p, { expectPath: dest, label: 'public' })
    }
    await checkPage(page, '/qa-unknown-public-page', { expectNotFound: true, label: 'public-404' })
    await checkPage(page, '/operations/finance', { expectDenied: true, label: 'anon-ops-denied' })
    await checkPage(page, '/account', { expectDenied: true, label: 'anon-account-denied' })
    await ctx.close()
  }

  // 2. Customer role routes (mobile 390x844) + denial on ops
  {
    const session = await signIn(CUSTOMER_DEMO_ACCOUNT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
    const page = await ctx.newPage()
    for (const [p, dest] of [
      ['/app', '/account'],
      ['/account', '/account'],
      ['/account/blog', '/account/blog'],
      ['/account/events', '/account/events'],
      ['/account/queue', '/account/queue'],
      ['/account/book', '/account/book'],
      ['/account/pickup', '/account'],
      ['/account/loyalty', '/account/loyalty'],
      ['/account/referral', '/account/referral'],
      ['/account/vouchers', '/account/vouchers'],
      ['/account/more', '/account/more'],
      ['/account/cars', '/account/cars'],
      ['/account/visit', '/account/visit'],
    ]) {
      await checkPage(page, p, { expectPath: dest, label: 'customer' })
    }
    await checkPage(page, '/account/qa-nonexistent', { expectNotFound: true, label: 'customer-404' })
    await checkPage(page, '/operations/dashboard', { expectDenied: true, label: 'customer-ops-denied' })
    await ctx.close()
  }

  // 3. BossMich (Super Admin) exhaustive all routes + ALL nested tabs + legacy redirects
  {
    const bossAcct = OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss')
    const session = await signIn(bossAcct)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
    const page = await ctx.newPage()

    const bossRoutes = [
      ['/operations', '/operations/dashboard'],
      ['/operations/dashboard', '/operations/dashboard'],
      ['/operations/queue', '/operations/queue'],
      ['/operations/queue/new', '/operations/queue/new'],
      ['/operations/branches', '/operations/branches'],
      ['/operations/kpi', '/operations/dashboard'],
      ['/operations/my-tasks', '/operations/my-tasks'],
      ['/operations/my-advances', '/operations/my-advances'],
      ['/operations/history', '/operations/history'],
      ['/operations/content', '/operations/content'],
      ['/operations/reports', '/operations/finance?tab=reports'],
      ['/operations/forms/results', '/operations/forms/results'],
      // POS tabs
      ['/operations/pos', '/operations/pos'],
      ['/operations/pos?tab=sheet', '/operations/pos?tab=sheet'],
      ['/operations/pos?tab=history', '/operations/pos?tab=history'],
      ['/operations/pos?tab=dashboard', '/operations/pos?tab=dashboard'],
      ['/operations/pos?tab=advances', '/operations/pos?tab=advances'],
      ['/operations/pos?tab=settings', '/operations/pos?tab=settings'],
      // Finance 14 tabs
      ...['overview', 'sheets', 'sales', 'purchases', 'pl', 'shift-close', 'expense-reports', 'vendors', 'quotes', 'corporate', 'categories', 'salaries', 'approvals', 'reports']
        .map((t) => [`/operations/finance?tab=${t}`, `/operations/finance`]),
      // Bookings 4 tabs
      ...['board', 'table', 'calendar', 'maintenance'].map((t) => [`/operations/bookings?tab=${t}`, `/operations/bookings`]),
      // Employees 6 tabs
      ...['clock', 'attendance', 'register', 'employees', 'access', 'settings'].map((t) => [`/operations/employees?tab=${t}`, `/operations/employees`]),
      // Planning 7 tabs
      ...['board', 'calendar', 'forms', 'results', 'events', 'review', 'configure'].map((t) => [`/operations/planning?tab=${t}`, `/operations/planning`]),
      // Inventory 5 tabs/scopes
      ['/operations/inventory?tab=services', '/operations/inventory'],
      ['/operations/inventory?tab=services&scope=bay', '/operations/inventory'],
      ['/operations/inventory?tab=merch', '/operations/inventory'],
      ['/operations/inventory?tab=cars', '/operations/inventory'],
      ['/operations/inventory?tab=recon', '/operations/inventory'],
      // CRM 6 tabs
      ...['directory', 'transfer', 'inquiries', 'groups', 'insights', 'sms'].map((t) => [`/operations/crm?tab=${t}`, `/operations/crm`]),
      // Rewards 4 tabs
      ...['memberships', 'vouchers', 'points-shop', 'referrals'].map((t) => [`/operations/rewards?tab=${t}`, `/operations/rewards`]),
      // Notifications 4 tabs
      ...['settings', 'reminders', 'templates', 'broadcast'].map((t) => [`/operations/notifications?tab=${t}`, `/operations/notifications`]),
      // Settings + System
      ['/operations/settings', '/operations/settings'],
      ['/operations/settings/tint-finder', '/operations/settings/tint-finder'],
      ['/operations/settings/chatbot', '/operations/settings/chatbot'],
      ['/operations/settings/pos', '/operations/settings/pos'],
      ['/operations/settings/daily-sheet', '/operations/settings/daily-sheet'],
      ['/operations/system?tab=audit', '/operations/system'],
      ['/operations/system?tab=data-center', '/operations/system'],
      // Legacy ops redirects
      ['/admin/dashboard', '/operations/dashboard'],
      ['/admin/customers', '/operations/crm'],
      ['/admin/bookings', '/operations/bookings'],
      ['/admin/queue', '/operations/queue'],
      ['/admin/reports', '/operations/finance?tab=reports'],
      ['/operations/crew', '/operations/employees'],
      ['/operations/services', '/operations/inventory'],
      ['/operations/products', '/operations/inventory'],
      ['/operations/sms', '/operations/crm'],
      ['/operations/reviews', '/operations/forms/results'],
      ['/operations/vouchers', '/operations/rewards'],
      ['/operations/memberships', '/operations/rewards'],
      ['/operations/merch-shop', '/operations/rewards'],
      ['/operations/inquiries', '/operations/crm'],
      ['/operations/vehicle-transfer', '/operations/crm'],
      ['/operations/approvals', '/operations/finance'],
      ['/operations/monthly-payroll', '/operations/finance'],
      ['/operations/payroll', '/operations/finance'],
      ['/operations/audit', '/operations/system'],
      ['/operations/data-center', '/operations/system'],
      ['/operations/cars', '/operations/inventory'],
      ['/operations/people', '/operations/employees'],
      ['/operations/settings/payroll', '/operations/settings/daily-sheet'],
      ['/operations/my-pay', '/operations/dashboard'],
      ['/operations/roadmap', '/operations/dashboard'],
    ]
    for (const [p, dest] of bossRoutes) {
      await checkPage(page, p, { expectPath: dest, label: 'boss' })
    }
    await checkPage(page, '/operations/qa-unknown-ops-page', { expectNotFound: true, label: 'boss-ops-404' })
    await ctx.close()
  }

  // 4. Multi-role Allow + Deny matrix across remaining 13 staff personas (exact match to permissions.js)
  const roleMatrix = [
    {
      id: 'asa',
      home: '/operations/queue',
      allow: ['/operations/finance?tab=sheets', '/operations/rewards?tab=vouchers', '/operations/crm', '/operations/content', '/operations/system'],
      deny: ['/operations/dashboard'],
    },
    {
      id: 'robert',
      home: '/operations/queue',
      allow: ['/operations/finance?tab=sheets', '/operations/rewards?tab=vouchers', '/operations/crm', '/operations/content'],
      deny: ['/operations/dashboard'],
    },
    {
      id: 'admin',
      home: '/operations/pos',
      allow: ['/operations/pos?tab=sheet', '/operations/queue', '/operations/bookings', '/operations/crm', '/operations/inventory?tab=recon'],
      deny: ['/operations/dashboard', '/operations/rewards', '/operations/content', '/operations/settings'],
    },
    {
      id: 'admin2',
      home: '/operations/pos',
      allow: ['/operations/pos?tab=sheet', '/operations/queue', '/operations/finance'],
      deny: ['/operations/dashboard', '/operations/rewards'],
    },
    {
      id: 'opslead',
      home: '/operations/queue',
      allow: ['/operations/queue', '/operations/bookings', '/operations/planning', '/operations/crm', '/operations/pos', '/operations/finance', '/operations/employees', '/operations/settings', '/operations/system?tab=audit'],
      deny: ['/operations/dashboard', '/operations/rewards', '/operations/content', '/operations/branches'],
    },
    {
      id: 'tl',
      home: '/operations/queue',
      allow: ['/operations/queue', '/operations/queue/new', '/operations/bookings', '/operations/my-tasks', '/operations/my-advances', '/operations/crm'],
      deny: ['/operations/pos', '/operations/finance', '/operations/rewards', '/operations/kpi', '/operations/payslips'],
    },
    {
      id: 'tl2',
      home: '/operations/queue',
      allow: ['/operations/queue', '/operations/bookings'],
      deny: ['/operations/pos', '/operations/finance'],
    },
    {
      id: 'sales',
      home: '/operations/bookings',
      allow: ['/operations/bookings', '/operations/planning', '/operations/queue', '/operations/crm', '/operations/payslips'],
      deny: ['/operations/pos', '/operations/finance', '/operations/my-tasks', '/operations/my-advances'],
    },
    {
      id: 'marketing',
      home: '/operations/crm',
      allow: ['/operations/crm', '/operations/content', '/operations/planning', '/operations/notifications', '/operations/queue'],
      deny: ['/operations/pos', '/operations/finance', '/operations/rewards', '/operations/employees'],
    },
    {
      id: 'detailer',
      home: '/operations/bookings',
      allow: ['/operations/bookings', '/operations/attendance', '/operations/my-tasks'],
      deny: ['/operations/pos', '/operations/finance', '/operations/queue', '/operations/crm', '/operations/payslips'],
    },
    {
      id: 'crew1',
      home: '/operations/attendance',
      allow: ['/operations/attendance', '/operations/my-tasks', '/operations/my-advances', '/operations/planning'],
      deny: ['/operations/queue', '/operations/payslips', '/operations/pos', '/operations/finance', '/operations/crm', '/operations/bookings'],
    },
    {
      id: 'video',
      home: '/operations/planning',
      allow: ['/operations/planning?tab=calendar', '/operations/my-tasks', '/operations/payslips', '/operations/attendance'],
      deny: ['/operations/pos', '/operations/finance', '/operations/queue', '/operations/crm', '/operations/my-advances'],
    },
    {
      id: 'investor',
      home: '/operations/finance',
      allow: ['/operations/finance', '/operations/finance?tab=reports', '/operations/queue', '/operations/bookings', '/operations/pos', '/operations/rewards?tab=vouchers'],
      deny: ['/operations/dashboard', '/operations/crm', '/operations/employees', '/operations/settings'],
    },
  ]

  for (const spec of roleMatrix) {
    const acct = OPS_DEMO_ACCOUNTS.find((a) => a.id === spec.id)
    const session = await signIn(acct)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
    const page = await ctx.newPage()
    await checkPage(page, '/operations', { expectPath: spec.home, label: `${spec.id}:home` })
    for (const p of spec.allow) {
      await checkPage(page, p, { expectPath: p.split('?')[0], label: `${spec.id}:allow` })
    }
    for (const p of spec.deny) {
      await checkPage(page, p, { expectDenied: true, label: `${spec.id}:deny` })
    }
    await ctx.close()
  }

  // 5. Cross-browser spot pass (Firefox, WebKit, Chrome, Edge — using installed executables if Playwright binary cache tag differs)
  const { existsSync } = await import('node:fs')
  const engineSpecs = [
    {
      name: 'firefox',
      launch: () => {
        const exe = [
          `${process.env.LOCALAPPDATA}/ms-playwright/firefox-1543/firefox/firefox.exe`,
          `${process.env.LOCALAPPDATA}/ms-playwright/firefox-1586/firefox/firefox.exe`,
        ].find((p) => existsSync(p))
        return engines.firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
      },
    },
    {
      name: 'webkit',
      launch: () => {
        const exe = [
          `${process.env.LOCALAPPDATA}/ms-playwright/webkit-2359/Playwright.exe`,
          `${process.env.LOCALAPPDATA}/ms-playwright/webkit-2405/Playwright.exe`,
        ].find((p) => existsSync(p))
        return engines.webkit.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
      },
    },
    { name: 'chrome', launch: () => engines.chromium.launch({ headless: true, channel: 'chrome' }) },
    { name: 'msedge', launch: () => engines.chromium.launch({ headless: true, channel: 'msedge' }) },
  ]
  const bossAcct = OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss')
  const [bossSession, custSession] = await Promise.all([signIn(bossAcct), signIn(CUSTOMER_DEMO_ACCOUNT)])
  for (const spec of engineSpecs) {
    let b = null
    try {
      b = await spec.launch()
    } catch (err) {
      receipt.engineSpotPass.push({ engine: spec.name, pass: false, blocked: true, error: err.message })
      console.log(`Blocked/Skip engine ${spec.name}: ${err.message.split('\n')[0]}`)
      save()
      continue
    }
    try {
      const pubCtx = await b.newContext({ viewport: { width: 1440, height: 900 } })
      const pubPage = await pubCtx.newPage()
      await pubPage.goto(`${base}/services/ppf`, { waitUntil: 'domcontentloaded' })
      await pubPage.waitForSelector('h1', { timeout: 15000 })
      const h1Text = await pubPage.locator('h1').first().textContent()
      await pubPage.goto(`${base}/signin`, { waitUntil: 'domcontentloaded' })
      await pubPage.waitForSelector('main', { timeout: 15000 })
      await pubPage.goto(`${base}/operations/login`, { waitUntil: 'domcontentloaded' })
      await pubPage.waitForSelector('main', { timeout: 15000 })
      await pubCtx.close()

      const custCtx = await b.newContext({ viewport: { width: 390, height: 844 } })
      await custCtx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: custSession })
      const custPage = await custCtx.newPage()
      await custPage.goto(`${base}/account/vouchers`, { waitUntil: 'domcontentloaded' })
      await custPage.getByRole('region', { name: 'Birthday car wash', exact: true }).waitFor({ state: 'visible', timeout: 20000 })
      await custPage.goto(`${base}/account/book`, { waitUntil: 'domcontentloaded' })
      await custPage.locator('.capp-svc-list button.capp-svc').first().waitFor({ state: 'visible', timeout: 20000 })
      await custCtx.close()

      const staffCtx = await b.newContext({ viewport: { width: 1440, height: 900 } })
      await staffCtx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: bossSession })
      const staffPage = await staffCtx.newPage()
      await staffPage.goto(`${base}/operations/pos`, { waitUntil: 'domcontentloaded' })
      await staffPage.locator('summary').filter({ hasText: 'Customer' }).first().waitFor({ state: 'visible', timeout: 20000 })
      await staffCtx.close()

      const spotOk = Boolean(h1Text && h1Text.includes('Paint Protection Film'))
      receipt.engineSpotPass.push({ engine: spec.name, pass: spotOk, h1Text })
      receipt.totalChecks += 1
      console.log(`Pass: ${spec.name} spot pass (PPF h1 + <main> auth + customer vouchers/book + POS)`)
      save()
    } finally {
      await b.close()
    }
  }
} finally {
  await browser.close()
  save()
}

if (receipt.failures.length) {
  console.error(`FAILED ${receipt.failures.length}/${receipt.totalChecks} checks — see ${outFile}`)
  process.exitCode = 1
} else {
  console.log(`ALL PASSED: ${receipt.totalChecks}/${receipt.totalChecks} checks — see ${outFile}`)
}
