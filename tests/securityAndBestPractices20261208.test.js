import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { readJsonBody, setCors } from '../server/httpUtil.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')

function mockRes() {
  const headers = {}
  return {
    headers,
    setHeader(k, v) {
      headers[k] = v
    },
  }
}

describe('2026-12-08 /find-bugs, /best-practices, and DevTools Hardening', () => {
  it('server/httpUtil.mjs only grants Access-Control-Allow-Credentials to trusted origins', () => {
    const trusted = mockRes()
    setCors(trusted, 'POST, OPTIONS', { headers: { origin: 'https://www.hakumautocare.com' } })
    assert.equal(trusted.headers['Access-Control-Allow-Origin'], 'https://www.hakumautocare.com')
    assert.equal(trusted.headers['Access-Control-Allow-Credentials'], 'true')

    const vercel = mockRes()
    setCors(vercel, 'POST, OPTIONS', { headers: { origin: 'https://hakumauto.vercel.app' } })
    assert.equal(vercel.headers['Access-Control-Allow-Origin'], 'https://hakumauto.vercel.app')
    assert.equal(vercel.headers['Access-Control-Allow-Credentials'], 'true')

    const untrusted = mockRes()
    setCors(untrusted, 'POST, OPTIONS', { headers: { origin: 'https://evil.example.com' } })
    assert.notEqual(
      untrusted.headers['Access-Control-Allow-Credentials'],
      'true',
      'Untrusted third-party origins must never receive Access-Control-Allow-Credentials: true',
    )
  })

  it('server/httpUtil.mjs readJsonBody enforces a payload size cap with HTTP 413', async () => {
    const req = new EventEmitter()
    req.destroy = () => {}
    const promise = readJsonBody(req, { maxBytes: 32 })
    req.emit('data', Buffer.from(JSON.stringify({ huge: 'x'.repeat(100) })))
    req.emit('end')
    await assert.rejects(
      () => promise,
      (err) => err?.status === 413 && /too large|payload/i.test(err?.message || ''),
    )
  })

  it('dataCenter, maintenanceSchedulesApi, and referral enforce is_archived=false on staff auth', () => {
    const dc = read('server/dataCenter.mjs')
    assert.match(dc, /requireActiveStaff|is_archived.*false/s, 'dataCenter.mjs must enforce is_archived = false on Super Admin auth')
    assert.doesNotMatch(
      dc,
      /\.from\('staff_profiles'\)\s*\.select\('id, role, is_active, full_name'\)\s*\.eq\('id', userData\.user\.id\)\s*\.eq\('is_active', true\)\s*\.maybeSingle\(\)/,
      'dataCenter.mjs must not bypass is_archived check in requireSuperAdmin',
    )

    const ms = read('server/maintenanceSchedulesApi.mjs')
    assert.match(ms, /resolveActiveStaff|eq\(['"]is_archived['"],\s*false\)/, 'maintenanceSchedulesApi.mjs must enforce is_archived = false')

    const ref = read('server/referral.mjs')
    assert.match(ref, /resolveActiveStaff|requireActiveStaff|eq\(['"]is_archived['"],\s*false\)/, 'referral.mjs must enforce is_archived = false')
  })

  it('VercelQuickRoleSwitcher stays below .cookie-consent on public pages while anchoring clear of it on /signin', () => {
    const css = read('src/styles.css')
    const cookieZMatch = css.match(/\.cookie-consent\s*\{[^}]*z-index\s*:\s*(\d+)/)
    const cookieZ = cookieZMatch ? Number(cookieZMatch[1]) : 80
    const src = read('src/components/VercelQuickRoleSwitcher.jsx')
    const swMatch = src.match(/z-\[(\d+)\]/)
    assert.ok(swMatch, 'VercelQuickRoleSwitcher must specify an explicit z-[N] layer')
    assert.ok(
      Number(swMatch[1]) < cookieZ,
      `VercelQuickRoleSwitcher z-[${swMatch[1]}] must stay below .cookie-consent (${cookieZ}) so public mobile cookie buttons stay unobstructed`,
    )
    assert.match(src, /isCustomerAuthPath/, 'VercelQuickRoleSwitcher must position clear of the bottom cookie bar on /signin and /signup')
  })

  it('bredesign.css styles PublicShopPage toolbar and category filter pills (.bd-blog-toolbar, .bd-blog-pills, .bd-pill)', () => {
    const css = read('src/styles/bredesign.css')
    assert.match(css, /\.bredesign\s+\.bd-blog-toolbar\s*\{/, 'bd-blog-toolbar must be styled in bredesign.css')
    assert.match(css, /\.bredesign\s+\.bd-blog-pills\s*\{[^}]*gap\s*:/s, 'bd-blog-pills must define flex gap spacing')
    assert.match(css, /\.bredesign\s+\.bd-pill\s*\{[^}]*padding\s*:/s, 'bd-pill must define pill padding and border')
    assert.match(css, /\.bredesign\s+\.bd-pill\.is-active\s*\{/, 'bd-pill.is-active must define active category contrast')
  })

  it('PublicShopPage reserves skeleton height while loading to prevent severe CLS', () => {
    const src = read('src/pages/PublicShopPage.jsx')
    assert.match(src, /liveLoading/, 'PublicShopPage must render a reserved loading state while live catalog fetches')
    assert.match(src, /min-h-\[540px\]|bd-shop-skeleton/, 'PublicShopPage must reserve grid height to avoid CLS')
  })

  it('PublicQueuePage wraps primary content in a semantic <main> landmark', () => {
    const src = read('src/pages/PublicQueuePage.jsx')
    assert.match(src, /<main\b/, 'PublicQueuePage must render a semantic <main> landmark')
  })

  it('package.json keeps build/CLI tools (shadcn, vite-plugin-pwa) in devDependencies, not runtime dependencies', () => {
    const pkg = JSON.parse(read('package.json'))
    assert.equal(pkg.dependencies?.shadcn, undefined, 'shadcn CLI must be in devDependencies')
    assert.equal(pkg.dependencies?.['vite-plugin-pwa'], undefined, 'vite-plugin-pwa must be in devDependencies')
  })
})
