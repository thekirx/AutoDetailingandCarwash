import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

// D-066 (live paid visit, 24 Dec 2026): the bookings trigger `trg_create_completion_sms_event` inserts a
// provider 'twilio', status 'pending' text into sms_events on every completed visit. Nothing sends Twilio any
// more (BusyBee sends the one "done" text), so each completed visit leaves a message that looks stuck
// (15 pending on 27 Dec). No app code reads these rows (grep: only the graphify dump names them).
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'supabase', 'migrations')
const file = readdirSync(dir).find((f) => f.endsWith('_drop_twilio_completion_sms.sql'))
const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
const flat = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase()
const revertPath = file ? join(root, 'scripts', 'rollback', file.replace(/\.sql$/, '.revert.sql')) : ''

describe('No more stuck "pending Twilio" texts on completed visits (D-066)', () => {
  it('has a one-transaction migration', () => {
    assert.ok(file, 'no *_drop_twilio_completion_sms.sql migration found')
    assert.match(flat, /^\s*begin;/)
    assert.match(flat, /commit;\s*$/)
  })

  it('refuses to run when the live function is not the old Twilio one', () => {
    assert.match(flat, /raise exception/)
    assert.match(flat, /pg_get_functiondef/)
    assert.match(flat, /'twilio'/)
  })

  it('drops the trigger and its function', () => {
    assert.match(flat, /drop trigger if exists trg_create_completion_sms_event on public\.bookings;/)
    assert.match(flat, /drop function if exists public\.create_completion_sms_event\(\);/)
  })

  it('marks only the pending Twilio completion texts as cancelled, deleting nothing', () => {
    assert.match(flat, /update public\.sms_events set status = 'cancelled'/)
    assert.match(flat, /provider = 'twilio'/)
    assert.match(flat, /event_type = 'post_service_completed'/)
    assert.match(flat, /status = 'pending'/)
    assert.doesNotMatch(flat, /\bdelete from\b/)
    assert.doesNotMatch(flat, /\btruncate\b/)
  })

  it('touches no other trigger, table or policy', () => {
    assert.doesNotMatch(flat, /\bpolicy\b/)
    assert.doesNotMatch(flat, /\bgrant\b/)
    assert.equal((flat.match(/drop trigger/g) || []).length, 1)
  })

  it('has an exact undo that brings the trigger back', () => {
    const undo = readFileSync(revertPath, 'utf8').toLowerCase()
    assert.match(undo, /create or replace function public\.create_completion_sms_event\(\)/)
    assert.match(undo, /create trigger trg_create_completion_sms_event after update of status on public\.bookings/)
  })
})
