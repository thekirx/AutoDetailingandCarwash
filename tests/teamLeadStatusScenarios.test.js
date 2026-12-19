import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canTransitionQueueStatus,
  getOpsBoardStatuses,
  getQueueTicketActionFlags,
  QUEUE_STATUS_TRANSITIONS,
  REDO_FROM_STATUSES,
} from '../src/queue/queueLogic.js'
import { finalCheckActionLabel } from '../src/lib/uiDeadControls.js'
import { isDemoLoginEnabled } from '../src/lib/demoLogin.js'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const editor = readFileSync(join(root, 'src/components/QueueTicketEditor.jsx'), 'utf8')
const api = readFileSync(join(root, 'src/queue/queueApi.js'), 'utf8')

const TL = { canManageQueue: true, canViewRedoLane: false, canPushToPayment: true }
const SA = { canManageQueue: true, canViewRedoLane: true, canPushToPayment: false }
const VIEWER = { canManageQueue: false, canViewRedoLane: false, canPushToPayment: false }

describe('TL queue status transitions (principal scenarios)', () => {
  it('allows floor path waiting → in_progress → final_checking + cancel', () => {
    assert.equal(canTransitionQueueStatus('waiting', 'in_progress'), true)
    assert.equal(canTransitionQueueStatus('in_progress', 'final_checking'), true)
    assert.equal(canTransitionQueueStatus('waiting', 'cancelled'), true)
    assert.equal(canTransitionQueueStatus('in_progress', 'cancelled'), true)
    assert.equal(canTransitionQueueStatus('final_checking', 'cancelled'), true)
    assert.equal(canTransitionQueueStatus('waiting', 'final_checking'), false)
    assert.equal(canTransitionQueueStatus('waiting', 'for_payment'), false)
    assert.equal(canTransitionQueueStatus('final_checking', 'for_payment'), false)
    assert.equal(canTransitionQueueStatus('for_payment', 'completed'), false)
  })

  it('allows restart from redo → in_progress and return to final_checking', () => {
    assert.equal(canTransitionQueueStatus('redo', 'in_progress'), true)
    assert.equal(canTransitionQueueStatus('redo', 'final_checking'), true)
    assert.deepEqual(QUEUE_STATUS_TRANSITIONS.redo, ['in_progress', 'final_checking', 'cancelled'])
  })

  it('TL waiting: Start + Cancel', () => {
    const f = getQueueTicketActionFlags('waiting', TL)
    assert.deepEqual(f, {
      canStart: true,
      canFinalCheck: false,
      canSendToPayment: false,
      canMarkRedo: false,
      canMarkFailedQa: false,
      canCancel: true,
    })
  })

  it('TL in_progress: Final check + Cancel (no payment)', () => {
    const f = getQueueTicketActionFlags('in_progress', TL)
    assert.deepEqual(f, {
      canStart: false,
      canFinalCheck: true,
      canSendToPayment: false,
      canMarkRedo: false,
      canMarkFailedQa: false,
      canCancel: true,
    })
  })

  it('requires assigned crew before final check or POS handoff for crew-required services', () => {
    assert.equal(getQueueTicketActionFlags('in_progress', { ...TL, hasAssignedCrew: false }).canFinalCheck, false)
    assert.equal(getQueueTicketActionFlags('redo', { ...SA, hasAssignedCrew: false }).canFinalCheck, false)
    assert.equal(getQueueTicketActionFlags('final_checking', { ...TL, hasAssignedCrew: false }).canSendToPayment, false)
    assert.equal(getQueueTicketActionFlags('in_progress', { ...TL, hasAssignedCrew: true }).canFinalCheck, true)
  })

  it('TL final_checking: Send to payment + Cancel', () => {
    const f = getQueueTicketActionFlags('final_checking', TL)
    assert.deepEqual(f, {
      canStart: false,
      canFinalCheck: false,
      canSendToPayment: true,
      canMarkRedo: false,
      canMarkFailedQa: false,
      canCancel: true,
    })
  })

  it('SA final_checking: no Send to payment (only the TL pushes it on)', () => {
    const f = getQueueTicketActionFlags('final_checking', SA)
    assert.equal(f.canSendToPayment, false)
    assert.equal(f.canCancel, true)
  })

  it('TL for_payment / completed / cancelled: no status buttons', () => {
    for (const status of ['for_payment', 'completed', 'cancelled']) {
      assert.deepEqual(getQueueTicketActionFlags(status, TL), {
        canStart: false,
        canFinalCheck: false,
        canSendToPayment: false,
        canMarkRedo: false,
        canMarkFailedQa: false,
        canCancel: false,
      })
    }
  })

  it('SA can mark redo; TL cannot', () => {
    assert.equal(getQueueTicketActionFlags('redo', TL).canStart, false)
    assert.equal(getQueueTicketActionFlags('redo', SA).canStart, true)
    for (const status of REDO_FROM_STATUSES) {
      assert.equal(getQueueTicketActionFlags(status, SA).canMarkRedo, true)
      assert.equal(getQueueTicketActionFlags(status, TL).canMarkRedo, false)
    }
    assert.equal(getQueueTicketActionFlags('waiting', SA).canMarkRedo, false)
  })

  it('viewer has no actions', () => {
    assert.deepEqual(getQueueTicketActionFlags('waiting', VIEWER), {
      canStart: false,
      canFinalCheck: false,
      canSendToPayment: false,
      canMarkRedo: false,
      canMarkFailedQa: false,
      canCancel: false,
    })
  })

  it('TL board includes Services Failed QA without exposing payment', () => {
    assert.deepEqual(getOpsBoardStatuses({ role: 'team_lead' }), ['waiting', 'in_progress', 'final_checking', 'redo'])
  })

  it('final check label stays on floor for TL', () => {
    assert.equal(finalCheckActionLabel(false), 'Final Checking')
    assert.equal(finalCheckActionLabel(true), 'Final Checking')
  })

  it('updateTicketStatus writes final_checking and uses cancelQueueTicket', () => {
    assert.match(api, /canTransitionQueueStatus/)
    assert.match(api, /final_checking_at/)
    assert.match(api, /cancelQueueTicket/)
    assert.match(api, /cancellation_reason/)
    assert.doesNotMatch(api, /Never write status=final_checking first/)
  })

  it('QueueTicketEditor wires shared action flags + cancel', () => {
    assert.match(editor, /getQueueTicketActionFlags/)
    assert.match(editor, /actions\.canStart/)
    assert.match(editor, /actions\.canFinalCheck/)
    assert.match(editor, /actions\.canSendToPayment/)
    assert.match(editor, /actions\.canCancel/)
    assert.match(editor, /cancelQueueTicket/)
  })
})

describe('demo login needs a QA key', () => {
  it('is off without a key in a production build, whatever the host or other flags say', () => {
    assert.equal(isDemoLoginEnabled({ qaKey: '', dev: false, flag: 'true', hostname: 'x.vercel.app' }), false)
    assert.equal(isDemoLoginEnabled({ qaKey: undefined }), false)
  })

  it('the site can only turn it off, never on — BUG-088 was an address that turned it on', () => {
    // No key: off on the test link too. A site rule must never stand in for the key.
    assert.equal(isDemoLoginEnabled({ qaKey: '', dev: false, site: 'hakumauto.vercel.app' }), false)
    // With the key: on the test link, off on the real domain.
    assert.equal(isDemoLoginEnabled({ qaKey: 'k', dev: false, site: 'hakumauto.vercel.app' }), true)
    assert.equal(isDemoLoginEnabled({ qaKey: 'k', dev: false, site: 'hakumautocare.com' }), false)
    assert.equal(isDemoLoginEnabled({ qaKey: 'k', dev: true, site: 'www.hakumautocare.com' }), false)
  })
})
