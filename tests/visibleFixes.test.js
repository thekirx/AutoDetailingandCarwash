import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { posCounterSource } from './helpers/posSource.js'
import {
  ASSISTANT_GRANT_KEYS,
  canChargePosSale,
  canOverrideQueueStatus,
  canViewQueueBoard,
  canViewQueueOperations,
  isBranchAdmin,
  ROLES,
} from '../src/auth/permissions.js'
import { buildHistoryTimeline, formatPhpMinor } from '../src/lib/customerHistory.js'
import { CUSTOMER_NOTE_TYPES, validateCustomerNote } from '../src/lib/customerNotes.js'
import { modifyServiceOptions } from '../src/lib/posSale.js'
import { getAdminOverrideTargets, getQueueTicketActionFlags } from '../src/queue/queueLogic.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const STATUSES = ['pending', 'confirmed', 'waiting', 'in_progress', 'redo', 'final_checking', 'for_releasing', 'for_payment', 'completed', 'cancelled', 'no_show']

/** Live admin_override_queue_status(): allowed_next (read 1 Dec 2026). */
const DB_OVERRIDE = {
  for_payment: ['final_checking', 'in_progress', 'waiting', 'cancelled'],
  final_checking: ['in_progress', 'waiting', 'redo', 'cancelled'],
  redo: ['final_checking', 'in_progress', 'waiting', 'cancelled'],
  in_progress: ['waiting', 'redo', 'cancelled'],
  waiting: ['cancelled'],
}
/** Live guard_booking_status_transition(): v_allowed (read 1 Dec 2026). */
const DB_DIRECT = {
  pending: ['confirmed', 'waiting', 'cancelled'],
  confirmed: ['waiting', 'in_progress', 'cancelled'],
  waiting: ['in_progress', 'cancelled', 'no_show'],
  in_progress: ['final_checking', 'redo', 'cancelled'],
  redo: ['in_progress', 'final_checking', 'cancelled'],
  final_checking: ['redo', 'cancelled'],
  for_releasing: ['cancelled'],
  for_payment: ['redo'],
}

test('2.7: every override button is a move the database allows', () => {
  for (const status of STATUSES) {
    for (const target of getAdminOverrideTargets(status)) {
      assert.ok((DB_OVERRIDE[status] || []).includes(target), `${status} -> ${target}`)
    }
  }
})

test('2.7: every ticket action is a move the database allows, for every mix of access', () => {
  const moves = { canStart: 'in_progress', canFinalCheck: 'final_checking', canMarkRedo: 'redo', canMarkFailedQa: 'redo', canCancel: 'cancelled' }
  for (const status of STATUSES) {
    for (let mix = 0; mix < 16; mix += 1) {
      const flags = getQueueTicketActionFlags(status, {
        canManageQueue: Boolean(mix & 1),
        canViewRedoLane: Boolean(mix & 2),
        canPushToPayment: Boolean(mix & 4),
        canFailQa: Boolean(mix & 8),
      })
      for (const [flag, target] of Object.entries(moves)) {
        if (flags[flag]) assert.ok((DB_DIRECT[status] || []).includes(target), `${flag}: ${status} -> ${target}`)
      }
      if (flags.canSendToPayment) assert.equal(status, 'final_checking')
      if (!(mix & 1)) assert.deepEqual(Object.values(flags).filter(Boolean), [], `view only at ${status}`)
    }
  }
})

test('1.3 / 2.7: Branch Admin has no Queue override but keeps Return to Queue in POS', () => {
  const admin = { role: ROLES.ADMIN }
  assert.equal(isBranchAdmin(admin), true)
  assert.equal(canOverrideQueueStatus(admin), true, 'POS Return to Queue uses this')
  assert.match(read('src/components/QueueTicketEditor.jsx'), /canOverrideQueueStatus\(profile\) && !isBranchAdmin\(profile\)/)
  assert.match(read('src/pages/PosPage.jsx'), /const canReturnToQueue = canOverrideQueueStatus\(profile\)/)
})

test('1.3: the Queue board never links a role to a ticket page it cannot open', () => {
  const board = read('src/pages/OperationsPages.jsx')
  assert.match(board, /const boardOnly = !canViewQueueOperations\(profile\)/)
  assert.match(board, /viewOnly=\{boardOnly\}/)
  assert.match(board, /boardOnly \? 'View only\./)
  const viewOnly = Object.values(ROLES).filter((role) => {
    const profile = { role, permission_grants: {} }
    return canViewQueueBoard(profile) && !canViewQueueOperations(profile)
  })
  assert.deepEqual(viewOnly.sort(), [ROLES.INVESTOR, ROLES.MARKETING, ROLES.SALES].sort())
  assert.ok(ASSISTANT_GRANT_KEYS.includes('queue_all'))
  const noQueue = { role: ROLES.ASSISTANT_SUPER_ADMIN, permission_grants: { queue_all: false } }
  assert.equal(canViewQueueOperations(noQueue), false)
  assert.equal(canViewQueueBoard(noQueue), false)
})

test('1.3: Operations Lead POS hides what only checkout can use', () => {
  assert.equal(canChargePosSale({ role: ROLES.OPERATIONS_LEAD }), false)
  for (const role of [ROLES.ADMIN, ROLES.SUPER_ADMIN]) assert.equal(canChargePosSale({ role }), true)
  const pos = read('src/pages/PosPage.jsx')
  for (const piece of ['<PointsShopPickup', 'aria-label="Voucher code"', 'id="pos-catalog-search"', '<PosCategoryRail']) {
    const before = pos.slice(0, pos.indexOf(piece)).split('\n').slice(-12).join('\n')
    assert.match(before, /\{canCharge \? \(/, piece)
  }
})

test('5.2: History shows no note category, whatever type an old note has', () => {
  for (const note_type of ['general', 'like', 'dislike', 'complaint', 'preference', null]) {
    const [event] = buildHistoryTimeline({ notes: [{ id: 'n', note_type, body: 'Sample', created_at: '2026-12-01T00:00:00Z' }] })
    assert.equal(event.title, 'Guest note')
    assert.equal(event.status, null)
    assert.equal(event.notes, 'Sample')
    assert.equal(formatPhpMinor(event.amountMinor), null, 'a note has no amount')
  }
  assert.equal(formatPhpMinor(0), '₱0', 'a real zero price still shows')
})

test('5.1 / 5.2: new notes take no category choice, and one note adds no badge', () => {
  assert.deepEqual([...CUSTOMER_NOTE_TYPES], ['general', 'complaint'])
  for (const noteType of ['like', 'dislike', 'preference']) {
    assert.equal(validateCustomerNote({ body: 'x', noteType }).ok, false)
  }
  const panel = read('src/components/CustomerNotesPanel.jsx')
  assert.doesNotMatch(panel, /Regular|\{n\.note_type\}/)
})

test('2.6 / 4.1: POS Modify choices follow the chosen service', () => {
  const services = [
    { id: 'wash', slug: 'wash', name: 'Wash', pay_category: 'wash' },
    { id: 'pack', slug: 'pack', name: 'Package', pay_category: 'package' },
    { id: 'tint', slug: 'tint-x', name: 'Tint', pay_category: 'detailing' },
    { id: 'odd', slug: 'odd', name: 'Add-on', pay_category: 'unlisted' },
  ]
  const ids = (line) => modifyServiceOptions({ services, line }).map((svc) => svc.id)
  const wash = ids({ service_id: 'wash', services: { pay_category: 'wash' } })
  assert.ok(wash.includes('wash') && wash.includes('pack') && !wash.includes('tint'))
  const tint = ids({ service_id: 'tint', services: { pay_category: 'detailing' } })
  assert.ok(tint.includes('tint') && !tint.includes('wash'))
  for (const svc of services) assert.ok(ids({ service_id: svc.id }).includes(svc.id), `${svc.id} stays selectable`)
  assert.deepEqual(modifyServiceOptions(), [])

  const pos = posCounterSource()
  assert.match(pos, /lineBookingId: lineId,/)
  assert.match(pos, /line: visitServices\.find\(\(row\) => row\.id === modifyLineId\) \|\| ticketBooking/)
})

test('1.4: staff see plain words, not stored values or internal IDs', () => {
  const pages = read('src/pages/OperationsPages.jsx')
  assert.match(pages, /STATUS_LABELS\[booking\.status\] \|\| booking\.status/)
  assert.doesNotMatch(read('src/pages/BookingBoardPage.jsx'), /customerLookup\.match\.id\}/)
  assert.equal(posCounterSource().split('Visit level: ').length - 1, 2)
})
