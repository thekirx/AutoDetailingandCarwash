import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CLEAN_TEST_DAY_SQL } from '../scripts/qa/cleanTestDay.mjs'

describe('the clean-up after a test day only touches the test day', () => {
  const sql = CLEAN_TEST_DAY_SQL
  it('runs in one transaction', () => {
    assert.match(sql, /^begin;/)
    assert.match(sql, /commit;\s*$/)
  })
  it('only ever touches QA accounts', () => {
    assert.ok((sql.match(/\^qa\[\.-\]/g) || []).length >= 2, 'both deletes are limited to QA accounts')
  })
  it('deletes sheet lines only on a returned sheet carrying the [E2E] reopen note, and the sheet only when empty', () => {
    assert.match(sql, /status = 'returned'/)
    assert.match(sql, /review_note like '%\[E2E\]%'/)
    assert.match(sql, /not exists \(select 1 from public\.daily_sheet_lines/)
  })
  it('deletes only released crew assignments whose ticket was cancelled', () => {
    assert.match(sql, /a\.status = 'released'/)
    assert.match(sql, /b\.status = 'cancelled'/)
  })
  it('never touches sales, payroll or real people', () => {
    for (const t of ['public.sales', 'payroll_run_lines', 'payslips', 'staff_profiles', 'customers', 'expenses']) assert.ok(!sql.includes(t), `must not mention ${t}`)
  })
})
