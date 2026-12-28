import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import * as demoSignInMod from '../src/lib/demoSignIn.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')

describe('2026-12-08 Full E2E & UI Audit Fixes', () => {
  it('PushToggle honors explicit dark surface and FloorAppShell passes surface="dark" without white-on-white override', () => {
    const pushToggle = read('src/components/PushToggle.jsx')
    assert.match(
      pushToggle,
      /surface\s*===\s*['"]dark['"]\s*\?\s*false/,
      'PushToggle must honor explicit surface="dark" even when audience="ops"',
    )
    const layout = read('src/layouts/OperationsLayout.jsx')
    assert.match(
      layout,
      /floor-topbar[\s\S]*?<PushToggle[^>]*surface="dark"/,
      'FloorAppShell dark navy topbar must pass surface="dark" to PushToggle',
    )
    const daylightCss = read('src/styles/ops-daylight.css')
    assert.doesNotMatch(
      daylightCss,
      /\.floor-daylight\s+\.floor-topbar\s+button\s*\{\s*color:\s*#fff;\s*\}/,
      'ops-daylight.css must not force #fff text onto white .push-chip-on/.push-chip-ops buttons',
    )
  })

  it('CookieConsent suppresses itself on /operations/* and /queue/*/tv but remains active on public/customer routes', async () => {
    const src = read('src/components/CookieConsent.jsx')
    assert.match(src, /shouldSuppressCookieConsent/, 'CookieConsent should use a pure shouldSuppressCookieConsent helper')
    const { shouldSuppressCookieConsent } = await import('../src/lib/cookieConsent.js')
    assert.equal(typeof shouldSuppressCookieConsent, 'function')
    assert.equal(shouldSuppressCookieConsent('/operations/login'), true)
    assert.equal(shouldSuppressCookieConsent('/operations/queue'), true)
    assert.equal(shouldSuppressCookieConsent('/operations'), true)
    assert.equal(shouldSuppressCookieConsent('/queue/bacoor/tv'), true)
    assert.equal(shouldSuppressCookieConsent('/'), false)
    assert.equal(shouldSuppressCookieConsent('/services/ceramic'), false)
    assert.equal(shouldSuppressCookieConsent('/signin'), false)
    assert.equal(shouldSuppressCookieConsent('/account'), false)
  })

  it('bredesign .bd-btn enforces single-line CTA labels (no desktop button wrap)', () => {
    const css = read('src/styles/bredesign.css')
    const block = css.match(/\.bredesign\s+\.bd-btn\s*\{[^}]*\}/)?.[0] || ''
    assert.match(block, /white-space:\s*nowrap/, '.bredesign .bd-btn must set white-space: nowrap')
  })

  it('test-ops-crud.mjs cleans up leaked crudtest-% branches in cleanupSmoke', () => {
    const crudScript = read('scripts/test-ops-crud.mjs')
    assert.match(crudScript, /crudtest-%/, 'cleanupSmoke must delete leftover crudtest-% branches')
  })

  it('demoSignIn deepens host gating through isDemoSite and exposes switchToDemoAccount for all 3 demo surfaces', async () => {
    const src = read('src/lib/demoSignIn.js')
    assert.match(src, /isDemoSite/, 'demoSignIn.js must delegate host checking to isDemoSite from demoLogin.js')
    assert.equal(typeof demoSignInMod.switchToDemoAccount, 'function', 'demoSignIn.js must export switchToDemoAccount')

    // Verify switchToDemoAccount refuses non-demo hosts (www.hakumautocare.com)
    const prevWin = globalThis.window
    const prevStorage = globalThis.localStorage
    try {
      const store = new Map()
      globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
      globalThis.window = { location: { hostname: 'www.hakumautocare.com', href: 'https://www.hakumautocare.com/operations/login' } }
      await assert.rejects(
        () => demoSignInMod.switchToDemoAccount('boss', { supabaseClient: {}, navigate: () => {} }),
        /locked|disabled|not allowed/i,
      )
    } finally {
      globalThis.window = prevWin
      globalThis.localStorage = prevStorage
    }

    // Verify switchToDemoAccount works cleanly on hakumauto.vercel.app for staff and customer
    const calls = []
    const prevWin2 = globalThis.window
    const prevStorage2 = globalThis.localStorage
    const prevFetch = globalThis.fetch
    try {
      const store = new Map()
      globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
      globalThis.window = { location: { hostname: 'hakumauto.vercel.app', href: 'https://hakumauto.vercel.app/operations/queue' } }
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ email: 'admin@hakumautocare.com', access_token: 'tok-a', refresh_token: 'tok-r' }),
      })
      const fakeSupabase = {
        auth: {
          setSession: async (tokens) => {
            calls.push({ type: 'setSession', tokens })
            return { error: null }
          },
        },
      }
      const resOps = await demoSignInMod.switchToDemoAccount('admin', {
        supabaseClient: fakeSupabase,
        navigate: (dest) => calls.push({ type: 'navigate', dest }),
      })
      assert.equal(resOps.destination, '/operations')
      assert.deepEqual(calls[0], { type: 'setSession', tokens: { access_token: 'tok-a', refresh_token: 'tok-r' } })
      assert.deepEqual(calls[1], { type: 'navigate', dest: '/operations' })

      const resCust = await demoSignInMod.switchToDemoAccount('customer', {
        supabaseClient: fakeSupabase,
        navigate: (dest) => calls.push({ type: 'navigate', dest }),
      })
      assert.equal(resCust.destination, '/account')
    } finally {
      globalThis.window = prevWin2
      globalThis.localStorage = prevStorage2
      globalThis.fetch = prevFetch
    }
  })

  it('VercelQuickRoleSwitcher is strictly gated to demo hosts, mounted in App.jsx, and uses no raw hex colors', () => {
    const switcherPath = join(ROOT, 'src/components/VercelQuickRoleSwitcher.jsx')
    assert.equal(existsSync(switcherPath), true, 'VercelQuickRoleSwitcher.jsx must exist')
    const switcherSrc = read('src/components/VercelQuickRoleSwitcher.jsx')
    assert.match(switcherSrc, /isDemoLoginVisible\s*\(\s*\)/)
    assert.match(switcherSrc, /if\s*\(\s*!isDemoLoginVisible\(\s*\)\s*\)\s*return\s+null/)
    assert.match(switcherSrc, /OPS_DEMO_CARDS/) // names only; the addresses are not in the browser code (D-082)
    assert.match(switcherSrc, /CUSTOMER_DEMO_CARD/)
    assert.match(switcherSrc, /switchToDemoAccount/)
    assert.match(switcherSrc, /data-testid="vercel-quick-role-switcher"/)
    assert.doesNotMatch(switcherSrc, /#[0-9a-fA-F]{3,8}\b/, 'No raw hex literals in VercelQuickRoleSwitcher.jsx')

    const appSrc = read('src/App.jsx')
    assert.match(appSrc, /VercelQuickRoleSwitcher/)

    const loginSrc = read('src/pages/LoginPage.jsx')
    assert.match(loginSrc, /switchToDemoAccount/)
    const custSignInSrc = read('src/pages/CustomerSignInPage.jsx')
    assert.match(custSignInSrc, /switchToDemoAccount/)
  })
})
