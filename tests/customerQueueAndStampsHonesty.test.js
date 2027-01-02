import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stampsPanelState } from '../src/lib/loyaltyLogic.js'
import { canClaimBayClear } from '../src/lib/customerQueueView.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')

/** D-145: "Stamps are paused" was shown whenever loyalty was missing from a partial answer. */
describe('D-145: stamps are paused only when the shop switched them off', () => {
  it('no answer yet is loading, not paused', () => {
    assert.equal(stampsPanelState(null), 'loading')
  })
  it('an answer without loyalty is a failed load, to retry', () => {
    assert.equal(stampsPanelState({ vehicles: [] }), 'unavailable')
  })
  it('stamps off is the only paused state', () => {
    assert.equal(stampsPanelState({ loyalty: { stampsEnabled: false } }), 'paused')
  })
  it('stamps on (or unspecified) shows the card', () => {
    assert.equal(stampsPanelState({ loyalty: { stampsEnabled: true } }), 'on')
    assert.equal(stampsPanelState({ loyalty: {} }), 'on')
  })
  it('the rewards page uses it and no longer pauses on a missing loyalty block', () => {
    const page = read('src/pages/CustomerLoyaltyPage.jsx')
    assert.match(page, /stampsPanelState\(/)
    assert.match(page, /Could not load your stamps/)
  })
})

/** D-144: the queue said "Bay is clear" before a branch was chosen or its counts arrived. */
describe('D-144: the queue never says the bay is clear without a branch and its counts', () => {
  const counts = { bacoor: { total: 0 } }
  it('needs a chosen branch', () => {
    assert.equal(canClaimBayClear({ selectedSlug: '', countsBySlug: counts, loading: false }), false)
  })
  it('needs that branch counts to have arrived', () => {
    assert.equal(canClaimBayClear({ selectedSlug: 'batangas', countsBySlug: counts, loading: false }), false)
  })
  it('not while loading', () => {
    assert.equal(canClaimBayClear({ selectedSlug: 'bacoor', countsBySlug: counts, loading: true }), false)
  })
  it('a chosen branch with real zero counts is clear', () => {
    assert.equal(canClaimBayClear({ selectedSlug: 'bacoor', countsBySlug: counts, loading: false }), true)
  })
  it('a branch with cars is not clear', () => {
    assert.equal(canClaimBayClear({ selectedSlug: 'bacoor', countsBySlug: { bacoor: { total: 2 } }, loading: false }), false)
  })
  it('the queue page uses it', () => {
    assert.match(read('src/pages/CustomerQueuePage.jsx'), /canClaimBayClear\(/)
  })
})
