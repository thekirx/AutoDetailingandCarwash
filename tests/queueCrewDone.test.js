import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ticketHasCrew } from '../src/queue/queueLogic.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const editor = readFileSync(join(root, 'src/components/QueueTicketEditor.jsx'), 'utf8').replace(/\r\n/g, '\n')

/**
 * D-134: when crew tap Mark done, complete_queue_assignment sets the assignment to
 * `released` (with completed_at). The ticket window counted only `active` crew, so the Team
 * Lead was asked to assign crew again and could not send the car on to payment.
 */
describe('D-134: crew who finished the work still count as the ticket\'s crew', () => {
  const active = { status: 'active', created_at: '2027-01-01T08:00:00Z' }
  const finished = { status: 'released', completed_at: '2027-01-01T09:00:00Z', created_at: '2027-01-01T08:00:00Z' }
  const replaced = { status: 'released', completed_at: null, created_at: '2027-01-01T08:00:00Z' }

  it('active crew count', () => {
    assert.equal(ticketHasCrew({ assignments: [active], ticket: {} }), true)
  })

  it('crew who tapped Mark done still count', () => {
    assert.equal(ticketHasCrew({ assignments: [finished], ticket: { status: 'in_progress' } }), true)
  })

  it('crew who were swapped out before finishing do not count', () => {
    assert.equal(ticketHasCrew({ assignments: [replaced], ticket: { status: 'in_progress' } }), false)
  })

  it('nobody assigned means no crew', () => {
    assert.equal(ticketHasCrew({ assignments: [], ticket: {} }), false)
  })

  it('after a redo, crew from the first round do not count, crew added after it do', () => {
    const ticket = { status: 'redo', redo_at: '2027-01-01T10:00:00Z' }
    assert.equal(ticketHasCrew({ assignments: [finished], ticket }), false)
    const second = { status: 'released', completed_at: '2027-01-01T12:00:00Z', created_at: '2027-01-01T10:30:00Z' }
    assert.equal(ticketHasCrew({ assignments: [finished, second], ticket }), true)
  })

  it('the ticket window uses that rule for the crew prompt and for the payment gate', () => {
    assert.match(editor, /const crewPromptRequired = Boolean\(\s*needCrewToStart &&\s*!ticketHasCrew\(/)
    assert.match(editor, /hasAssignedCrew:[\s\S]{0,160}ticketHasCrew\(/)
  })
})
