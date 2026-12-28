// Page walk: one test per persona x page the persona may open. Each test documents and checks the page:
//   - renders (not blank, no uncaught error, no raw "undefined"/PGRST text, no "Lane closed" when allowed)
//   - fits the device (no sideways scroll; tap targets >= 24 px on phones)
//   - every visible control has a name; the full control list goes into the catalog
//   - axe WCAG 2.2 AA: critical/serious fail (skipped, and reported as a gap, until @axe-core/playwright is installed)
//   - a full-page screenshot into the gallery (outside git)
//   - the non-destructive buttons are pressed once each; the page must survive every click
// Network/console problems are recorded; on the mocked target they warn, on live targets they fail.
import path from 'node:path'
import { test, expect } from '../fixtures/target.js'
import { walkableRoutes } from '../lib/routeCatalog.js'
import { personas, screensFor } from '../lib/personas.js'
import { watchPage, measure, axeScan, galleryDir, slug, RAW_ERROR, DESTRUCTIVE, databaseNamesIn } from '../lib/inspect.js'

const MAX_CLICKS = Number(process.env.MAX_CLICKS || 12)
const LIVE = (process.env.E2E_TARGET || 'mock') !== 'mock'

const pagesFor = (persona) => screensFor(persona, walkableRoutes())

// Live runs walk every branch (data and RLS differ per branch); the mocked run needs one branch per role.
for (const persona of personas({ perBranch: LIVE })) {
  test.describe(`walk: ${persona.label}`, () => {
    test.use({ profile: persona.profile, persona })

    for (const route of pagesFor(persona)) {
      test(`${route.path} @walk @p:${persona.id}`, async ({ page, backend }, testInfo) => {
        test.setTimeout(90_000)
        const device = testInfo.project.name
        const phone = (testInfo.project.use.viewport?.width ?? 1280) < 600
        const problems = watchPage(page)
        const record = { persona: persona.id, label: persona.label, role: persona.role, branch: persona.branch, route: route.path, url: route.sample, device, component: route.component, gate: route.gate }

        // E2E_THEME=dark (or light) walks every page in that theme: staff theme and the customer app's own.
        if (process.env.E2E_THEME) {
          await page.addInitScript((t) => { localStorage.setItem('hakum-theme', t); localStorage.setItem('hakum-app-theme', t) }, process.env.E2E_THEME)
          record.theme = process.env.E2E_THEME
        }
        await page.goto(route.sample, { waitUntil: 'domcontentloaded' })
        await page.locator('h1, main, [role=main]').first().waitFor({ timeout: 20_000 }).catch(() => {})
        await page.waitForTimeout(700)
        const landed = new URL(page.url()).pathname
        record.landed = landed
        const laneClosed = landed.includes('access-denied') || (await page.getByRole('heading', { name: 'Lane closed' }).count()) > 0

        const m = await measure(page, { phone })
        Object.assign(record, { title: m.title, h1: m.h1, overflowPx: m.overflowPx, unnamed: m.unnamed, smallTargets: m.smallTargets, smallList: m.smallList, controls: m.controls })

        const shotRel = path.join(device, persona.id, `${slug(route.path)}.jpg`)
        await page.screenshot({ path: path.join(galleryDir(), shotRel), type: 'jpeg', quality: 60, fullPage: true }).catch(() => {})
        record.screenshot = shotRel.replace(/\\/g, '/')

        record.axe = await axeScan(page).catch((e) => [{ id: 'axe-error', impact: 'minor', help: String(e.message).slice(0, 120), nodes: 0 }])

        // Opening a page must never save anything: only reads before the first click (24 Dec check).
        const writesOnOpen = backend.writeCalls.map((w) => `${w.method} ${w.path}${w.query || ''}${w.body && w.path.startsWith('/api/') ? ` ${w.body.slice(0, 80)}` : ''}`)
        record.writesOnOpen = writesOnOpen

        // Button crawl: press each safe button once; the page must stay alive and not go blank.
        // On live targets only read-only controls are pressed (tabs, menus, filters, disclosure toggles):
        // anything that can save is exercised by the journeys, which tag and reverse their writes.
        const clicked = []
        const skipped = []
        const broke = []
        const slow = []
        if (!laneClosed) {
          const buttons = LIVE
            ? page.locator('main :is([role=tab], [aria-haspopup], [aria-expanded]):visible, [role=main] :is([role=tab], [aria-haspopup], [aria-expanded]):visible')
            : page.locator('main button:visible, [role=main] button:visible')
          const total = await buttons.count()
          for (let i = 0; i < total && clicked.length < MAX_CLICKS; i++) {
            if (i >= (await buttons.count())) break
            const b = buttons.nth(i)
            const label = ((await b.innerText({ timeout: 1500 }).catch(() => '')) || (await b.getAttribute('aria-label', { timeout: 1500 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim().slice(0, 50)
            if (!label || DESTRUCTIVE.test(label) || (await b.isDisabled().catch(() => true))) { skipped.push(label || '(unnamed)'); continue }
            await b.click({ timeout: 2500 }).catch(() => {})
            clicked.push(label)
            await page.waitForTimeout(250)
            // Does the page still answer? -1 = no answer in time. A page that answers within 15 s is slow (warning,
            // with the time); only one that never answers is frozen (failure).
            const pressedAt = Date.now()
            const answer = (ms) => Promise.race([page.evaluate(() => document.body.innerText.trim().length).catch(() => -1), new Promise((r) => setTimeout(() => r(-1), ms))])
            let alive = await answer(4000)
            if (alive < 0) {
              alive = await answer(15_000)
              if (alive >= 0) slow.push(`"${label}" took ${((Date.now() - pressedAt) / 1000).toFixed(1)} s to respond`)
            }
            if (alive < 20) { broke.push(`"${label}" left the page ${alive < 0 ? 'frozen (no answer in 19 s)' : 'blank'}`); break }
            await page.keyboard.press('Escape').catch(() => {})
            if (new URL(page.url()).pathname !== landed) await page.goto(route.sample, { waitUntil: 'domcontentloaded' }).catch(() => {})
          }
        }
        Object.assign(record, { clicked, skipped, broke, slow, problems: problems.slice(0, 20) })

        const fails = []
        if (laneClosed) fails.push('allowed by permissions.js but shows Lane closed')
        if (writesOnOpen.length) fails.push(`saved data just by opening the page: ${writesOnOpen.join(' | ')}`)
        if (m.textLength < 20) fails.push('page is blank')
        const raw = m.text.match(RAW_ERROR)
        if (raw) fails.push(`raw "${raw[0]}" shown to the user`)
        const db = databaseNamesIn(m.text)
        if (db.length) fails.push(`database name shown to the user: ${db.join(', ')}`)
        if (m.overflowPx > 1) fails.push(`scrolls sideways by ${m.overflowPx}px`)
        fails.push(...broke)
        fails.push(...problems.filter((p) => p.kind === 'uncaught').map((p) => `uncaught: ${p.text}`))
        if (LIVE) fails.push(...problems.filter((p) => p.kind !== 'uncaught').map((p) => `${p.kind}: ${p.text}`))
        const seriousAxe = (record.axe || []).filter((v) => ['critical', 'serious'].includes(v.impact))
        fails.push(...seriousAxe.map((v) => `axe ${v.impact}: ${v.id} (${v.nodes}) ${v.help}${v.where?.length ? ` · at ${v.where.join(' | ')}` : ''}`))
        record.result = fails.length ? 'FAIL' : (m.unnamed || problems.length || m.smallTargets || slow.length) ? 'WARN' : 'PASS'
        record.fails = fails

        record.blockedWrites = backend.writeCalls.length
        record.blockedWritePaths = [...new Set(backend.writeCalls.map((w) => `${w.method} ${w.path}`))]
        testInfo.annotations.push({ type: 'record', description: JSON.stringify(record) })
        expect(fails, `${persona.label} ${route.path} on ${device}`).toEqual([])
      })
    }
  })
}
