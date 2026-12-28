// D-087: the live page walk judged contrast on controls caught while loading (a fading Refresh button, a pulsing
// "Loading…" line). settleLoading waits until nothing is busy, pulsing, spinning or fading, then lets the scan run.
import { test, expect } from '@playwright/test'
import { settleLoading } from '../lib/inspect.js'

test.describe('settleLoading @desktop-only', () => {
  test('waits for a pulsing "Loading…" line to go away, then reports settled', async ({ page }) => {
    await page.setContent(`<style>.animate-pulse{animation:p 1s infinite}@keyframes p{50%{opacity:.5}}</style>
      <p id="l" class="animate-pulse">Loading reminder rules…</p><div id="b" aria-busy="true">x</div>
      <script>setTimeout(()=>{document.getElementById('l').remove();document.getElementById('b').removeAttribute('aria-busy')},700)</script>`)
    const t0 = Date.now()
    expect(await settleLoading(page, { maxMs: 5000 })).toBe(true)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(600)
    expect(await page.locator('.animate-pulse').count()).toBe(0)
  })

  test('gives up after maxMs when something never finishes, and says so', async ({ page }) => {
    await page.setContent('<div aria-busy="true">still loading</div>')
    expect(await settleLoading(page, { maxMs: 600 })).toBe(false)
  })

  test('a page with nothing loading settles at once', async ({ page }) => {
    await page.setContent('<main><button>Refresh</button></main>')
    const t0 = Date.now()
    expect(await settleLoading(page, { maxMs: 5000 })).toBe(true)
    expect(Date.now() - t0).toBeLessThan(1500)
  })
})
