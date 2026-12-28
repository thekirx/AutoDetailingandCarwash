import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tabOverflowEdges } from '../src/components/ops/tabOverflow.js'

// D-018: at 390 px the last tab is cut off with no hint that the bar scrolls. The tab bar fades the edge that
// has more tabs behind it. This decides which edges fade from the bar's scroll position.
describe('tab bar edge fade (D-018)', () => {
  it('fades nothing when every tab fits', () => {
    assert.deepEqual(tabOverflowEdges({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300 }), { start: false, end: false })
  })
  it('fades the end when more tabs sit to the right', () => {
    assert.deepEqual(tabOverflowEdges({ scrollLeft: 0, scrollWidth: 700, clientWidth: 360 }), { start: false, end: true })
  })
  it('fades both edges in the middle', () => {
    assert.deepEqual(tabOverflowEdges({ scrollLeft: 120, scrollWidth: 700, clientWidth: 360 }), { start: true, end: true })
  })
  it('fades only the start at the far right, allowing a sub-pixel remainder', () => {
    assert.deepEqual(tabOverflowEdges({ scrollLeft: 339.5, scrollWidth: 700, clientWidth: 360 }), { start: true, end: false })
  })
  it('treats missing numbers as no overflow', () => {
    assert.deepEqual(tabOverflowEdges({}), { start: false, end: false })
  })
})
