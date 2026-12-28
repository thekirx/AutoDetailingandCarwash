// D-009: some phone keyboards type full-width letters and digits (ＤＢ４１３５). They were dropped, so the plate read
// "Too short" or failed to match the car. Every plate normaliser must read them as DB4135, the same everywhere.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizePlate as authPlate, plateValidationError, phoneDigits } from '../src/lib/customerAuth.js'
import { normalizeHistoryPlate } from '../src/lib/customerHistory.js'
import { normalizeMaintPlate } from '../src/lib/paintMaintenance.js'
import { normalizeQueuePlate } from '../src/lib/queueCustomerName.js'
import { normalizePlate as queuePlate } from '../src/queue/queueLogic.js'

const TYPED = ['ＤＢ４１３５', 'ＤＢ 4135', 'db－４１３５', 'DB4135']

test('every plate normaliser reads full-width letters and digits', () => {
  for (const [name, fn] of Object.entries({ authPlate, normalizeHistoryPlate, normalizeMaintPlate, normalizeQueuePlate, queuePlate })) {
    for (const typed of TYPED) assert.equal(fn(typed), 'DB4135', `${name}(${typed})`)
  }
})

test('a full-width plate passes the plate check', () => {
  assert.equal(plateValidationError('ＤＢ４１３５'), null)
})

test('full-width phone digits count as digits', () => {
  assert.equal(phoneDigits('０９６２５２９４０４３'), '09625294043')
})
