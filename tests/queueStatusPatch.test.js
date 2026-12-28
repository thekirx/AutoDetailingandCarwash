// Found live 24 Dec: "Send to payment" failed with queue_assignments_completed_after_started_check. The crew start
// time was copied from the ticket's in_progress_at, which the browser sent from the DEVICE clock (2.3 s ahead of
// the server here); the finish time is the server's. Times the database already sets on its own clock
// (trg_handle_queue_timestamps: in progress, for payment, completed) must not come from the device.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { queueStatusPatch } from '../src/queue/queueLogic.js'

const NOW = '2026-12-24T09:49:02.363Z'

test('starting work leaves the start time to the server clock', () => {
  const patch = queueStatusPatch({ actual_start: null }, 'in_progress', { now: NOW, profileId: 'tl' })
  assert.deepEqual(patch, { status: 'in_progress' })
})

test('for payment and completed are stamped by the server too', () => {
  assert.deepEqual(queueStatusPatch({}, 'for_payment', { now: NOW }), { status: 'for_payment' })
  assert.deepEqual(queueStatusPatch({}, 'completed', { now: NOW }), { status: 'completed' })
})

test('final check and redo keep who and when (the database has no clock for these)', () => {
  assert.deepEqual(queueStatusPatch({}, 'final_checking', { now: NOW, profileId: 'tl' }), { status: 'final_checking', final_checking_at: NOW, final_checked_by: 'tl' })
  assert.deepEqual(queueStatusPatch({}, 'redo', { now: NOW, profileId: 'tl' }), { status: 'redo', redo_at: NOW, redo_by: 'tl' })
  assert.deepEqual(queueStatusPatch({}, 'waiting', { now: NOW }), { status: 'waiting', waiting_at: NOW })
})
