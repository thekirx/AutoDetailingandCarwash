import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectOwnedUatSheets } from '../scripts/qa/fixtureScope.mjs'

test('UAT cleanup keeps preexisting and concurrent sheets outside the run scope', () => {
  const scope = { tag: 'ABC123', branch: 'bacoor', businessDate: '2000-01-03' }
  const row = { id: 'own', branch: scope.branch, business_date: scope.businessDate, notes: 'QA Sheet ABC123' }
  const rows = [row, { ...row, id: 'own-fixed', notes: 'QA Sheet fixed ABC123' },
    { ...row, id: 'another-run', notes: 'QA Sheet DEF456' },
    { ...row, id: 'existing-business', notes: 'Actual sheet' },
    { ...row, id: 'other-branch', branch: 'batangas' },
    { ...row, id: 'other-day', business_date: '2000-01-04' }, { ...row, id: null }]
  assert.deepEqual(selectOwnedUatSheets(rows, scope).map(r => r.id), ['own', 'own-fixed'])
  assert.deepEqual(selectOwnedUatSheets(rows.slice(2), scope), [], 'A failed preflight must never select a preexisting sheet for deletion')
})
test('UAT cleanup refuses an incomplete run identity', () => {
  assert.throws(() => selectOwnedUatSheets([], { tag: '', branch: 'bacoor', businessDate: '2000-01-03' }), /Exact UAT fixture scope required/)
})
