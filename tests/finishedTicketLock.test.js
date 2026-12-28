import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ASSISTANT_GRANT_KEYS,
  canChangeTicketAtStatus,
  isFinishedTicket,
  ROLES,
} from '../src/auth/permissions.js'
import { transitionAllowedForRole, canTransitionBookingStatus } from '../server/bookingStatusTransitions.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20261201120000_lock_finished_tickets.sql')
const editor = read('src/components/QueueTicketEditor.jsx')
const board = read('src/pages/BookingBoardPage.jsx')
const STATUSES = ['pending', 'confirmed', 'waiting', 'in_progress', 'redo', 'final_checking', 'for_releasing', 'for_payment', 'completed', 'cancelled', 'no_show']
const FINISHED = ['completed', 'cancelled']

test('only the Owner or an assistant owner (pos) can change a paid or cancelled ticket, for every role and status', () => {
  const allGrants = Object.fromEntries(ASSISTANT_GRANT_KEYS.map((key) => [key, true]))
  for (const role of Object.values(ROLES)) {
    for (const status of STATUSES) {
      const expected = !FINISHED.includes(status) || role === ROLES.SUPER_ADMIN || role === ROLES.ASSISTANT_SUPER_ADMIN
      assert.equal(canChangeTicketAtStatus({ role, permission_grants: allGrants }, status), expected, `${role} at ${status}`)
    }
  }
  for (const status of FINISHED) {
    assert.equal(canChangeTicketAtStatus(null, status), false)
    assert.equal(canChangeTicketAtStatus(undefined, status), false)
  }
  assert.equal(isFinishedTicket(null), false)
})

test('the app and the database lock the same statuses, for everyone but Super Admin', () => {
  const locked = sql.match(/old\.status::text in \(([^)]+)\)/)[1].match(/'(\w+)'/g).map((s) => s.slice(1, -1))
  assert.deepEqual(locked.sort(), STATUSES.filter(isFinishedTicket).sort())
  assert.match(sql, /and not public\.is_super_admin\(\) then/)
  assert.match(sql, /current_user = 'authenticated'/)
})

test('the database rule covers every column and runs first', () => {
  assert.match(sql, /\(to_jsonb\(new\) - 'updated_at'\) is distinct from \(to_jsonb\(old\) - 'updated_at'\)/)
  assert.match(sql, /create trigger a_guard_finished_ticket\s+before update on public\.bookings\s+for each row/)
  assert.doesNotMatch(sql, /before update of /i)
  assert.match(sql, /first_trigger is distinct from 'a_guard_finished_ticket'/)
  assert.doesNotMatch(sql, /security definer(?! workflow)/i, 'it must see the caller, not the owner')
})

test('the server keeps its own rules for finished bookings', () => {
  for (const role of Object.values(ROLES)) {
    for (const next of STATUSES) {
      assert.equal(transitionAllowedForRole('completed', next, role), false, `${role}: completed -> ${next}`)
      if (role !== ROLES.SUPER_ADMIN && role !== ROLES.ASSISTANT_SUPER_ADMIN) {
        assert.equal(transitionAllowedForRole('cancelled', next, role), false, `${role}: cancelled -> ${next}`)
      }
    }
  }
  for (const from of FINISHED) {
    for (const next of STATUSES) assert.equal(canTransitionBookingStatus(from, next), false)
  }
  assert.match(read('server/formResultsStore.mjs'), /if \(!TERMINAL_BOOKING_STATUSES\.has\(/)
})

test('the ticket page hides what a finished ticket cannot use', () => {
  assert.match(editor, /showEditActions && canChangeTicketAtStatus\(profile, ticket\.status\)/)
  assert.match(editor, /\{showEditActions && !finished && showTeamLeadCrewPanel \? \(\s+<div ref=\{crewPanelRef\}/)
  assert.match(editor, /\{showEditActions && !finished && showStepActions &&/)
  assert.match(editor, /\{showEditActions && \(!finished \|\| promoApplied\) \? \(\s+<Panel title="Voucher code"/)
  assert.equal(editor.split('canChangeTicket && canEditServicePrice ? (').length - 1, 2, 'car size and price')
  assert.doesNotMatch(editor, /showEditActions && canEditServicePrice \? \(/)
  assert.match(editor, /Only a Super Admin can change it\./)
})

test('Super Admin gets the sale warning and must give a reason to change the price', () => {
  assert.match(editor, /does not change the sale, so the ticket and sale may no longer match/)
  assert.match(editor, /disabled=\{Boolean\(saving\) \|\| \(finished && !priceReason\.trim\(\)\)\}/)
  assert.match(board, /does not change the sale, so the job and sale may no longer match/)
})

test('a locked Detailing form has no Save, refuses to submit, and opens at the message', () => {
  assert.match(board, /const formReadOnly =\s+Boolean\(editing\) && !\(\(canEdit \|\| canSchedule\) && canChangeTicketAtStatus\(profile, editing\.status\)\)/)
  assert.match(board, /if \(editing \? formReadOnly : !canCreate\) return/)
  assert.match(board, /const canSaveForm = !formReadOnly/)
  assert.match(board, /\{canSaveForm \? \(\s+<Button type="submit"/)
  assert.match(board, /initialFocus=\{\(\) => \(formReadOnly \? formTitleRef\.current : true\)\}/)
  assert.match(board, /canChangeTicketAtStatus\(profile, b\.status\) \? 'Edit' : 'View'/)
})
