import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assessVitalBudgets } from '../scripts/qa/vitalBudgets.mjs'
test('UAT performance checks reject missing measurements instead of passing a zero LCP', () => {
  assert.equal(assessVitalBudgets({ lcpMs: 0, cls: 0, supported: true }).passLcp, false)
  assert.equal(assessVitalBudgets({ lcpMs: null, cls: 0, supported: true }).passLcp, false)
  assert.deepEqual(assessVitalBudgets({ lcpMs: 500, cls: 0, supported: false }), { passLcp: false, passCls: false })
  assert.deepEqual(assessVitalBudgets({ lcpMs: 2500, cls: 0.1, supported: true }), { passLcp: true, passCls: true })
  assert.deepEqual(assessVitalBudgets({ lcpMs: 2501, cls: 0.1001, supported: true }), { passLcp: false, passCls: false })
})
