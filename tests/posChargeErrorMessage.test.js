import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { posChargeErrorMessage } from '../src/lib/posSale.js'

describe('what the Branch Admin reads when a charge is refused', () => {
  it('says a branch that is not open cannot sell, and who fixes it', () => {
    const m = posChargeErrorMessage({ message: 'Invalid branch' })
    assert.match(m, /not open for sales/i)
    assert.match(m, /Owner/)
    assert.doesNotMatch(m, /Invalid branch/)
  })
  it('keeps the database words for refusals that already read clearly', () => {
    assert.equal(posChargeErrorMessage({ message: 'This ticket is already paid' }), 'This ticket is already paid')
    assert.equal(posChargeErrorMessage({ message: 'POS sales are limited to your assigned branch(es)' }), 'POS sales are limited to your assigned branch(es)')
  })
  it('never returns an empty message', () => {
    assert.ok(posChargeErrorMessage({}).length > 0)
    assert.ok(posChargeErrorMessage(null).length > 0)
  })
  it('is what the POS screen shows when complete_pos_sale fails', () => {
    const src = readFileSync(new URL('../src/pages/PosPage.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
    assert.match(src, /toast\.error\(posChargeErrorMessage\(error\)\)/)
  })
})
