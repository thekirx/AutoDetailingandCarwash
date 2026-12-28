// The pure half of `npm run probe:envs` (scripts/qa/envProbe.mjs): what to look for in a site's public JavaScript.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { describe, it } from 'node:test'
import { assetRefs, findGateKey, staffEmailsIn, verdictFor } from '../scripts/qa/envProbe.mjs'

const sha = (s) => createHash('sha256').update(s).digest('hex')
const KEY = 'Zk3Q9mXw1TnPv7LsRb2YcA8dEfGh4JiKo5MuNq6WxVy' // 43 chars, a made-up key for this test only

describe('findGateKey: is the QA key readable in a site\'s public JavaScript?', () => {
  it('finds a 43-character token whose SHA-256 is the gate hash', () => {
    assert.equal(KEY.length, 43)
    const js = `export const A="hello";const k="${KEY}";const z="other"`
    assert.deepEqual(findGateKey(js, sha(KEY)), { found: true, fingerprint: sha(KEY).slice(0, 8), token: KEY })
  })
  it('does not match a token that merely looks like a key', () => {
    const js = `const k="${KEY.replace('Z', 'Y')}"`
    assert.deepEqual(findGateKey(js, sha(KEY)), { found: false })
  })
  it('ignores a longer run of key characters that only contains 43 of them', () => {
    assert.deepEqual(findGateKey(`x="${KEY}abc"`, sha(KEY)), { found: false })
  })
  it('a bad hash never throws', () => {
    assert.deepEqual(findGateKey('abc', ''), { found: false })
  })
})

describe('staffEmailsIn', () => {
  it('lists distinct addresses on the shop domain, sorted', () => {
    const js = 'a="bossmich@hakumautocare.com";b="admin@hakumautocare.com";c="bossmich@hakumautocare.com";d="x@example.com"'
    assert.deepEqual(staffEmailsIn(js, 'hakumautocare.com'), ['admin@hakumautocare.com', 'bossmich@hakumautocare.com'])
  })
})

describe('assetRefs', () => {
  it('finds script files named inside a Vite bundle and in index.html', () => {
    const js = 'm.f=["assets/Foo-AbC123.js","assets/Bar-xyZ_9.js"];import("./Baz-1a2b3c.js")'
    const html = '<script type="module" src="/assets/index-Q1.js"></script><link rel="modulepreload" href="/assets/react-vendor-Z.js">'
    assert.deepEqual(assetRefs(js), ['assets/Bar-xyZ_9.js', 'assets/Baz-1a2b3c.js', 'assets/Foo-AbC123.js'])
    assert.deepEqual(assetRefs(html), ['assets/index-Q1.js', 'assets/react-vendor-Z.js'])
  })
})

describe('verdictFor: what each address is allowed to show', () => {
  const ok = { demoLoginStatus: 404, keyPublished: true, keyAccepted: false }
  it('the main domain passes only when demo-login is closed (404) even with the key', () => {
    assert.equal(verdictFor({ kind: 'main', ...ok }).pass, true)
    assert.equal(verdictFor({ kind: 'main', demoLoginStatus: 200, keyPublished: true, keyAccepted: true }).pass, false)
  })
  it('the Vercel link passes with the door gated: key private, or not accepted', () => {
    assert.equal(verdictFor({ kind: 'vercel', demoLoginStatus: 404, keyPublished: false, keyAccepted: false }).pass, true)
    assert.equal(verdictFor({ kind: 'vercel', demoLoginStatus: 404, keyPublished: true, keyAccepted: false }).pass, true)
  })
  it('the Vercel link FAILS when a key anyone can read opens the door', () => {
    const v = verdictFor({ kind: 'vercel', demoLoginStatus: 404, keyPublished: true, keyAccepted: true })
    assert.equal(v.pass, false)
    assert.match(v.reason, /public/i)
  })
})

describe('makeQaKey: a new private key and the hash Vercel needs', () => {
  it('makes a 43-character key and its SHA-256, a different one each time', async () => {
    const { makeQaKey } = await import('../scripts/qa/envProbe.mjs')
    const a = makeQaKey()
    const b = makeQaKey()
    assert.equal(a.key.length, 43)
    assert.equal(a.hash, sha(a.key))
    assert.notEqual(a.key, b.key)
    assert.deepEqual(findGateKey(`x="${a.key}"`, a.hash).found, true)
  })
})

describe('verdictFor: a retired key that still works', () => {
  it('the Vercel link FAILS while a key that was retired is still accepted, even if it is no longer published', () => {
    const v = verdictFor({ kind: 'vercel', demoLoginStatus: 404, keyPublished: false, keyAccepted: false, oldKeyAccepted: true })
    assert.equal(v.pass, false)
    assert.match(v.reason, /old key|retired/i)
  })
  it('passes when the retired key is refused', () => {
    assert.equal(verdictFor({ kind: 'vercel', demoLoginStatus: 404, keyPublished: false, keyAccepted: false, oldKeyAccepted: false }).pass, true)
  })
})

describe('D-082: staff addresses in the public JavaScript', () => {
  it('the footer and contact addresses are public on purpose and do not count', async () => {
    const { leakedStaffEmails } = await import('../scripts/qa/envProbe.mjs')
    assert.deepEqual(leakedStaffEmails(['admin@hakumautocare.com', 'sales@hakumautocare.com', 'you@hakumautocare.com']), [])
  })
  it('any other shop address counts as a leak', async () => {
    const { leakedStaffEmails } = await import('../scripts/qa/envProbe.mjs')
    assert.deepEqual(leakedStaffEmails(['admin@hakumautocare.com', 'bossmich@hakumautocare.com', 'tl.batangas@hakumautocare.com']), ['bossmich@hakumautocare.com', 'tl.batangas@hakumautocare.com'])
  })
  it('a leak fails both addresses', () => {
    for (const kind of ['main', 'vercel']) {
      const r = verdictFor({ kind, demoLoginStatus: 404, keyPublished: false, keyAccepted: false, staffEmailsLeaked: 2 })
      assert.equal(r.pass, false, kind)
      assert.match(r.reason, /staff email/i)
    }
  })
})
