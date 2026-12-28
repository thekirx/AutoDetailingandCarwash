// The shop TV board for every branch at TV size: renders, fits the screen with no scrolling sideways,
// shows the branch, and is screenshotted for the gallery. Branches come from the branch list, so a new
// branch gets a TV check automatically.
import path from 'node:path'
import { test, expect } from '../fixtures/target.js'
import { KNOWN_BRANCHES } from '../lib/personas.js'
import { watchPage, measure, galleryDir } from '../lib/inspect.js'

test.use({ profile: 'anonymous', persona: { id: 'guest', label: 'Guest (signed out)' } })

for (const branch of KNOWN_BRANCHES) {
  test(`TV board: ${branch.name} @tv @p:guest`, async ({ page, backend }, testInfo) => {
    const problems = watchPage(page)
    await page.goto(`/queue/${branch.slug}/tv`, { waitUntil: 'domcontentloaded' })
    await page.locator('h1, main, [role=main]').first().waitFor({ timeout: 20_000 }).catch(() => {})
    await page.waitForTimeout(800)
    const m = await measure(page, { phone: false })
    const shot = path.join(testInfo.project.name, 'guest', `queue-${branch.slug}-tv.jpg`)
    await page.screenshot({ path: path.join(galleryDir(), shot), type: 'jpeg', quality: 60 })
    testInfo.annotations.push({ type: 'record', description: JSON.stringify({ persona: 'guest', label: 'Shop TV', route: '/queue/:branch/tv', url: `/queue/${branch.slug}/tv`, branch: branch.slug, device: testInfo.project.name, screenshot: shot.replace(/\\/g, '/'), overflowPx: m.overflowPx, h1: m.h1, controls: m.controls, unnamed: m.unnamed, problems, result: m.overflowPx > 1 || m.textLength < 20 ? 'FAIL' : 'PASS', fails: [] }) })
    expect(new URL(page.url()).pathname, 'a TV-sized screen stays on the TV board').toBe(`/queue/${branch.slug}/tv`)
    expect(m.textLength, 'board is not blank').toBeGreaterThan(20)
    expect(m.overflowPx, 'board fits the TV width').toBeLessThanOrEqual(1)
    expect(problems.filter((p) => p.kind === 'uncaught')).toEqual([])
    expect(backend.writeCalls ?? []).toEqual([])
  })
}
