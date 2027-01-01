import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  LOCKED_PAYMENT_KEYS,
  isLockedPaymentKey,
  normalizePosSettings,
  paymentMethodsProblem,
} from '../src/lib/posSettings.js'
import { drawerPaymentBucket } from '../src/lib/paymentMethods.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const panel = readFileSync(join(root, 'src/pages/pos/PosSettingsPanel.jsx'), 'utf8').replace(/\r\n/g, '\n')

/**
 * D-140: the drawer reconciliation counts the keys `cash` and `gcash`. The POS settings
 * list let an owner rename or delete them, and then the drawer no longer matched the sales.
 */
describe('D-140: cash and GCash stay in the payment method list', () => {
  it('locks exactly the keys the drawer counts', () => {
    assert.deepEqual([...LOCKED_PAYMENT_KEYS], ['cash', 'gcash'])
    for (const key of LOCKED_PAYMENT_KEYS) assert.equal(isLockedPaymentKey(key), true)
    assert.equal(isLockedPaymentKey('maya'), false)
    assert.equal(drawerPaymentBucket('cash'), 'cash')
  })

  it('a saved list without them gets them back, and custom methods are kept', () => {
    const saved = { payment_methods: [{ value: 'card', label: 'Card' }, { value: 'maya', label: 'Maya' }] }
    const values = normalizePosSettings(saved).payment_methods.map((m) => m.value)
    assert.deepEqual(values.slice(0, 2), ['cash', 'gcash'])
    assert.ok(values.includes('maya') && values.includes('card'))
  })

  it('a renamed label is fine; a renamed or removed key is not', () => {
    const ok = [{ value: 'cash', label: 'Cash on hand' }, { value: 'gcash', label: 'GCash' }]
    assert.equal(paymentMethodsProblem(ok), '')
    const renamed = [{ value: 'money', label: 'Cash' }, { value: 'gcash', label: 'GCash' }]
    assert.match(paymentMethodsProblem(renamed), /cash/i)
    const removed = [{ value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }]
    assert.match(paymentMethodsProblem(removed), /gcash/i)
  })

  it('the settings panel locks their key and bin, and checks the list before it saves', () => {
    assert.match(panel, /disabled=\{!canWrite \|\| isLockedPaymentKey\(m\.value\)\}/, 'the key box is still editable for cash and gcash')
    assert.match(panel, /disabled=\{settings\.payment_methods\.length <= 1 \|\| isLockedPaymentKey\(m\.value\)\}/, 'the bin is still enabled for cash and gcash')
    assert.match(panel, /paymentMethodsProblem\(settings\.payment_methods\)/, 'saving never checks the built-in methods')
  })
})
