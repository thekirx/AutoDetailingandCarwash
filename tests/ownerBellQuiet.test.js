/**
 * B-003: the bell was noise. Every floor step of every car went to the Owner and the
 * assistant owners (300 alerts for 12 bookings, 4 of 2,597 ever opened). They now hear
 * about money and exceptions only; branch staff keep their own branch's floor alerts.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ROLES } from '../src/auth/permissions.js'
import { NOTIFY_EVENTS, bookingOpsEvent } from '../src/lib/notifyRouting.js'

const OWNERS = [ROLES.SUPER_ADMIN, ROLES.ASSISTANT_SUPER_ADMIN]
const FLOOR_STEPS = ['waiting', 'in_progress', 'final_checking', 'for_releasing', 'redo', 'completed']
const MONEY_AND_EXCEPTIONS = ['for_payment', 'cancelled', 'pending', 'confirmed']

describe('owner bell: money and exceptions only (B-003)', () => {
  for (const status of FLOOR_STEPS) {
    it(`floor step "${status}" does not reach the Owner or assistant owners`, () => {
      const roles = NOTIFY_EVENTS[bookingOpsEvent(status)].roles
      for (const owner of OWNERS) assert.equal(roles.includes(owner), false, `${owner} still hears "${status}"`)
    })
    it(`floor step "${status}" still reaches the branch people`, () => {
      const roles = NOTIFY_EVENTS[bookingOpsEvent(status)].roles
      for (const r of [ROLES.ADMIN, ROLES.TEAM_LEAD, ROLES.OPERATIONS_LEAD]) assert.equal(roles.includes(r), true, `${r} lost "${status}"`)
    })
  }

  for (const status of MONEY_AND_EXCEPTIONS) {
    it(`"${status}" still reaches the Owner and assistant owners`, () => {
      const roles = NOTIFY_EVENTS[bookingOpsEvent(status)].roles
      for (const owner of OWNERS) assert.equal(roles.includes(owner), true, `${owner} lost "${status}"`)
    })
  }

  it('sheets, void asks, inquiries and complaints still reach the owners', () => {
    for (const event of ['sheet_submitted', 'sale_void_requested', 'inquiry', 'complaint']) {
      assert.equal(NOTIFY_EVENTS[event].roles.includes(ROLES.SUPER_ADMIN), true, event)
    }
  })
})
