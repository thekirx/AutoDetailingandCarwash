// D-082: the staff email addresses behind one-click demo sign-in must not be in anything a visitor downloads.
// The cards (name + hint) are public text; the addresses live on the server and are returned only to a key holder.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { handleDemoLoginRequest } from '../server/demoLoginApi.mjs'
import { CUSTOMER_DEMO_ACCOUNT, OPS_DEMO_ACCOUNTS } from '../src/lib/demoAccounts.js'
import { CUSTOMER_DEMO_CARD, OPS_DEMO_CARDS } from '../src/lib/demoAccountCards.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) yield* files(full)
    else if (/\.(js|jsx)$/.test(name)) yield full
  }
}

describe('no staff email address in the browser code', () => {
  it('only the server and scripts import demoAccounts.js; nothing under src/ does', () => {
    const importers = []
    for (const file of files(join(ROOT, 'src'))) {
      const rel = relative(ROOT, file).replace(/\\/g, '/')
      if (rel === 'src/lib/demoAccounts.js') continue
      if (/from\s+['"][^'"]*\/demoAccounts(\.js)?['"]/.test(readFileSync(file, 'utf8'))) importers.push(rel)
    }
    assert.deepEqual(importers, [])
  })

  it('the cards module holds no email address', () => {
    const text = readFileSync(join(ROOT, 'src/lib/demoAccountCards.js'), 'utf8')
    assert.equal(/@[a-z0-9-]+\.[a-z]{2,}/i.test(text), false)
    for (const card of [...OPS_DEMO_CARDS, CUSTOMER_DEMO_CARD]) assert.equal('email' in card, false, card.id)
  })

  it('the cards match the real accounts one for one (same ids, labels, hints, order)', () => {
    const pick = ({ id, label, hint }) => ({ id, label, hint })
    assert.deepEqual(OPS_DEMO_CARDS.map(({ id, label, hint }) => ({ id, label, hint })), OPS_DEMO_ACCOUNTS.map(pick))
    assert.deepEqual(pick(CUSTOMER_DEMO_CARD), pick(CUSTOMER_DEMO_ACCOUNT))
  })
})

describe('the server hands the address list only to a key holder', () => {
  const saved = {}
  beforeEach(() => {
    for (const k of ['DEMO_LOGIN_KEY_SHA256', 'DEMO_LOGIN_ENABLED']) saved[k] = process.env[k]
    delete process.env.DEMO_LOGIN_ENABLED
    process.env.DEMO_LOGIN_KEY_SHA256 = createHash('sha256').update('the-private-key').digest('hex')
  })
  afterEach(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v })

  async function call(body, host = 'hakumauto.vercel.app') {
    const res = { statusCode: 0, headers: {}, body: '', setHeader() {}, end(b = '') { this.body = b } }
    await handleDemoLoginRequest({ method: 'POST', headers: { host }, body, socket: { remoteAddress: '203.0.113.9' } }, res)
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null }
  }

  it('returns every id with its address when the key is right', async () => {
    const { status, json } = await call({ list: true, key: 'the-private-key' })
    assert.equal(status, 200)
    const byId = new Map(json.accounts.map((a) => [a.id, a.email]))
    for (const a of [...OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT]) assert.equal(byId.get(a.id), a.email, a.id)
    assert.equal(byId.has('qa-admin-bacoor'), false, 'QA accounts are never listed')
  })
  it('is a 404 with no key or a wrong key', async () => {
    assert.equal((await call({ list: true })).status, 404)
    assert.equal((await call({ list: true, key: 'nope' })).status, 404)
  })
  it('is a 404 on the main domain even with the key', async () => {
    assert.equal((await call({ list: true, key: 'the-private-key' }, 'www.hakumautocare.com')).status, 404)
  })
})
