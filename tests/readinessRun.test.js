/**
 * `npm run ready`: one command that answers "is the live system healthy right now?" with GO or NO-GO, so every session
 * starts and ends from the same facts. The runner is injected, so these tests need no network.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { READY_CHECKS, FULL_CHECKS, runReadiness } from '../scripts/qa/readiness.mjs'

const check = (id, extra = {}) => ({ id, label: id, cmd: ['node', `${id}.mjs`], ...extra })

describe('runReadiness', () => {
  it('GO when every required check exits 0', async () => {
    const r = await runReadiness({ checks: [check('a'), check('b')], run: async () => ({ code: 0, out: 'ok' }) })
    assert.equal(r.go, true)
    assert.deepEqual(r.results.map((x) => x.status), ['pass', 'pass'])
  })
  it('NO-GO when a required check exits non-zero, and it still runs the rest so one report shows everything', async () => {
    const seen = []
    const r = await runReadiness({
      checks: [check('a'), check('b'), check('c')],
      run: async (c) => { seen.push(c.id); return { code: c.id === 'b' ? 1 : 0, out: c.id === 'b' ? 'boom' : 'ok' } },
    })
    assert.equal(r.go, false)
    assert.deepEqual(seen, ['a', 'b', 'c'])
    assert.deepEqual(r.failed.map((x) => x.id), ['b'])
    assert.match(r.failed[0].detail, /boom/)
  })
  it('an advisory check that fails is a warning, not a NO-GO', async () => {
    const r = await runReadiness({ checks: [check('a'), check('adv', { advisory: true })], run: async (c) => ({ code: c.id === 'adv' ? 1 : 0, out: '' }) })
    assert.equal(r.go, true)
    assert.equal(r.results[1].status, 'warn')
  })
  it('a runner that throws (script missing, no network) is a failure, never a silent pass', async () => {
    const r = await runReadiness({ checks: [check('a')], run: async () => { throw new Error('ENOENT') } })
    assert.equal(r.go, false)
    assert.match(r.failed[0].detail, /ENOENT/)
  })
  it('no checks is NO-GO: nothing proved nothing', async () => {
    assert.equal((await runReadiness({ checks: [], run: async () => ({ code: 0, out: '' }) })).go, false)
  })
})

describe('the real check lists', () => {
  it('the quick list covers address parity, sign-up, API auth, QA footprint, RLS traffic and write policies', () => {
    const ids = READY_CHECKS.map((c) => c.id)
    for (const need of ['envs', 'signup', 'api-auth', 'qa-footprint', 'rls', 'writes']) assert.ok(ids.includes(need), need)
  })
  it('the full list adds the code gates', () => {
    const ids = FULL_CHECKS.map((c) => c.id)
    for (const need of ['unit', 'lint', 'build', 'secrets']) assert.ok(ids.includes(need), need)
  })
  it('every command points at a script that exists', async () => {
    const { existsSync } = await import('node:fs')
    for (const c of [...READY_CHECKS, ...FULL_CHECKS]) {
      const script = c.cmd.find((p) => /\.m?js$/.test(p))
      if (script) assert.ok(existsSync(script), `${c.id}: ${script}`)
    }
  })
})
