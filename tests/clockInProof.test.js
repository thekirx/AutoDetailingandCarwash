// E06: the clock-in proof (scripts/prove-clock-in) judges the answer of a rolled-back transaction on production.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clockInVerdict, CLOCK_IN_EXPECT } from '../scripts/qa/clockInProof.mjs'

const good = {
  outside_refused: true,
  other_branch_refused: true,
  typed_blocked: true,
  pin_copy_blocked: true,
  automation_blocked: true,
  no_accuracy_blocked: true,
  owner_told_of_tamper: true,
  inside_ok: true,
  inside_status: 'late',
  inside_source: 'geo',
  one_row_after_two_taps: true,
  rows_today: 1,
}

describe('clock-in proof verdict', () => {
  it('passes when every rule held', () => {
    const v = clockInVerdict(good)
    assert.equal(v.ok, true)
    assert.deepEqual(v.failed, [])
  })

  it('names the rule that broke', () => {
    const v = clockInVerdict({ ...good, outside_refused: false })
    assert.equal(v.ok, false)
    assert.deepEqual(v.failed, ['outside_refused'])
  })

  it('fails when the answer is missing a check', () => {
    const { pin_copy_blocked, ...rest } = good // eslint-disable-line no-unused-vars
    assert.deepEqual(clockInVerdict(rest).failed, ['pin_copy_blocked'])
  })

  it('accepts present or late, but nothing else', () => {
    assert.equal(clockInVerdict({ ...good, inside_status: 'present' }).ok, true)
    assert.deepEqual(clockInVerdict({ ...good, inside_status: 'absent' }).failed, ['inside_status'])
  })

  it('fails on an empty or absent answer', () => {
    assert.equal(clockInVerdict(null).ok, false)
    assert.equal(clockInVerdict({}).failed.length, Object.keys(CLOCK_IN_EXPECT).length + 1) // every rule plus the status
  })
})
