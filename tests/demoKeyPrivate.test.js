// D-081: the QA key for one-click demo sign-in must never be readable by a visitor.
// On 25 Dec the key was found written in the public JavaScript and the Vercel link accepted it.
// The cards and the QA Switch stay visible on *.vercel.app; clicking one needs a key the tester was given.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { handleDemoLoginRequest } from '../server/demoLoginApi.mjs'
import * as demoLogin from '../src/lib/demoLogin.js'
import { demoSignIn, isDemoLoginVisible } from '../src/lib/demoSignIn.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// SHA-256 of the key that was public until 25 Dec. The hash is safe to keep; it cannot be turned back into the key.
const BURNED_HASH = '24e914e1f6c13f47568d7676f8be96c5ede6f5acb64d788a58c5732f68feaae7'

function* sourceFiles(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) yield* sourceFiles(full)
    else if (/\.(js|jsx|mjs|json|html)$/.test(name)) yield full
  }
}

describe('no readable QA key in anything a visitor downloads', () => {
  it('demoLogin.js exports no default key', () => {
    assert.equal('DEFAULT_QA_KEY' in demoLogin, false)
  })

  it('no 43-character token in src/, api/ or public/ hashes to the old gate hash', () => {
    const hits = []
    for (const dir of ['src', 'api', 'public']) {
      for (const file of sourceFiles(join(ROOT, dir))) {
        for (const token of new Set(readFileSync(file, 'utf8').match(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g) || [])) {
          if (createHash('sha256').update(token).digest('hex') === BURNED_HASH) hits.push(file.replace(ROOT, ''))
        }
      }
    }
    assert.deepEqual(hits, [])
  })

  it('the server has no built-in fallback hash: without DEMO_LOGIN_KEY_SHA256 the door is shut', () => {
    assert.equal(readFileSync(join(ROOT, 'server/demoLoginApi.mjs'), 'utf8').includes(BURNED_HASH), false)
  })
})

describe('server fails closed', () => {
  const saved = {}
  beforeEach(() => { for (const k of ['DEMO_LOGIN_KEY_SHA256', 'DEMO_LOGIN_ENABLED']) saved[k] = process.env[k]; delete process.env.DEMO_LOGIN_ENABLED })
  afterEach(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v })

  async function check(key) {
    const res = { statusCode: 0, headers: {}, body: '', setHeader() {}, end(b = '') { this.body = b } }
    await handleDemoLoginRequest({ method: 'POST', headers: { host: 'hakumauto.vercel.app' }, body: { key, check: true }, socket: { remoteAddress: '203.0.113.9' } }, res)
    return res.statusCode
  }

  it('is a 404 for every key when no key hash is configured', async () => {
    delete process.env.DEMO_LOGIN_KEY_SHA256
    assert.equal(await check('any-key-at-all'), 404)
  })
  it('is a 404 when the configured hash is not a SHA-256 (typo, empty)', async () => {
    for (const bad of ['', 'abc', 'z'.repeat(64)]) {
      process.env.DEMO_LOGIN_KEY_SHA256 = bad
      assert.equal(await check('any-key-at-all'), 404, `hash "${bad.slice(0, 8)}"`)
    }
  })
  it('opens only for the key whose hash is configured', async () => {
    process.env.DEMO_LOGIN_KEY_SHA256 = createHash('sha256').update('the-private-key').digest('hex')
    assert.equal(await check('the-private-key'), 200)
    assert.equal(await check('the-private-key '), 404)
  })
})

describe('the Vercel link shows easy login but holds no key of its own', () => {
  function withBrowser(host, fn) {
    const store = new Map()
    const saved = { window: globalThis.window, localStorage: globalThis.localStorage, fetch: globalThis.fetch }
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
    globalThis.window = { location: { hostname: host, href: `https://${host}/operations/login` } }
    return Promise.resolve(fn(store)).finally(() => Object.assign(globalThis, saved))
  }

  it('cards are visible on a *.vercel.app host and nothing is stored', () =>
    withBrowser('hakumauto.vercel.app', (store) => {
      assert.equal(isDemoLoginVisible(), true)
      assert.equal(store.size, 0, 'no key is put into storage by the page itself')
    }))

  it('a click without a key says what to do, instead of a dead end', () =>
    withBrowser('hakumauto.vercel.app', async () => {
      globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({ error: 'Not found' }) })
      await assert.rejects(() => demoSignIn('boss'), /\?qa=/)
    }))
})
