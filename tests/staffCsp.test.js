// D-008: the staff system (/operations/*) runs under a script policy with no 'unsafe-inline'. The built pages hold
// no executable inline script and no inline handler, so nothing is lost; an injected <script> or onclick= is refused.
// Owner rule: the landing page and the other public pages keep the policy they had.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
const cspBlocks = vercel.headers.filter((b) => b.headers.some((h) => h.key === 'Content-Security-Policy'))
const cspOf = (b) => b.headers.find((h) => h.key === 'Content-Security-Policy').value
const staff = cspBlocks.find((b) => /^\/operations/.test(b.source))
const rest = cspBlocks.find((b) => b !== staff)

it('there is one policy for the staff system and one for everything else', () => {
  assert.equal(cspBlocks.length, 2)
  assert.ok(staff, 'a block for /operations')
  assert.match(rest.source, /\(\?!operations/, 'the other block must skip /operations so only one policy applies per page')
})

it('the staff policy has no unsafe-inline for scripts, and keeps what the app needs', () => {
  const csp = cspOf(staff)
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'(;|$)/)
  assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe-inline/)
  assert.match(csp, /style-src 'self' 'unsafe-inline'/)
  assert.match(csp, /connect-src[^;]*\.supabase\.co/)
  assert.match(csp, /worker-src 'self' blob:/)
  assert.match(csp, /frame-ancestors 'none'/)
})

it('the public pages keep exactly the policy they had (only the script rule differs)', () => {
  const pub = cspOf(rest)
  assert.match(pub, /script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'/)
  assert.equal(cspOf(staff), pub.replace("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", "script-src 'self' 'wasm-unsafe-eval'"))
})

it('every other security header still applies to every path', () => {
  const all = vercel.headers.find((b) => b.source === '/(.*)')
  const keys = all.headers.map((h) => h.key)
  for (const k of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy']) assert.ok(keys.includes(k), k)
  assert.equal(keys.includes('Content-Security-Policy'), false)
})

it('the built pages hold no executable inline script and no inline handler (so the strict policy costs nothing)', async () => {
  const { existsSync, readdirSync, statSync } = await import('node:fs')
  if (!existsSync('dist/index.html')) return
  const files = []
  ;(function walk(d) { for (const n of readdirSync(d)) { const p = `${d}/${n}`; statSync(p).isDirectory() ? walk(p) : n.endsWith('.html') && files.push(p) } })('dist')
  for (const f of files) {
    const t = readFileSync(f, 'utf8')
    for (const m of t.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\bsrc=/.test(m[1]) || /type="application\/(ld\+json|json)"/.test(m[1])) continue
      assert.fail(`${f}: executable inline script`)
    }
    assert.equal(/\son(click|load|error|submit|change|focus)=/i.test(t), false, `${f}: inline handler`)
  }
})
