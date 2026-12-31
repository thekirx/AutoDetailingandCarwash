// D-127: the Owner's Data Center listed raw database table names (vehicle_sizes, sms_templates, ...) once live
// counts loaded. The live page walk caught it; the mocked runs never load counts, so they could not.
// Every table the page lists needs a plain-words label, and the label must never look like a table name.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DATA_CENTER_EXPORT_TABLES, dataCenterTableLabel } from '../src/lib/dataCenterLogic.js'

test('every table the Data Center lists has a plain label with no underscore', () => {
  for (const table of DATA_CENTER_EXPORT_TABLES) {
    const label = dataCenterTableLabel(table)
    assert.ok(label && label !== table, `${table} has its own label`)
    assert.ok(!label.includes('_'), `${table} label "${label}" has no underscore`)
  }
})

test('labels read as words', () => {
  assert.equal(dataCenterTableLabel('vehicle_sizes'), 'Vehicle sizes')
  assert.equal(dataCenterTableLabel('sms_templates'), 'Text message templates')
  assert.equal(dataCenterTableLabel('audit_logs'), 'Audit log')
})

test('a table added later still never shows an underscore', () => {
  assert.equal(dataCenterTableLabel('some_new_table'), 'Some new table')
})

test('no two tables share a label', () => {
  const labels = DATA_CENTER_EXPORT_TABLES.map(dataCenterTableLabel)
  assert.equal(new Set(labels).size, labels.length)
})
