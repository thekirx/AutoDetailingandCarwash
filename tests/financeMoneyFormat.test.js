// Finance shows every amount the same way, to the centavo, so two tabs never seem to disagree
// (a whole-peso formatter showed ₱32,103 on Sales for a day Daily sheets showed as ₱32,102.50).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { formatAccounting } from '../src/lib/dailySheet.js'

const FILES = ['src/pages/FinancePage.jsx', ...readdirSync('src/pages/finance').filter((f) => f.endsWith('.jsx')).map((f) => `src/pages/finance/${f}`)]

test('no Finance screen uses the whole-peso formatter', () => {
  const offenders = FILES.filter((f) => /\bformatMoney\b/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(offenders, [])
})

test('the Finance format keeps centavos and marks losses in brackets', () => {
  assert.equal(formatAccounting(3210250), '₱32,102.50')
  assert.equal(formatAccounting(-50000), '(₱500.00)')
  assert.equal(formatAccounting(0), '₱0.00')
})
