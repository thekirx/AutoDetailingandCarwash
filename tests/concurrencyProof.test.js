import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { queueNumberVerdict, clockInRaceVerdict, burstVerdict } from '../scripts/qa/concurrencyProof.mjs'

describe('queue numbers handed out at the same moment', () => {
  it('passes when every caller got its own number, 1 to N, and the counter agrees', () => {
    const v = queueNumberVerdict({ asked: 5, numbers: [3, 1, 5, 2, 4], counter: 5, errors: [] })
    assert.equal(v.ok, true)
  })
  it('fails on a repeated number', () => {
    const v = queueNumberVerdict({ asked: 4, numbers: [1, 2, 2, 3], counter: 4, errors: [] })
    assert.equal(v.ok, false)
    assert.ok(v.failed.includes('distinct'))
  })
  it('fails on a gap, an error, or a counter that does not match', () => {
    assert.ok(queueNumberVerdict({ asked: 3, numbers: [1, 2, 4], counter: 4, errors: [] }).failed.includes('no_gaps'))
    assert.ok(queueNumberVerdict({ asked: 3, numbers: [1, 2], counter: 2, errors: ['boom'] }).failed.includes('no_errors'))
    assert.ok(queueNumberVerdict({ asked: 2, numbers: [1, 2], counter: 5, errors: [] }).failed.includes('counter_matches'))
  })
})

describe('the same person clocking in many times at once', () => {
  it('passes with one row for the day and every tap answered', () => {
    assert.equal(clockInRaceVerdict({ taps: 8, answered: 8, rows: 1, errors: [] }).ok, true)
  })
  it('fails when two rows were saved or a tap errored', () => {
    assert.ok(clockInRaceVerdict({ taps: 8, answered: 8, rows: 2, errors: [] }).failed.includes('one_row'))
    assert.ok(clockInRaceVerdict({ taps: 8, answered: 7, rows: 1, errors: ['x'] }).failed.includes('no_errors'))
  })
})

describe('many people reading at once', () => {
  const ok = { requests: 100, errors: 0, slowestMs: 3000, medianMs: 400 }
  it('passes with no error and nobody waiting past the limit', () => {
    assert.equal(burstVerdict(ok, { limitMs: 8000 }).ok, true)
  })
  it('fails on any error or a wait past the limit', () => {
    assert.ok(burstVerdict({ ...ok, errors: 1 }, { limitMs: 8000 }).failed.includes('no_errors'))
    assert.ok(burstVerdict({ ...ok, slowestMs: 9000 }, { limitMs: 8000 }).failed.includes('within_limit'))
  })
})
