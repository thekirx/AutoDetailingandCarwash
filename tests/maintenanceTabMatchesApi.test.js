/**
 * The Detailing board's Maintenance tab is shown exactly to the roles the server lets read schedules.
 *
 * Found by the live page walk (24 Dec): Detailer and Investor saw the tab, opened it, and got
 * "403 GET /api/maintenance-schedules" (18 page walks failed). Schedules list customer names and phones,
 * so the server is right; the screen must follow it. One rule, used by both: canViewMaintenanceSchedules.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { ROLES, allowedBookingViews, canViewMaintenanceSchedules } from '../src/auth/permissions.js'

const TABS = [{ id: 'board' }, { id: 'maintenance' }]
const showsTab = (profile) => allowedBookingViews(profile, TABS).some((t) => t.id === 'maintenance')
const API_READERS = new Set(['BossMich', 'assistant_super_admin', 'admin', 'team_lead', 'sales', 'marketing', 'operations_lead'])

describe('Maintenance tab follows the maintenance-schedules API', () => {
  for (const role of Object.values(ROLES)) {
    // Team Lead reads schedules on the floor board (BookingFloorBoard), so the separate tab stays hidden.
    const tab = API_READERS.has(role) && role !== ROLES.TEAM_LEAD
    it(`${role}: may read schedules = ${API_READERS.has(role)}, tab ${tab ? 'shown' : 'hidden'}`, () => {
      assert.equal(canViewMaintenanceSchedules({ role }), API_READERS.has(role))
      assert.equal(showsTab({ role }), tab)
    })
  }

  it('the API checks the same rule (no second role list to drift)', () => {
    const api = readFileSync(new URL('../server/maintenanceSchedulesApi.mjs', import.meta.url), 'utf8')
    assert.match(api, /canViewMaintenanceSchedules\(staff\)/)
    assert.doesNotMatch(api, /const READ_ROLES/)
  })
})
