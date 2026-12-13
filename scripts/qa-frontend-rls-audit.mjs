/* global document, location */
/**
 * Strict Playwright Frontend RLS & HTTP 4xx/5xx Audit across Anon, Customer, and all 17 OPS accounts.
 * Captures every Supabase REST/RPC/Storage/Auth & /api/* HTTP >= 400 response + inline RLS error UI text.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT } from '../src/lib/demoAccounts.js'

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const supabaseUrl = env.VITE_SUPABASE_URL
const anonKey = env.VITE_SUPABASE_ANON_KEY
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:5174'
const pwPath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/jcuad/AppData/Local/hermes/hermes-agent/node_modules/playwright/index.mjs'
const engines = await import(pathToFileURL(pwPath).href)

const outDir = 'e2e-evidence/qa-2026-12-13'
mkdirSync(outDir, { recursive: true })
const outFile = `${outDir}/frontend-rls-audit.json`
const receipt = {
  ranAt: new Date().toISOString(),
  base,
  totalVisits: 0,
  failures: [],
  httpErrors: [],
  consoleErrors: [],
  uiErrorTexts: [],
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
  if (error || !data?.session) {
    throw new Error(`Sign-in failed for ${acct.id} (${acct.email}): ${error?.message || 'no session'}`)
  }
  return data.session
}

const RLS_TEXT_RE = /row-level security|permission denied|42501|violates row-level|not authorized to query|insufficient privilege/i

async function auditRoute(page, { persona, path, expectDenied = false }) {
  const reqErrors = []
  const conErrors = []
  const pageErrors = []

  const onResp = async (res) => {
    const status = res.status()
    const u = res.url()
    if (status < 400) return
    const isSupabase = u.includes('supabase.co')
    const isApi = u.startsWith(base) && u.includes('/api/')
    if (!isSupabase && !isApi && status < 500) return
    let body = ''
    try {
      body = (await res.text()).slice(0, 500)
    } catch {
      body = '<unreadable>'
    }
    reqErrors.push({ persona, path, status, url: u, body })
  }
  const onConsole = (msg) => {
    if (msg.type() !== 'error') return
    const t = msg.text()
    if (/favicon\.ico/i.test(t)) return
    conErrors.push({ persona, path, text: t })
  }
  const onPageErr = (err) => pageErrors.push({ persona, path, message: err.message })

  page.on('response', onResp)
  page.on('console', onConsole)
  page.on('pageerror', onPageErr)
  const navIssues = []
  let landed = path
  try {
    try {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    } catch (err) {
      navIssues.push(`goto error: ${err.message.split('\n')[0]}`)
    }
    await page.waitForFunction(() => {
      if (document.querySelector('[data-loading="true"]')) return false
      const txt = (document.body?.innerText || '').trim()
      if (!txt || txt.length <= 20) return false
      if (/^(VERIFYING ACCESS|OPENING HAKUM|LOADING)/i.test(txt)) return false
      return true
    }, { timeout: 15000 }).catch(() => {})
    await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {})
    await page.waitForTimeout(250)

    const diag = await page.evaluate(() => {
      const txt = document.body?.innerText || ''
      const alertTexts = [...document.querySelectorAll('[role="alert"], [data-sonner-toast], .error, .text-red-500, .text-red-600')]
        .map((n) => (n.innerText || '').trim())
        .filter(Boolean)
      return {
        pathname: location.pathname + location.search,
        textSample: txt.slice(0, 300),
        alertTexts,
        hasRlsAlertText: alertTexts.some((t) => /row-level security|permission denied|42501|violates row-level|forbidden/i.test(t)),
      }
    }).catch((err) => ({ pathname: path, textSample: '', alertTexts: [], hasRlsAlertText: false, evalErr: err.message }))
    landed = diag.pathname

    const unexpectedReqs = expectDenied
      ? reqErrors.filter((r) => RLS_TEXT_RE.test(r.body) || r.status >= 500)
      : reqErrors

    const rowIssues = [...navIssues]
    if (diag.evalErr) rowIssues.push(`eval error: ${diag.evalErr}`)
    if (unexpectedReqs.length) {
      rowIssues.push(...unexpectedReqs.map((r) => `HTTP ${r.status} ${r.url} :: ${r.body}`))
      receipt.httpErrors.push(...unexpectedReqs)
    }
    if (conErrors.length) {
      rowIssues.push(...conErrors.map((c) => `console.error: ${c.text}`))
      receipt.consoleErrors.push(...conErrors)
    }
    if (pageErrors.length) {
      rowIssues.push(...pageErrors.map((p) => `pageerror: ${p.message}`))
      receipt.consoleErrors.push(...pageErrors)
    }
    if (diag.hasRlsAlertText) {
      const hit = { persona, path, alertTexts: diag.alertTexts, snippet: diag.textSample }
      receipt.uiErrorTexts.push(hit)
      rowIssues.push(`Visible RLS alert/toast text: ${JSON.stringify(diag.alertTexts)}`)
    }

    receipt.totalVisits += 1
    if (rowIssues.length) {
      receipt.failures.push({ persona, path, landed, issues: rowIssues })
      console.log(`FAIL [${persona}] ${path} -> ${rowIssues.join(' | ')}`)
    } else {
      console.log(`PASS [${persona}] ${path} -> ${landed}`)
    }
  } finally {
    page.off('response', onResp)
    page.off('console', onConsole)
    page.off('pageerror', onPageErr)
    save()
  }
}

const fullTabs = [
  '/operations/dashboard',
  '/operations/queue',
  '/operations/queue/new',
  '/operations/branches',
  '/operations/my-tasks',
  '/operations/my-advances',
  '/operations/history',
  '/operations/content',
  '/operations/forms/results',
  '/operations/pos',
  '/operations/pos?tab=sheet',
  '/operations/pos?tab=history',
  '/operations/pos?tab=dashboard',
  '/operations/pos?tab=advances',
  '/operations/pos?tab=settings',
  ...['overview', 'sheets', 'sales', 'purchases', 'pl', 'shift-close', 'expense-reports', 'vendors', 'quotes', 'corporate', 'categories', 'salaries', 'approvals', 'reports'].map(
    (t) => `/operations/finance?tab=${t}`,
  ),
  ...['board', 'table', 'calendar', 'maintenance'].map((t) => `/operations/bookings?tab=${t}`),
  ...['clock', 'attendance', 'register', 'employees', 'access', 'settings'].map((t) => `/operations/employees?tab=${t}`),
  ...['board', 'calendar', 'forms', 'results', 'events', 'review', 'configure'].map((t) => `/operations/planning?tab=${t}`),
  '/operations/inventory?tab=services',
  '/operations/inventory?tab=services&scope=bay',
  '/operations/inventory?tab=merch',
  '/operations/inventory?tab=cars',
  '/operations/inventory?tab=recon',
  ...['directory', 'transfer', 'inquiries', 'groups', 'insights', 'sms'].map((t) => `/operations/crm?tab=${t}`),
  ...['memberships', 'vouchers', 'points-shop', 'referrals'].map((t) => `/operations/rewards?tab=${t}`),
  ...['settings', 'reminders', 'templates', 'broadcast'].map((t) => `/operations/notifications?tab=${t}`),
  '/operations/settings',
  '/operations/settings/tint-finder',
  '/operations/settings/chatbot',
  '/operations/settings/pos',
  '/operations/settings/daily-sheet',
  '/operations/system?tab=audit',
  '/operations/system?tab=data-center',
]

const roleRoutes = {
  boss: fullTabs,
  asa: fullTabs.filter((p) => p !== '/operations/dashboard'),
  robert: fullTabs.filter((p) => p !== '/operations/dashboard'),
  admin: [
    '/operations/pos',
    '/operations/pos?tab=sheet',
    '/operations/pos?tab=history',
    '/operations/pos?tab=dashboard',
    '/operations/pos?tab=advances',
    '/operations/queue',
    '/operations/queue/new',
    '/operations/bookings?tab=board',
    '/operations/bookings?tab=table',
    '/operations/bookings?tab=calendar',
    '/operations/bookings?tab=maintenance',
    '/operations/crm?tab=directory',
    '/operations/crm?tab=transfer',
    '/operations/crm?tab=inquiries',
    '/operations/crm?tab=groups',
    '/operations/crm?tab=insights',
    '/operations/crm?tab=sms',
    '/operations/inventory?tab=services',
    '/operations/inventory?tab=merch',
    '/operations/inventory?tab=recon',
    '/operations/inventory?tab=restock',
    '/operations/finance?tab=overview',
    '/operations/finance?tab=sheets',
    '/operations/finance?tab=sales',
    '/operations/finance?tab=expense-reports',
    '/operations/finance?tab=salaries',
    '/operations/finance?tab=reports',
    '/operations/employees?tab=clock',
    '/operations/employees?tab=attendance',
    '/operations/employees?tab=register',
    '/operations/employees?tab=employees',
    '/operations/planning?tab=board',
    '/operations/my-tasks',
    '/operations/my-advances',
    '/operations/payslips',
    '/operations/history',
    '/operations/forms/results',
    '/operations/system?tab=audit',
  ],
  admin2: [
    '/operations/pos',
    '/operations/pos?tab=sheet',
    '/operations/queue',
    '/operations/bookings',
    '/operations/finance',
    '/operations/crm',
    '/operations/employees',
    '/operations/inventory?tab=restock',
  ],
  opslead: [
    '/operations/queue',
    '/operations/queue/new',
    '/operations/bookings?tab=board',
    '/operations/bookings?tab=calendar',
    '/operations/planning?tab=board',
    '/operations/planning?tab=calendar',
    '/operations/planning?tab=results',
    '/operations/crm?tab=directory',
    '/operations/crm?tab=inquiries',
    '/operations/crm?tab=sms',
    '/operations/pos',
    '/operations/pos?tab=history',
    '/operations/pos?tab=sheet',
    '/operations/pos?tab=dashboard',
    '/operations/pos?tab=advances',
    '/operations/finance?tab=overview',
    '/operations/finance?tab=sales',
    '/operations/finance?tab=reports',
    '/operations/employees?tab=attendance',
    '/operations/employees?tab=register',
    '/operations/employees?tab=employees',
    '/operations/forms/results',
    '/operations/history',
    '/operations/settings',
    '/operations/system?tab=audit',
  ],
  tl: ['/operations/queue', '/operations/queue/new', '/operations/bookings', '/operations/attendance', '/operations/my-tasks', '/operations/my-advances', '/operations/crm', '/operations/forms/results'],
  tl2: ['/operations/queue', '/operations/bookings', '/operations/attendance', '/operations/my-tasks', '/operations/my-advances'],
  sales: ['/operations/bookings', '/operations/planning', '/operations/queue', '/operations/crm', '/operations/payslips', '/operations/attendance', '/operations/history'],
  marketing: ['/operations/crm', '/operations/content', '/operations/planning', '/operations/notifications', '/operations/queue', '/operations/bookings'],
  detailer: ['/operations/bookings', '/operations/attendance', '/operations/my-tasks', '/operations/my-advances'],
  crew1: ['/operations/attendance', '/operations/my-tasks', '/operations/my-advances', '/operations/planning'],
  crew2: ['/operations/attendance', '/operations/my-tasks', '/operations/my-advances', '/operations/planning'],
  crew3: ['/operations/attendance', '/operations/my-tasks', '/operations/my-advances', '/operations/planning'],
  video: ['/operations/planning?tab=calendar', '/operations/my-tasks', '/operations/payslips', '/operations/attendance'],
  investor: ['/operations/finance', '/operations/finance?tab=reports', '/operations/queue', '/operations/bookings', '/operations/pos', '/operations/rewards?tab=vouchers'],
  investor2: ['/operations/finance', '/operations/finance?tab=reports', '/operations/queue', '/operations/bookings', '/operations/pos'],
}

const browser = await engines.chromium.launch({ headless: true })
try {
  // Anonymous public routes
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    for (const path of [
      '/home', '/services', '/services/ppf', '/services/ceramic', '/services/wash-detailing', '/services/tint',
      '/shop', '/tint-finder', '/book', '/queue', '/queue/bacoor', '/queue/bacoor/tv',
      '/branches', '/branches/bacoor', '/branches/bacoor/ppf', '/partnerships', '/refer',
      '/contact', '/complaints', '/events', '/blog', '/terms', '/privacy', '/cookies',
      '/signin', '/signup', '/operations/login',
    ]) {
      await auditRoute(page, { persona: 'anon', path })
    }
    await ctx.close()
  }

  // Customer routes
  {
    const session = await signIn(CUSTOMER_DEMO_ACCOUNT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
    const page = await ctx.newPage()
    for (const path of [
      '/account', '/account/blog', '/account/events', '/account/queue', '/account/book',
      '/account/loyalty', '/account/referral', '/account/vouchers', '/account/more', '/account/cars', '/account/visit',
    ]) {
      await auditRoute(page, { persona: 'customer', path })
    }
    await ctx.close()
  }

  // All 17 OPS accounts
  for (const acct of OPS_DEMO_ACCOUNTS) {
    const routes = roleRoutes[acct.id] || ['/operations']
    const session = await signIn(acct)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
    const page = await ctx.newPage()
    for (const path of routes) {
      await auditRoute(page, { persona: acct.id, path })
    }
    await ctx.close()
  }

  // Denied-route RLS zero-leak spot checks (confirm redirects/guards do not fire failing 403/42501 Supabase queries)
  {
    const anonCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const anonPage = await anonCtx.newPage()
    await auditRoute(anonPage, { persona: 'anon:denied', path: '/operations/finance', expectDenied: true })
    await auditRoute(anonPage, { persona: 'anon:denied', path: '/account', expectDenied: true })
    await anonCtx.close()

    for (const [acct, deniedPaths] of [
      [CUSTOMER_DEMO_ACCOUNT, ['/operations/dashboard', '/operations/finance']],
      [OPS_DEMO_ACCOUNTS.find((a) => a.id === 'crew1'), ['/operations/pos', '/operations/finance']],
      [OPS_DEMO_ACCOUNTS.find((a) => a.id === 'tl'), ['/operations/pos', '/operations/finance']],
      [OPS_DEMO_ACCOUNTS.find((a) => a.id === 'investor'), ['/operations/crm', '/operations/settings']],
      [OPS_DEMO_ACCOUNTS.find((a) => a.id === 'asa'), ['/operations/dashboard']],
    ]) {
      const session = await signIn(acct)
      const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      await dCtx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
      const dPage = await dCtx.newPage()
      for (const dp of deniedPaths) {
        await auditRoute(dPage, { persona: `${acct.id}:denied`, path: dp, expectDenied: true })
      }
      await dCtx.close()
    }
  }
} finally {
  await browser.close()
  save()
}

console.log(`Frontend RLS audit complete: ${receipt.totalVisits} visits, ${receipt.failures.length} failures, ${receipt.httpErrors.length} HTTP>=400 errors.`)
if (receipt.failures.length) process.exitCode = 1
