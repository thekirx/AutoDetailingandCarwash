import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findOpenTicketForPlate, duplicateOpenTicketMessage } from '../src/queue/queueLogic.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const open = (over = {}) => ({
  id: 'b1',
  vehicle_plate: 'ABC 1234',
  branch: 'bacoor',
  status: 'waiting',
  queue_number: 5,
  visit_group_id: null,
  is_archived: false,
  services: { pay_category: 'wash' },
  ...over,
})

describe('findOpenTicketForPlate', () => {
  it('finds an open same-day ticket for the same plate and branch, ignoring spacing and case', () => {
    const hit = findOpenTicketForPlate([open()], { plate: 'abc-1234', branch: 'bacoor' })
    assert.equal(hit?.id, 'b1')
  })

  it('treats every unfinished status as open', () => {
    for (const status of ['waiting', 'in_progress', 'final_checking', 'for_payment', 'redo']) {
      assert.ok(findOpenTicketForPlate([open({ status })], { plate: 'ABC1234', branch: 'bacoor' }), status)
    }
  })

  it('ignores finished, archived, other-branch, other-plate and detailing rows', () => {
    const rows = [
      open({ id: 'done', status: 'completed' }),
      open({ id: 'gone', status: 'cancelled' }),
      open({ id: 'old', is_archived: true }),
      open({ id: 'elsewhere', branch: 'batangas' }),
      open({ id: 'other', vehicle_plate: 'XYZ 9999' }),
      open({ id: 'detail', services: { pay_category: 'detailing' } }),
    ]
    assert.equal(findOpenTicketForPlate(rows, { plate: 'ABC1234', branch: 'bacoor' }), null)
  })

  it('lets extra services join the same visit but blocks a different visit', () => {
    const grouped = open({ visit_group_id: 'v1' })
    assert.equal(findOpenTicketForPlate([grouped], { plate: 'ABC1234', branch: 'bacoor', visitGroupId: 'v1' }), null)
    assert.ok(findOpenTicketForPlate([grouped], { plate: 'ABC1234', branch: 'bacoor', visitGroupId: 'v2' }))
    assert.ok(findOpenTicketForPlate([grouped], { plate: 'ABC1234', branch: 'bacoor' }))
  })

  it('returns null for an empty plate or empty list', () => {
    assert.equal(findOpenTicketForPlate([], { plate: 'ABC1234', branch: 'bacoor' }), null)
    assert.equal(findOpenTicketForPlate([open()], { plate: '', branch: 'bacoor' }), null)
  })
})

describe('duplicateOpenTicketMessage', () => {
  it('names the plate, queue number and status in plain language', () => {
    const msg = duplicateOpenTicketMessage(open({ status: 'in_progress' }))
    assert.match(msg, /ABC 1234/)
    assert.match(msg, /#5|5/)
    assert.match(msg, /already/i)
    assert.match(msg, /add (a )?service|existing/i)
  })
})

describe('createQueueTicket refuses a second open ticket for the car', () => {
  const api = readFileSync(join(root, 'src/queue/queueApi.js'), 'utf8')
  const create = api.slice(api.indexOf('export async function createQueueTicket'), api.indexOf('async function notifyBookingClient'))

  it('checks for an open ticket before inserting any booking row', () => {
    const guard = create.indexOf('fetchOpenTicketForCar')
    const insert = create.indexOf(".from('bookings').insert")
    assert.ok(guard > -1, 'guard is called')
    assert.ok(insert > -1 && guard < insert, 'guard runs before the first insert')
    assert.match(create, /duplicateOpenTicketMessage/)
  })
})

describe('database backstop for duplicate open tickets', () => {
  const dir = join(root, 'supabase', 'migrations')
  const file = readdirSync(dir).find((f) => f.endsWith('_guard_duplicate_open_queue_plate.sql'))

  it('has a forward migration with a guarded, idempotent trigger', () => {
    assert.ok(file, 'migration file exists')
    const sql = readFileSync(join(dir, file), 'utf8')
    assert.match(sql, /create or replace function public\.guard_duplicate_open_queue_plate\(\)/i)
    assert.match(sql, /set search_path/i)
    assert.match(sql, /to_regclass\('public\.bookings'\)/i)
    assert.match(sql, /drop trigger if exists trg_guard_duplicate_open_queue_plate/i)
    assert.match(sql, /visit_group_id/i)
    assert.match(sql, /detailing/i)
    assert.match(sql, /revoke all on function public\.guard_duplicate_open_queue_plate\(\)/i)
  })
})
