import assert from 'node:assert/strict'
import { describe, it, before, after } from 'node:test'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

/**
 * The built bundle ships to every browser. It may contain the public Supabase anon key
 * (that is its job) but never a service-role key, a Supabase access token (sbp_...) or
 * any other privileged JWT. scripts/check-bundle-secrets.mjs decodes each JWT it finds
 * and decides by role, so the real anon key does not trip it and a leaked service key does.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const script = join(root, 'scripts', 'check-bundle-secrets.mjs')

function jwt(payload) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.${'s'.repeat(43)}`
}

let dir
function scan(files) {
  const d = mkdtempSync(join(dir, 'case-'))
  mkdirSync(join(d, 'assets'))
  for (const [name, body] of Object.entries(files)) writeFileSync(join(d, 'assets', name), body)
  return spawnSync(process.execPath, [script, d], { encoding: 'utf8' })
}

describe('bundle secret scan', () => {
  before(() => { dir = mkdtempSync(join(tmpdir(), 'bundle-scan-')) })
  after(() => { rmSync(dir, { recursive: true, force: true }) })

  it('passes a clean bundle', () => {
    assert.equal(scan({ 'a.js': 'console.log("hello")' }).status, 0)
  })

  it('passes a bundle that contains only the public anon key', () => {
    const anon = jwt({ role: 'anon', ref: 'abcdefghijklmnopqrst', exp: 4102444800 })
    assert.equal(scan({ 'a.js': `const k="${anon}"` }).status, 0)
  })

  it('fails when a service_role JWT is present', () => {
    const svc = jwt({ role: 'service_role', ref: 'abcdefghijklmnopqrst', exp: 4102444800 })
    const r = scan({ 'a.js': `const k="${svc}"` })
    assert.equal(r.status, 1)
    assert.match(r.stdout + r.stderr, /service_role/)
  })

  it('fails on a Supabase access token', () => {
    // Built at run time so no token-shaped literal sits in the source (GitHub push protection blocks one, even a fake).
    const fake = ['sbp', '0123456789'.repeat(4)].join('_')
    const r = scan({ 'a.js': `const t="${fake}"` })
    assert.equal(r.status, 1)
    assert.match(r.stdout + r.stderr, /sbp_/)
  })

  it('fails on the service-role environment variable name', () => {
    assert.equal(scan({ 'a.js': 'process.env.SUPABASE_SERVICE_ROLE_KEY' }).status, 1)
  })

  it('fails on a JWT whose payload cannot be read (unknown privilege)', () => {
    const odd = `eyJ${'a'.repeat(40)}.eyJ${'b'.repeat(40)}.${'c'.repeat(30)}`
    assert.equal(scan({ 'a.js': `const k="${odd}"` }).status, 1)
  })

  it('never prints the secret itself', () => {
    const svc = jwt({ role: 'service_role', ref: 'abcdefghijklmnopqrst', exp: 4102444800 })
    const r = scan({ 'a.js': `const k="${svc}"` })
    assert.ok(!(r.stdout + r.stderr).includes(svc.split('.')[2]), 'signature part must not be echoed')
  })
})
