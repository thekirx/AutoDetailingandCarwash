/** Read-only built-app smoke. Uses external Playwright tooling; no app API mocks. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

if (!process.env.PLAYWRIGHT_MODULE) throw new Error('Set PLAYWRIGHT_MODULE to playwright/index.mjs')
const pw = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4173'
const out = resolve(process.env.QA_EVIDENCE_DIR || 'e2e-evidence/qa-2026-12-13/browser-matrix')
mkdirSync(out, { recursive: true })
const routes = ['/home', '/services', '/services/ppf', '/services/ceramic', '/services/tint',
  '/branches', '/contact', '/blog', '/events', '/shop', '/tint-finder', '/terms', '/privacy',
  '/signin', '/operations/login', '/account/loyalty', '/account/vouchers', '/operations/finance']
const results = []
for (const name of (process.env.QA_BROWSER_ENGINES || 'chromium,firefox,webkit').split(',')) {
  let browser
  try {
    const channel = ['chrome', 'msedge'].includes(name) ? name : undefined
    browser = await (channel ? pw.chromium : pw[name]).launch({ headless: true, ...(channel ? { channel } : {}) })
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 },
        reducedMotion: 'reduce', ...(name === 'chromium' && width === 390 ? { isMobile: true, hasTouch: true } : {}) })
      // Prevent any accidental live mutations, including auto-effects. Authentication is not performed here.
      await context.route('**/*', async route => {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.abort('blockedbyclient')
        return route.continue()
      })
      for (const path of routes) {
        const page = await context.newPage()
        const errors = []
        const onError = e => errors.push(e.message)
        page.on('pageerror', onError)
        const row = { browser: name, version: browser.version(), width, path }
        const file = `${name}-${width}-${path.replace(/\W+/g, '-')}`
        try {
          const response = await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 45000 })
          assert.equal(response.status(), 200)
          await page.getByRole('main').first().waitFor({ state: 'visible', timeout: 20000 })
          if (path.startsWith('/account/')) await page.waitForURL('**/signin**', { timeout: 20000 })
          if (path === '/operations/finance') await page.waitForURL('**/operations/login**', { timeout: 20000 })
          await page.getByRole('heading', { level: 1 }).first().waitFor({ state: 'attached', timeout: 20000 })
          await page.evaluate(() => globalThis.document.fonts.ready)
          assert.equal(await page.getByText(/^Something went wrong$|^Unexpected Application Error/i).count(), 0)
          const size = await page.evaluate(() => ({ width: globalThis.innerWidth, scroll: globalThis.document.documentElement.scrollWidth }))
          assert.ok(size.scroll <= size.width + 2, `Document overflow ${size.scroll}/${size.width}`)
          assert.deepEqual(errors, [], 'uncaught app errors')
          row.result = 'Pass'
        } catch (error) { row.result = 'Fail'; row.error = error.message }
        row.finalPath = new URL(page.url()).pathname
        await page.screenshot({ path: resolve(out, `${file}.png`) }).catch(() => {})
        page.off('pageerror', onError)
        results.push(row)
        writeFileSync(resolve(out, 'results.json'), JSON.stringify(results, null, 2))
        console.log(`${row.result}: ${name} ${width} ${path}${row.error ? ` — ${row.error}` : ''}`)
        await page.close()
      }
      await context.close()
    }
  } catch (error) {
    results.push({ browser: name, result: 'Blocked', error: error.message })
    console.error(`Blocked: ${name}: ${error.message}`)
  } finally { await browser?.close() }
}
writeFileSync(resolve(out, 'results.json'), JSON.stringify(results, null, 2))
process.exitCode = results.some(row => row.result !== 'Pass') ? 1 : 0
