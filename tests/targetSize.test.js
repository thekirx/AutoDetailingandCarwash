// WCAG 2.2 AA 2.5.8 Target Size (Minimum), as the page walk applies it on phones (D-012).
// A target fails when it is under 24×24 px, is not a link inside a sentence, and a 24 px circle on its
// centre touches another target (or another small target's circle).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { targetSizeFailures } from '../e2e/lib/targetSize.js'

const t = (x, y, w, h, extra = {}) => ({ x, y, w, h, label: `${x},${y}`, ...extra })

test('a 24×24 target always passes', () => {
  assert.deepEqual(targetSizeFailures([t(0, 0, 24, 24), t(24, 0, 24, 24)]), [])
})

test('small targets with room around them pass (spacing exception)', () => {
  // 60 px apart: the 24 px circles do not meet
  assert.deepEqual(targetSizeFailures([t(0, 0, 40, 16), t(60, 0, 40, 16)]), [])
})

test('small targets stacked closer than 24 px fail', () => {
  const got = targetSizeFailures([t(0, 0, 80, 16), t(0, 18, 80, 16)]).map((f) => f.label)
  assert.deepEqual(got, ['0,0', '0,18'])
})

test('a small target whose circle reaches a big button fails', () => {
  const got = targetSizeFailures([t(0, 0, 20, 20), t(20, 0, 100, 44)]).map((f) => f.label)
  assert.deepEqual(got, ['0,0'])
})

test('a link inside a sentence is exempt', () => {
  assert.deepEqual(targetSizeFailures([t(0, 0, 80, 16, { inline: true }), t(0, 18, 80, 16, { inline: true })]), [])
})

test('the failure says how big it is', () => {
  const [f] = targetSizeFailures([t(0, 0, 28, 22, { label: 'Waiting: 0 tickets' }), t(0, 22, 28, 22)])
  assert.equal(f.text, 'Waiting: 0 tickets (28×22)')
})
