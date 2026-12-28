// Found live 24 Dec: the ticket's crew history showed "a0b48934-…: released" for someone not clocked in today.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignmentPersonLabel } from '../src/queue/queueLogic.js'

const staffById = new Map([['s1', { full_name: 'Jun Dela Cruz' }]])

test('names someone on today\'s crew list', () => {
  assert.equal(assignmentPersonLabel({ staff_id: 's1' }, staffById), 'Jun Dela Cruz')
})

test('names someone not clocked in today from the looked-up name', () => {
  assert.equal(assignmentPersonLabel({ staff_id: 'a0b48934-0963-40d8-a813-c15ae43beb8d', staff_name: 'Crew Two' }, staffById), 'Crew Two')
})

test('never shows a raw id when no name is known', () => {
  assert.equal(assignmentPersonLabel({ staff_id: 'a0b48934-0963-40d8-a813-c15ae43beb8d' }, staffById), 'A crew member')
})
