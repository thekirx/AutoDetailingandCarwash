import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isTvScreen, shopTvRedirectPath } from '../src/lib/liveQueuePath.js'

describe('shop TV board is for TVs, not phones (owner decision, 22 Dec 2026)', () => {
  it('shows the board on landscape screens that are at least 900px wide', () => {
    assert.equal(isTvScreen({ width: 1920, height: 1080 }), true)
    assert.equal(isTvScreen({ width: 1366, height: 768 }), true)
    assert.equal(isTvScreen({ width: 1024, height: 768 }), true)
    assert.equal(isTvScreen({ width: 900, height: 600 }), true)
  })

  it('sends phones, in either orientation, to the customer view', () => {
    assert.equal(isTvScreen({ width: 375, height: 812 }), false)
    assert.equal(isTvScreen({ width: 320, height: 568 }), false)
    assert.equal(isTvScreen({ width: 844, height: 390 }), false)
  })

  it('sends portrait tablets and tall windows to the customer view', () => {
    assert.equal(isTvScreen({ width: 768, height: 1024 }), false)
    assert.equal(isTvScreen({ width: 1000, height: 1400 }), false)
  })

  it('fails safe when the size is unknown or broken', () => {
    assert.equal(isTvScreen({}), false)
    assert.equal(isTvScreen(), false)
    assert.equal(isTvScreen({ width: NaN, height: 1080 }), false)
    assert.equal(isTvScreen({ width: 1920, height: 0 }), false)
  })

  it('redirects to the branch customer queue, or the branch picker without a branch', () => {
    assert.equal(shopTvRedirectPath('bacoor'), '/queue/bacoor')
    assert.equal(shopTvRedirectPath(' bacoor '), '/queue/bacoor')
    assert.equal(shopTvRedirectPath(''), '/queue')
    assert.equal(shopTvRedirectPath(undefined), '/queue')
  })
})
