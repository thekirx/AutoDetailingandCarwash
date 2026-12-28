// K08 speed budgets: cold load of the busiest screens on a mid-range phone (4x slower CPU, 4G network: 9 Mbps, 85 ms).
// 4G is a typical Philippine LTE connection; the preview server compresses files as Vercel does.
// The live site is measured separately (docs/system/TESTING.md).
// Budgets: LCP <= 2.5 s, CLS <= 0.1 (scripts/qa/vitalBudgets.mjs refuses a missing number).
// The data API is mocked and answers at once, so this measures what the app itself costs: bundle, fonts,
// rendering and layout shifts. Real data time comes on top (see docs/system/TESTING.md).
// Chromium only (CDP throttling): runs on desktop-1440 with a phone viewport set below.
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'
import { assessVitalBudgets } from '../../scripts/qa/vitalBudgets.mjs'

// A measurement, not a gate: timings depend on the machine, so it runs only when asked (E2E_VITALS=1).
// The bundle rules it led to are gated by tests/entryChunkBudget.test.js on every run.
test.skip(!process.env.E2E_VITALS, 'speed check runs with E2E_VITALS=1')
test.skip(({ browserName }) => browserName !== 'chromium', 'CPU and network throttling need Chromium')
test.use({ viewport: { width: 390, height: 844 }, isMobile: false })

const staff = (role, id, branch = 'bacoor') => ({ id: `vitals-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `Vitals ${id}`, branch_slug: branch })

const SCREENS = [
  { who: 'anonymous', path: '/' },
  { who: 'anonymous', path: '/book' },
  { who: 'anonymous', path: '/signin' },
  { who: { id: 'vitals-customer', email: 'customer.fixture@example.invalid', role: 'customer' }, path: '/account' },
  { who: staff(ROLES.TEAM_LEAD, 'tl'), path: '/operations/queue' },
  { who: staff(ROLES.ADMIN, 'admin'), path: '/operations/pos' },
  { who: staff(ROLES.SUPER_ADMIN, 'owner', null), path: '/operations/dashboard' },
  { who: staff(ROLES.SUPER_ADMIN, 'owner-fin', null), path: '/operations/finance' },
]

async function throttle(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 85, downloadThroughput: 1_125_000, uploadThroughput: 375_000 })
}

async function measureVitals(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let lcp = null
    let cls = 0
    const supported = PerformanceObserver.supportedEntryTypes || []
    new PerformanceObserver((list) => { for (const e of list.getEntries()) lcp = e.renderTime || e.loadTime || e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) cls += e.value }).observe({ type: 'layout-shift', buffered: true })
    // Let late shifts and the final LCP land, then report.
    setTimeout(() => {
      const js = performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'script' || r.name.endsWith('.js'))
      resolve({
        lcpMs: lcp == null ? null : Math.round(lcp),
        cls: Math.round(cls * 1000) / 1000,
        supported: supported.includes('largest-contentful-paint') && supported.includes('layout-shift'),
        jsKb: Math.round(js.reduce((n, r) => n + (r.transferSize || 0), 0) / 1024),
        jsFiles: js.length,
        // Waterfall: when each wave of scripts started (a chain of lazy imports shows as several waves).
        waves: [...new Set(js.map((r) => Math.round(r.startTime / 100) * 100))].sort((x, y) => x - y).slice(0, 12),
        heaviest: js.sort((x, y) => (y.transferSize || 0) - (x.transferSize || 0)).slice(0, 5).map((r) => `${r.name.split('/').pop().replace(/-[\w-]{8}\.js$/, '')} ${Math.round((r.transferSize || 0) / 1024)}KB @${Math.round(r.startTime)}`),
      })
    }, 3000)
  }))
}

for (const screen of SCREENS) {
  test.describe(`vitals ${screen.path}`, () => {
    test.use({ profile: screen.who })

    test(`${screen.path} loads within budget @vitals`, async ({ page, backend }, testInfo) => {
      test.setTimeout(90_000)
      void backend
      await throttle(page)
      await page.goto(screen.path, { waitUntil: 'load', timeout: 60_000 })
      await page.locator('h1, main, [role=main]').first().waitFor({ timeout: 30_000 }).catch(() => {})
      const v = await measureVitals(page)
      const verdict = assessVitalBudgets(v)
      testInfo.annotations.push({ type: 'vitals', description: JSON.stringify({ path: screen.path, ...v, ...verdict }) })
      console.log(`[vitals] ${screen.path.padEnd(24)} LCP ${v.lcpMs} ms · CLS ${v.cls} · JS ${v.jsKb} KB in ${v.jsFiles} files · waves ${v.waves.join(',')} · ${v.heaviest.join(' | ')}`)
      expect.soft(verdict.passLcp, `LCP ${v.lcpMs} ms on ${screen.path} (budget 2500)`).toBe(true)
      expect.soft(verdict.passCls, `CLS ${v.cls} on ${screen.path} (budget 0.1)`).toBe(true)
    })
  })
}
