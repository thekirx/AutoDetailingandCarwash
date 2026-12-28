// Responsive contract for the three admin consoles (Owner, Assistant Super Admin, Branch Admin):
// phone through large desktop, the header must not collide with itself, nothing may overflow, header
// controls must be touch-sized, and every control must have an accessible name.
//   npx playwright test e2e/mock/admin-responsive --project=desktop-1440
import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '../fixtures/mockBackend.js'
import { ROLES } from '../../src/auth/permissions.js'

const OUT = path.resolve('docs/qa/full-system-2026-12-22/responsive')
const WIDTHS = [[320, 640], [360, 740], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1536, 864]]
const ROUTES = ['/operations/queue', '/operations/system', '/operations/finance', '/operations/history', '/operations/services', '/operations/pos', '/operations/crm', '/operations/payslips']
const ROLE_LIST = [[ROLES.SUPER_ADMIN, 'boss'], [ROLES.ASSISTANT_SUPER_ADMIN, 'asa'], [ROLES.ADMIN, 'admin']]

const profile = (role, id) => ({
  id: `system-${id}`, email: `${id}@fixture.example.invalid`, role, full_name: `Fixture ${id}`,
  branch_slug: role === ROLES.ADMIN ? 'bacoor' : null, permission_grants: {},
})

async function measureHeader(page) {
  return page.evaluate(() => {
    const header = document.querySelector('header.ops-inset-topbar')
    if (!header) return { missing: true }
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } }
    const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2
    const controls = [...header.querySelectorAll('button, a[href]')].filter(vis).map((el) => ({ name: (el.getAttribute('aria-label') || el.innerText || '').trim().slice(0, 24) || '(no name)', ...rect(el) }))
    // Painted title text: use a Range so text that spills out of its box is still measured.
    const texts = []
    const walker = document.createTreeWalker(header.querySelector('nav, p') ? header : header, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const n = walker.currentNode
      if (!n.nodeValue.trim() || n.parentElement.closest('button, a')) continue
      const range = document.createRange(); range.selectNodeContents(n)
      for (const r of range.getClientRects()) if (r.width > 0) texts.push({ text: n.nodeValue.trim().slice(0, 24), l: r.left, t: r.top, r: r.right, b: r.bottom })
    }
    const collisions = []
    for (const t of texts) for (const c of controls) if (hit(t, c)) collisions.push(`text "${t.text}" overlaps ${c.name}`)
    for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) if (hit(controls[i], controls[j])) collisions.push(`${controls[i].name} overlaps ${controls[j].name}`)
    const crumb = header.querySelector('nav[aria-label="Breadcrumb"]')
    const titleEl = crumb && crumb.lastElementChild
    const titleCut = titleEl ? titleEl.scrollHeight > titleEl.clientHeight + 1 || titleEl.scrollWidth > titleEl.clientWidth + 1 : false
    const titleW = titleEl ? Math.round(titleEl.getBoundingClientRect().width) : 0
    const tooSmall = controls.filter((c) => c.h < 40 || c.w < 40).map((c) => `${c.name} ${Math.round(c.w)}x${Math.round(c.h)}`)
    const offscreen = controls.filter((c) => c.r > innerWidth + 1 || c.l < -1).map((c) => c.name)
    const unnamedEls = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')].filter(vis).filter((el) => !el.closest('[aria-hidden="true"]') && el.getAttribute('tabindex') !== '-1').filter((el) => !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.textContent || el.value || el.getAttribute('alt') || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label') || el.getAttribute('placeholder') || '').toString().trim())
    const unnamed = unnamedEls.map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 2).join('.')}[${el.getAttribute('data-slot') || el.getAttribute('type') || ''}]`)
    return {
      titleCut, titleW, collisions, tooSmall, offscreen, unnamed, crumbLines: crumb ? Math.round(crumb.getBoundingClientRect().height / 16) : 0,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, headerH: Math.round(header.getBoundingClientRect().height),
    }
  })
}

for (const [role, id] of ROLE_LIST) {
  test.describe(`admin responsive: ${id} @desktop-only`, () => {
    test.use({ profile: profile(role, id) })
    for (const [w, h] of WIDTHS) {
      test(`${id} at ${w}px: header, overflow, tap targets, names`, async ({ page, backend }) => {
        test.setTimeout(240_000)
        await page.setViewportSize({ width: w, height: h })
        const issues = []
        for (const route of ROUTES) {
          await page.goto(route, { waitUntil: 'domcontentloaded' })
          await page.locator('header.ops-inset-topbar').waitFor({ timeout: 20_000 }).catch(() => {})
          await page.waitForTimeout(700)
          const m = await measureHeader(page)
          if (m.missing) { issues.push(`${route}: no header`); continue }
          if (m.collisions.length) issues.push(`${route}: header collision: ${[...new Set(m.collisions)].slice(0, 3).join('; ')}`)
          if (m.overflow > 1) issues.push(`${route}: horizontal overflow ${m.overflow}px`)
          if (m.tooSmall.length) issues.push(`${route}: header controls under 40px: ${m.tooSmall.join(', ')}`)
          if (m.offscreen.length) issues.push(`${route}: header controls off screen: ${m.offscreen.join(', ')}`)
          if (m.unnamed.length) issues.push(`${route}: unnamed controls: ${m.unnamed.join(' | ')}`)
          if (m.titleCut) issues.push(`${route}: page title is cut off (${m.titleW}px wide)`)
          if (m.crumbLines > 2) issues.push(`${route}: page title takes ${m.crumbLines} lines`)
          if (w === 390 || w === 1280) {
            fs.mkdirSync(OUT, { recursive: true })
            await page.screenshot({ path: path.join(OUT, `${id}-${w}-${route.split('/').pop()}.jpg`), type: 'jpeg', quality: 55 })
          }
        }
        expect(issues, `${id} at ${w}px`).toEqual([])
        expect(backend.calls.length).toBeGreaterThan(0)
      })
    }
  })
}
