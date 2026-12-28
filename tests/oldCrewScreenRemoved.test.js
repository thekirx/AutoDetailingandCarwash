// D-065: the old Crew screen ("Mark present" / "Mark absent") could not be opened any more, so it was removed.
// The link keeps working: /operations/crew goes to Attendance, where crew clock in themselves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

test('the old Crew screen is gone and /operations/crew leads to Attendance', () => {
  const ops = fs.readFileSync('src/pages/OperationsPages.jsx', 'utf8')
  assert.doesNotMatch(ops, /function (CrewPage|StaffPoolList|CrewCompensationPanel)\b/)
  const app = fs.readFileSync('src/App.jsx', 'utf8')
  assert.match(app, /<Route path="crew" element=\{<Navigate to="\/operations\/attendance" replace \/>\} \/>/)
  assert.doesNotMatch(app, /CrewPage/)
})
