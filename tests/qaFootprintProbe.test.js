/**
 * F06: the 12 QA staff accounts (qa.<role>.<branch>@...) exist only for live test runs. They must never appear in money
 * or ranking: payroll lines, payslips, Daily Sheet pay lines, pay packages, crew KPI. Attendance and assignments are
 * allowed to exist only for a reversible test, so they are reported but do not fail the probe.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { qaFootprintVerdict, QA_FOOTPRINT_SQL } from '../scripts/qa/qaFootprint.mjs'

const clean = { qa_users: 12, payroll_lines: 0, payslips: 0, sheet_lines: 0, pay_packages: 0, kpi_rows: 0, attendance: 0, assignments: 0 }

describe('qaFootprintVerdict', () => {
  it('passes when no QA account is in payroll, payslips, sheet pay lines, pay packages or KPI', () => {
    assert.equal(qaFootprintVerdict(clean).ok, true)
  })
  for (const key of ['payroll_lines', 'payslips', 'sheet_lines', 'pay_packages', 'kpi_rows']) {
    it(`fails when a QA account has ${key}`, () => {
      const v = qaFootprintVerdict({ ...clean, [key]: 2 })
      assert.equal(v.ok, false)
      assert.match(v.problems.join(' '), new RegExp(key))
    })
  }
  it('only notes attendance and assignments left by a reversible test', () => {
    const v = qaFootprintVerdict({ ...clean, attendance: 3, assignments: 5 })
    assert.equal(v.ok, true)
    assert.match(v.notes.join(' '), /attendance/)
  })
  it('fails when there are no QA accounts at all (the query matched nothing, so it proved nothing)', () => {
    assert.equal(qaFootprintVerdict({ ...clean, qa_users: 0 }).ok, false)
  })
  it('the SQL only reads and only selects the qa.* accounts', () => {
    assert.match(QA_FOOTPRINT_SQL, /^\s*with qa as/i)
    assert.doesNotMatch(QA_FOOTPRINT_SQL, /\b(insert|update|delete|drop|alter|truncate)\b/i)
    assert.match(QA_FOOTPRINT_SQL, /\^qa\[\.-\]/)
  })
})
