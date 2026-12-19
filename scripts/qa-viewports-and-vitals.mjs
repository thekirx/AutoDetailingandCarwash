/* global document, window */
/**
 * 10-Viewport Overflow & Cold-Load Core Web Vitals (LCP + CLS) verification against production preview.
 * Reports exact measured LCP/CLS and any horizontal overflow across 320px..1920px viewports.
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT } from '../src/lib/demoAccounts.js'
import { assessVitalBudgets } from './qa/vitalBudgets.mjs'

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
const supabaseUrl = env.VITE_SUPABASE_URL
const anonKey = env.VITE_SUPABASE_ANON_KEY
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4173'
const pwPath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/jcuad/AppData/Local/hermes/hermes-agent/node_modules/playwright/index.mjs'
const engines = await import(pathToFileURL(pwPath).href)

const outDir = process.env.QA_EVIDENCE_DIR || 'e2e-evidence/qa-2026-12-13'
mkdirSync(outDir, { recursive: true })
const outFile = `${outDir}/viewports-and-vitals.json`
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`

async function signIn(acct) {
  const c = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await c.auth.signInWithPassword({ email: acct.email, password: env[acct.passwordEnv] })
  assert.equal(error, null, `Sign-in ${acct.id}: ${error?.message}`)
  return data.session
}

const VIEWPORTS = [
  { name: 'w320', width: 320, height: 568 },
  { name: 'w375', width: 375, height: 812 },
  { name: 'w390', width: 390, height: 844 },
  { name: 'w430', width: 430, height: 932 },
  { name: 'w768', width: 768, height: 1024 },
  { name: 'w820', width: 820, height: 1180 },
  { name: 'w1024', width: 1024, height: 768 },
  { name: 'w1280', width: 1280, height: 800 },
  { name: 'w1440', width: 1440, height: 900 },
  { name: 'w1920', width: 1920, height: 1080 },
]

const receipt = {
  ranAt: new Date().toISOString(),
  base,
  viewportChecks: 0,
  overflowFailures: [],
  vitalFailures: [],
  vitals: [],
}

const browser = await engines.chromium.launch({ headless: true })
try {
  const [bossSession, custSession] = await Promise.all([
    signIn(OPS_DEMO_ACCOUNTS.find((a) => a.id === 'boss')),
    signIn(CUSTOMER_DEMO_ACCOUNT),
  ])

  const checkOverflowMatrix = async (session, paths, roleLabel) => {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
      if (session) {
        await ctx.addInitScript(({ k, s }) => localStorage.setItem(k, JSON.stringify(s)), { k: storageKey, s: session })
      }
      const page = await ctx.newPage()
      for (const p of paths) {
        await page.goto(`${base}${p}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await page.waitForFunction(() => {
          if (document.querySelector('[data-loading="true"]')) return false
          const txt = (document.body?.innerText || '').trim()
          return txt.length > 20 && !/^(VERIFYING ACCESS|OPENING HAKUM|LOADING)/i.test(txt)
        }, { timeout: 15000 })
        await page.waitForTimeout(350)
        // Dismiss cookie banner if present so fixed dock/buttons are unobstructed
        const cBtn = page.locator('.cookie-consent-secondary, .cookie-consent-primary').first()
        if (await cBtn.isVisible().catch(() => false)) await cBtn.click().catch(() => {})

        const diag = await page.evaluate(() => ({
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
        }))
        receipt.viewportChecks += 1
        if (diag.overflowPx > 2) {
          receipt.overflowFailures.push({ role: roleLabel, path: p, viewport: vp.name, width: vp.width, overflowPx: diag.overflowPx })
          console.log(`OVERFLOW FAIL [${roleLabel}] ${p} @ ${vp.width}px -> +${diag.overflowPx}px`)
        }
      }
      await ctx.close()
    }
  }

  await checkOverflowMatrix(null, ['/home', '/services/ppf', '/shop', '/queue/bacoor', '/book', '/signin'], 'anon')
  await checkOverflowMatrix(custSession, ['/account', '/account/book', '/account/vouchers'], 'customer')
  await checkOverflowMatrix(bossSession, ['/operations/dashboard', '/operations/pos', '/operations/queue', '/operations/finance'], 'boss')

  // Cold-Load Core Web Vitals (LCP + CLS) on Desktop 1440x900 and Mobile 390x844
  for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
    for (const p of ['/home', '/services/ppf', '/shop', '/queue', '/queue/bacoor', '/book', '/signin']) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
      await ctx.addInitScript(() => {
        window.__qaVitals = { cls: 0, lcp: null, supported: false }
        try {
          window.__qaVitals.supported = ['layout-shift', 'largest-contentful-paint']
            .every(type => PerformanceObserver.supportedEntryTypes.includes(type))
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput) window.__qaVitals.cls += entry.value
            }
          }).observe({ type: 'layout-shift', buffered: true })
          new PerformanceObserver((list) => {
            const entries = list.getEntries()
            if (entries.length) window.__qaVitals.lcp = entries[entries.length - 1].startTime
          }).observe({ type: 'largest-contentful-paint', buffered: true })
        } catch {
          window.__qaVitals.supported = false
        }
      })
      const page = await ctx.newPage()
      await page.goto(`${base}${p}`, { waitUntil: 'load', timeout: 30000 })
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(900)
      const vitals = await page.evaluate(() => ({
        cls: Number((window.__qaVitals?.cls || 0).toFixed(4)),
        lcpMs: window.__qaVitals?.lcp == null ? null : Math.round(window.__qaVitals.lcp),
        supported: window.__qaVitals?.supported === true,
      }))
      const { passLcp, passCls } = assessVitalBudgets(vitals)
      receipt.vitals.push({ viewport: vp.name, path: p, ...vitals, passLcp, passCls })
      if (!passLcp || !passCls) {
        receipt.vitalFailures.push({ viewport: vp.name, path: p, ...vitals, passLcp, passCls })
      }
      console.log(`VITALS [${vp.name}] ${p}: LCP=${vitals.lcpMs}ms (${passLcp ? 'OK' : 'OVER'}), CLS=${vitals.cls} (${passCls ? 'OK' : 'OVER'})`)
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  writeFileSync(outFile, JSON.stringify(receipt, null, 2))
}

console.log(`Viewports: ${receipt.viewportChecks} checks, ${receipt.overflowFailures.length} overflow failures; Vitals: ${receipt.vitalFailures.length} budget misses.`)
if (receipt.overflowFailures.length || receipt.vitalFailures.length) process.exitCode = 1
