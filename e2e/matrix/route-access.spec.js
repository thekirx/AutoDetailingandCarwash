// Route access matrix: every persona against every route the app declares, one test per route.
// Allowed routes must open; denied operations routes must show the "Lane closed" page; customer pages must
// send everyone but customers away (to /403 or sign-in). Generated from src/App.jsx + src/auth/permissions.js,
// so a new route or role is covered the moment it exists.
//
// The app decides access only after the profile has loaded, which on a real backend takes a moment, so each
// check waits for the decision (up to 15 s) instead of reading the URL at a fixed time.
import { test, expect } from '../fixtures/target.js'
import { routeCatalog } from '../lib/routeCatalog.js'
import { personas, mayOpen } from '../lib/personas.js'

const routes = routeCatalog().filter((r) => r.sample && r.kind !== 'catchall')
const opsRoutes = routes.filter((r) => r.layout === 'operations' && r.path !== '/operations')
const customerRoutes = routes.filter((r) => r.layout === 'customer' && r.kind === 'page')
const LIVE = (process.env.E2E_TARGET || 'mock') !== 'mock'
const DECIDE_MS = 15_000

const laneClosed = (page) => page.getByRole('heading', { name: 'Lane closed' })
const where = (page) => new URL(page.url()).pathname
const isLogin = (p) => /\/(operations\/login|signin)$/.test(p)

/** Waits until the page has made its access decision, then says what it decided. */
async function decision(page, url, expect) {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  const start = Date.now()
  const prefix = url.startsWith('/account') ? '/account' : '/operations'
  while (Date.now() - start < DECIDE_MS) {
    const p = where(page)
    if (p.includes('access-denied') || (await laneClosed(page).count())) return { outcome: 'denied', p }
    if (!p.startsWith(prefix) || isLogin(p) || p === '/403') return { outcome: 'away', p }
    // "open" = the screen rendered a real heading and is still here a moment later.
    if (expect === 'open' && (await page.locator('main h1, main h2, [role=main] h1').first().isVisible().catch(() => false))) {
      await page.waitForTimeout(500)
      if (!(await laneClosed(page).count()) && where(page) === p) return { outcome: 'open', p }
    }
    await page.waitForTimeout(250)
  }
  const p = where(page)
  return { outcome: (await laneClosed(page).count()) ? 'denied' : p.startsWith(prefix) ? 'open' : 'away', p, undecided: true }
}

for (const persona of personas({ perBranch: LIVE })) {
  test.describe(`access: ${persona.label}`, () => {
    test.use({ profile: persona.profile, persona })
    const staff = Boolean(persona.role) && persona.role !== 'customer'

    for (const r of opsRoutes) {
      const planned = mayOpen(persona, r.gate) ? 'opens' : staff ? 'shows Lane closed' : 'sends away'
      test(`${r.path} ${LIVE && staff ? 'follows the account permissions' : planned} @access @p:${persona.id}`, async ({ page, backend }) => {
        // Live: expectations come from the real account's role and grants, which the app itself follows.
        const allowed = mayOpen(persona, r.gate, LIVE ? backend.profileRow : null)
        const want = allowed ? 'open' : staff ? 'denied' : 'away'
        const got = await decision(page, r.sample, want)
        // A guest/customer may be shown Lane closed or sent to sign-in: both keep them out.
        const ok = got.outcome === want || (want === 'away' && got.outcome === 'denied')
        expect(ok, `${persona.label} on ${r.path}: expected ${want}, got ${got.outcome} at ${got.p}${got.undecided ? ' (no decision within 15 s)' : ''}`).toBe(true)
      })
    }

    for (const r of customerRoutes) {
      const want = persona.role === 'customer' ? 'open' : 'away'
      test(`${r.path} ${want === 'open' ? 'opens' : 'sends away'} @access @p:${persona.id}`, async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- requesting backend installs the session
        const got = await decision(page, r.sample, want)
        expect(got.outcome === want, `${persona.label} on ${r.path}: expected ${want}, got ${got.outcome} at ${got.p}${got.undecided ? ' (no decision within 15 s)' : ''}`).toBe(true)
      })
    }
  })
}
