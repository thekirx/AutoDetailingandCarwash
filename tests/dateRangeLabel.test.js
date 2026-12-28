import test from 'node:test'
import assert from 'node:assert/strict'
import { formatIsoDateRange } from '../src/lib/dateRangeLabel.js'

test('same day prints once, in words', () => {
  assert.equal(formatIsoDateRange('2026-12-21', '2026-12-21'), '21 Dec 2026')
})

test('range inside one month collapses the month and year', () => {
  assert.equal(formatIsoDateRange('2026-12-21', '2026-12-27'), '21 – 27 Dec 2026')
})

test('range across months keeps both months', () => {
  assert.equal(formatIsoDateRange('2026-12-28', '2027-01-03'), '28 Dec 2026 – 3 Jan 2027')
  assert.equal(formatIsoDateRange('2026-11-30', '2026-12-06'), '30 Nov – 6 Dec 2026')
})

test('bad or missing input falls back to All dates and never prints raw tokens', () => {
  for (const [a, b] of [[null, null], ['', '2026-12-01'], ['nope', 'nope'], ['2026-13-40', '2026-12-01']]) {
    assert.equal(formatIsoDateRange(a, b), 'All dates')
  }
})
