// Tab walk: the page walk photographs the first view of a page; this opens every tab inside it.
//   - every [role=tab] on every page a persona may open is pressed; each tab panel must render
//     (not blank, no raw error text, no sideways scroll, no uncaught error) and is photographed
//   - Finance is walked by address (?tab=<id>) for exactly the tabs visibleFinanceTabs() gives the
//     role, because its later tabs sit in a "More" menu, not in the tab rail; the page title must
//     name the tab, so a tab that silently falls back to Home fails
// Desktop and phone only: the other sizes add pictures, not new behaviour. Reads only; it never saves.
import path from 'node:path'
import { test, expect } from '../fixtures/target.js'
import { walkableRoutes } from '../lib/routeCatalog.js'
import { personas, screensFor } from '../lib/personas.js'
import { watchPage, measure, axeScan, galleryDir, slug, RAW_ERROR, databaseNamesIn } from '../lib/inspect.js'
import { visibleFinanceTabs } from '../../src/lib/financeCorporate.js'

// D-148: serious and critical axe findings fail a tab, as they do on the page walk. Only a scan that
// really could not run leaves the result empty, and then the report says so.
const seriousAxeFails = (axe) =>
  (axe || [])
    .filter((v) => ['critical', 'serious'].includes(v.impact))
    .map((v) => `axe ${v.impact}: ${v.id} (${v.nodes}) ${v.help}${v.where?.length ? ` · at ${v.where.join(' | ')}` : ''}`)

const LIVE = (process.env.E2E_TARGET || 'mock') !== 'mock'
const DEVICES = new Set(['desktop-1440', 'iphone-390'])
const MAX_TABS = 20

async function checkView(page, problems, { phone, since }) {
  const m = await measure(page, { phone })
  const fails = []
  if (m.textLength < 20) fails.push('tab is blank')
  const raw = m.text.match(RAW_ERROR)
  if (raw) fails.push(`raw "${raw[0]}" shown to the user`)
  const db = databaseNamesIn(m.text)
  if (db.length) fails.push(`database name shown to the user: ${db.join(', ')}`)
  if (m.overflowPx > 1) fails.push(`scrolls sideways by ${m.overflowPx}px`)
  const fresh = problems.slice(since)
  fails.push(...fresh.filter((p) => p.kind === 'uncaught').map((p) => `uncaught: ${p.text}`))
  if (LIVE) fails.push(...fresh.filter((p) => p.kind !== 'uncaught').map((p) => `${p.kind}: ${p.text}`))
  return { m, fails }
}

async function photograph(page, rel) {
  await page.screenshot({ path: path.join(galleryDir(), rel), type: 'jpeg', quality: 60, fullPage: true }).catch(() => {})
  return rel.replace(/\\/g, '/')
}

for (const persona of personas({ perBranch: LIVE })) {
  const pages = persona.role ? screensFor(persona, walkableRoutes()) : []
  if (!pages.length) continue

  test.describe(`tabs: ${persona.label}`, () => {
    test.use({ profile: persona.profile, persona })

    for (const route of pages.filter((r) => r.path !== '/operations/finance')) {
      test(`${route.path} tabs @tabs @p:${persona.id}`, async ({ page, backend }, testInfo) => {
        void backend // signs the persona in (mocked) or attaches the saved session (live)
        const device = testInfo.project.name
        test.skip(!DEVICES.has(device), 'tabs are walked on desktop-1440 and iphone-390')
        test.setTimeout(120_000)
        const phone = (testInfo.project.use.viewport?.width ?? 1280) < 600
        const problems = watchPage(page)
        await page.goto(route.sample, { waitUntil: 'domcontentloaded' })
        await page.locator('h1, main, [role=main]').first().waitFor({ timeout: 20_000 }).catch(() => {})
        await page.waitForTimeout(600)
        const tabs = page.locator('main [role=tab]:visible, [role=main] [role=tab]:visible')
        const names = []
        for (let i = 0; i < Math.min(await tabs.count(), MAX_TABS); i++) {
          const n = ((await tabs.nth(i).innerText({ timeout: 1500 }).catch(() => '')) || (await tabs.nth(i).getAttribute('aria-label')) || '').replace(/\s+/g, ' ').trim()
          if (n && !names.includes(n)) names.push(n)
        }
        test.skip(!names.length, 'page has no tabs')

        const allFails = []
        for (const name of names) {
          const since = problems.length
          const tab = page.locator('main [role=tab]:visible, [role=main] [role=tab]:visible').filter({ hasText: name }).first()
          if (!(await tab.count()) || (await tab.isDisabled().catch(() => true))) continue
          await tab.click({ timeout: 3000 }).catch(() => {})
          await page.waitForTimeout(700)
          const { m, fails } = await checkView(page, problems, { phone, since })
          const axe = await axeScan(page).catch((e) => [{ id: 'axe-error', impact: 'minor', help: String(e.message).slice(0, 120), nodes: 0 }])
          fails.push(...seriousAxeFails(axe))
          const screenshot = await photograph(page, path.join(device, persona.id, `${slug(route.path)}--tab-${slug('/' + name).slice(0, 40)}.jpg`))
          const record = {
            persona: persona.id, label: persona.label, role: persona.role, branch: persona.branch,
            route: route.path, url: `${route.sample}#tab=${name}`, tab: name, device, component: route.component, gate: route.gate,
            title: m.title, h1: m.h1, overflowPx: m.overflowPx, unnamed: m.unnamed, smallTargets: m.smallTargets, smallList: m.smallList,
            controls: m.controls, screenshot, axe, clicked: [name], skipped: [], broke: [], slow: [],
            problems: problems.slice(since, since + 20), result: fails.length ? 'FAIL' : 'PASS', fails, blockedWrites: 0,
          }
          testInfo.annotations.push({ type: 'record', description: JSON.stringify(record) })
          allFails.push(...fails.map((f) => `${name}: ${f}`))
        }
        expect(allFails, `${persona.label} ${route.path} tabs on ${device}`).toEqual([])
      })
    }

    const financeTabs = visibleFinanceTabs(persona.profile)
    if (!pages.some((r) => r.path === '/operations/finance') || !financeTabs.length) return

    test(`/operations/finance every tab @tabs @finance @p:${persona.id}`, async ({ page, backend }, testInfo) => {
        void backend // signs the persona in (mocked) or attaches the saved session (live)
      const device = testInfo.project.name
      test.skip(!DEVICES.has(device), 'tabs are walked on desktop-1440 and iphone-390')
      test.setTimeout(180_000)
      const phone = (testInfo.project.use.viewport?.width ?? 1280) < 600
      const problems = watchPage(page)
      const allFails = []
      for (const t of financeTabs) {
        const since = problems.length
        const url = `/operations/finance?tab=${t.id}`
        await page.goto(url, { waitUntil: 'domcontentloaded' })
        await page.locator('h1').first().waitFor({ timeout: 20_000 }).catch(() => {})
        await page.waitForTimeout(900)
        const { m, fails } = await checkView(page, problems, { phone, since })
        const axe = await axeScan(page).catch((e) => [{ id: 'axe-error', impact: 'minor', help: String(e.message).slice(0, 120), nodes: 0 }])
        fails.push(...seriousAxeFails(axe))
        // The title names the tab; a tab the role was promised but not given falls back to Home.
        if (!m.h1.some((h) => h.includes(t.label))) fails.push(`title is "${m.h1.join(' / ')}", expected "${t.label}"`)
        const screenshot = await photograph(page, path.join(device, persona.id, `operations-finance--tab-${t.id}.jpg`))
        const record = {
          persona: persona.id, label: persona.label, role: persona.role, branch: persona.branch,
          route: '/operations/finance', url, tab: t.label, device, component: 'FinancePage', gate: 'finance',
          title: m.title, h1: m.h1, overflowPx: m.overflowPx, unnamed: m.unnamed, smallTargets: m.smallTargets, smallList: m.smallList,
          controls: m.controls, screenshot, axe, clicked: [], skipped: [], broke: [], slow: [],
          problems: problems.slice(since, since + 20), result: fails.length ? 'FAIL' : 'PASS', fails, blockedWrites: 0,
        }
        testInfo.annotations.push({ type: 'record', description: JSON.stringify(record) })
        allFails.push(...fails.map((f) => `${t.id}: ${f}`))
      }
      expect(allFails, `${persona.label} Finance tabs on ${device}`).toEqual([])
    })
  })
}
