/**
 * runInBackground keeps work alive after the reply on Vercel (platform waitUntil) and never throws into a reply
 * that has already been sent. Runs with no network.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { runInBackground } from '../server/runInBackground.mjs'

const KEY = Symbol.for('@vercel/request-context')
afterEach(() => { delete globalThis[KEY] })

describe('runInBackground', () => {
  it('hands the work to the platform waitUntil when there is a request context', async () => {
    const kept = []
    globalThis[KEY] = { get: () => ({ waitUntil: (p) => kept.push(p) }) }
    const p = runInBackground(Promise.resolve('done'))
    assert.equal(kept.length, 1, 'registered with waitUntil')
    assert.equal(await kept[0], await p)
  })

  it('still runs the work when there is no platform hook (local server, tests)', async () => {
    let ran = false
    await runInBackground((async () => { ran = true })())
    assert.equal(ran, true)
  })

  it('a failure is logged, not thrown', async () => {
    const warns = []
    const orig = console.warn
    console.warn = (...a) => warns.push(a.join(' '))
    try {
      await assert.doesNotReject(runInBackground(Promise.reject(new Error('boom')), 'test'))
    } finally { console.warn = orig }
    assert.ok(warns.some((w) => /\[test\] failed after the reply.*boom/.test(w)))
  })

  it('a broken platform hook does not break the work', async () => {
    globalThis[KEY] = { get: () => { throw new Error('no context') } }
    await assert.doesNotReject(runInBackground(Promise.resolve(1)))
  })
})
