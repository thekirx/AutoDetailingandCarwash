/**
 * Live speed check (K08), read-only: opens public pages on the live site as a signed-out visitor, once on a
 * throttled mid-range phone (4x CPU, slow 4G: 1.6 Mbps, 150 ms) and once unthrottled, and prints LCP, CLS,
 * server response time and bytes by kind. No sign-in, no form, no write.
 *   node scripts/live-vitals.mjs [base] [path ...]     default: https://www.hakumautocare.com / /book /signin /services
 */
import { chromium } from '@playwright/test'
const [baseArg, ...pathArgs] = process.argv.slice(2)
const base = (baseArg || 'https://www.hakumautocare.com').replace(/\/$/, '')
const paths = pathArgs.length ? pathArgs : ['/', '/book', '/signin', '/services']
const bad = paths.filter((p) => !p.startsWith('/'))
if (bad.length) throw new Error(`Paths must start with / (Git Bash rewrites a bare / into a folder; set MSYS_NO_PATHCONV=1): ${bad.join(', ')}`)
const browser = await chromium.launch()
for (const throttled of [true, false]) {
  for (const p of paths) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 hakum-live-vitals' })
    const page = await ctx.newPage()
    if (throttled) {
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 204800, uploadThroughput: 96000 })
    }
    await page.goto(base + p, { waitUntil: 'load', timeout: 90000 })
    const v = await page.evaluate(() => new Promise((res) => {
      let lcp = null, el = '', cls = 0
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { lcp = e.renderTime || e.loadTime || e.startTime; el = e.element ? (e.element.tagName + '.' + String(e.element.className).split(' ')[0] + ' ' + (e.url || '').split('/').pop()).slice(0, 70) : '' } }).observe({ type: 'largest-contentful-paint', buffered: true })
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value }).observe({ type: 'layout-shift', buffered: true })
      setTimeout(() => {
        const r = performance.getEntriesByType('resource')
        const kb = (f) => Math.round(r.filter(f).reduce((n, x) => n + (x.transferSize || 0), 0) / 1024)
        const nav = performance.getEntriesByType('navigation')[0]
        res({ lcp: Math.round(lcp), el, cls: +cls.toFixed(3), ttfb: Math.round(nav.responseStart), js: kb((x) => x.name.endsWith('.js')), css: kb((x) => x.name.endsWith('.css')), img: kb((x) => x.initiatorType === 'img' || /\.(webp|png|jpe?g|avif)/.test(x.name)), font: kb((x) => /\.woff2?/.test(x.name)), total: kb(() => true) })
      }, 3000)
    }))
    console.log(`${throttled ? 'phone' : 'fast '} ${p.padEnd(10)} LCP ${v.lcp} ms  CLS ${v.cls}  TTFB ${v.ttfb}  JS ${v.js}KB CSS ${v.css}KB IMG ${v.img}KB FONT ${v.font}KB total ${v.total}KB  · ${v.el}`)
    await ctx.close()
  }
}
await browser.close()
