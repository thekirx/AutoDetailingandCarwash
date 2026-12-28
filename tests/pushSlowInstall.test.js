import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it, mock } from 'node:test'
import { ensurePushServiceWorker } from '../src/lib/push.js'

// D-101: the first visit installs the offline cache before the service worker is ready.
// On a slow phone that took longer than the 12 s push opt-in waited, so "Enable alerts"
// failed with "Service worker did not start".
describe('push opt-in waits for a slow first install (D-101)', () => {
  it('still resolves when the service worker becomes active after 13 seconds', async () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      const listeners = new Set()
      const installing = {
        state: 'installing',
        addEventListener: (_t, fn) => listeners.add(fn),
        removeEventListener: (_t, fn) => listeners.delete(fn),
      }
      const reg = { active: null, installing, waiting: null }
      let resolveReady
      const sw = {
        getRegistration: async () => reg,
        register: async () => reg,
        ready: new Promise((r) => { resolveReady = r }),
      }
      const p = ensurePushServiceWorker(sw)
      let settled = null
      p.then(() => { settled = 'ok' }, (e) => { settled = e.message })
      for (let s = 0; s < 13; s += 1) {
        await new Promise((r) => setImmediate(r))
        mock.timers.tick(1000)
      }
      await new Promise((r) => setImmediate(r))
      assert.equal(settled, null, `gave up before the install finished: ${settled}`)
      installing.state = 'activated'
      reg.active = installing
      reg.installing = null
      for (const fn of [...listeners]) fn()
      resolveReady(reg)
      for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r))
      assert.equal(settled, 'ok')
    } finally {
      mock.timers.reset()
    }
  })
})

describe('offline cache stays small (D-101)', () => {
  const config = fs.readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
  const globLine = config.match(/globPatterns:\s*\[([^\]]*)\]/)?.[1] || ''

  it('does not download every photo up front', () => {
    assert.ok(globLine, 'globPatterns not found')
    assert.doesNotMatch(globLine, /webp|png|jpe?g/, `photos are precached: ${globLine}`)
  })

  it('caches photos as they are viewed instead', () => {
    assert.match(config, /request\.destination === 'image'[\s\S]{0,200}handler: 'CacheFirst'/)
    assert.match(config, /cacheName: 'hakum-images'[\s\S]{0,200}maxEntries:/)
  })
})
