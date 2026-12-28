// D-085 (K15): the Audit screen showed raw table names ("staff_attendance", "daily_sheets", "finance_quotes")
// as the Entity of each change, on the live link where real changes exist. People see words, not table names.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { auditEntityLabel } from '../src/lib/auditDetail.js'

describe('auditEntityLabel', () => {
  it('names the tables seen on the live Audit screen in plain words', () => {
    assert.equal(auditEntityLabel('staff_attendance'), 'Crew attendance')
    assert.equal(auditEntityLabel('daily_sheets'), 'Daily Sheet')
    assert.equal(auditEntityLabel('finance_quotes'), 'Finance quote')
  })
  it('turns any other table name into words and never shows an underscore', () => {
    assert.equal(auditEntityLabel('some_new_table'), 'Some new table')
    assert.equal(auditEntityLabel('bookings'), 'Bookings')
  })
  it('copes with an empty value', () => {
    assert.equal(auditEntityLabel(''), '—')
    assert.equal(auditEntityLabel(null), '—')
  })
  it('the Audit page uses it for the column, the filter list and the detail', () => {
    const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/pages/AuditLogPage.jsx'), 'utf8')
    assert.doesNotMatch(page, /<div>\{row\.entity_type\}<\/div>/)
    assert.doesNotMatch(page, /<SelectItem key=\{ent\} value=\{ent\}>\{ent\}<\/SelectItem>/)
    assert.doesNotMatch(page, /<strong>Entity:<\/strong> \{detailRow\.entity_type\}/)
    assert.match(page, /auditEntityLabel\(row\.entity_type\)/)
  })
})
