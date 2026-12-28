import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import {
  canAccessDataCenter,
  canChangeTicketAtStatus,
  canCreateAdminAccounts,
  canCreateBookings,
  canEditAttendanceRoles,
  canEditBookings,
  canEditDeleteFormResults,
  canManageVehicleCatalog,
  isOwnerLevel,
} from '../src/auth/permissions.js'
import { creatableRolesFor } from '../server/provisionStaff.mjs'
import { transitionAllowedForRole } from '../server/bookingStatusTransitions.mjs'

// Owner decision 28 Dec 2026: the assistant owners (Lucy, Robert, B...) have the Owner's access. Screen and server
// use one rule: the Owner, or an assistant owner holding the grant of that area (all three hold every grant), so
// the Owner can still switch an area off per person. The database side: 20261228130000_assistant_owner_parity.sql.
const ALL_GRANTS = Object.fromEntries(
  ['crm', 'pos', 'audit', 'people', 'content', 'history', 'kpi_all', 'reports', 'reviews', 'bookings', 'branches', 'inquiries',
    'queue_all', 'rbac_edit', 'memberships', 'branches_all', 'finance_view', 'finance_write', 'notifications', 'planning_edit',
    'services_merch'].map((k) => [k, true]),
)
const owner = { role: 'BossMich', permission_grants: {} }
const lucy = { role: 'assistant_super_admin', full_name: 'Lucy', permission_grants: ALL_GRANTS }
const asaNothing = { role: 'assistant_super_admin', full_name: 'Lucy', permission_grants: Object.fromEntries(Object.keys(ALL_GRANTS).map((k) => [k, false])) }
const branchAdmin = { role: 'admin', permission_grants: {} }
const teamLead = { role: 'team_lead', permission_grants: {} }

const OWNER_AREAS = {
  canManageVehicleCatalog: (p) => canManageVehicleCatalog(p),
  canEditAttendanceRoles: (p) => canEditAttendanceRoles(p),
  canEditBookings: (p) => canEditBookings(p),
  canEditDeleteFormResults: (p) => canEditDeleteFormResults(p),
  canAccessDataCenter: (p) => canAccessDataCenter(p),
  canCreateAdminAccounts: (p) => canCreateAdminAccounts(p),
  'canChangeTicketAtStatus(completed)': (p) => canChangeTicketAtStatus(p, 'completed'),
}

describe('Assistant owners have the Owner’s access, through grants (owner decision 28 Dec 2026)', () => {
  it('isOwnerLevel: the Owner always; an assistant owner with the grant; nobody else', () => {
    assert.equal(isOwnerLevel(owner, 'pos'), true)
    assert.equal(isOwnerLevel(lucy, 'pos'), true)
    assert.equal(isOwnerLevel(asaNothing, 'pos'), false)
    assert.equal(isOwnerLevel(branchAdmin, 'pos'), false)
    assert.equal(isOwnerLevel(null, 'pos'), false)
  })

  for (const [name, check] of Object.entries(OWNER_AREAS)) {
    it(`${name}: Owner and Lucy yes; an assistant owner with the grant off, Branch Admin and Team Lead no`, () => {
      assert.equal(check(owner), true, 'owner')
      assert.equal(check(lucy), true, 'lucy')
      assert.equal(check(asaNothing), false, 'asa with grants off')
      assert.equal(check(teamLead), false, 'team lead')
    })
  }

  it('Team Lead keeps creating bookings; Lucy now can too', () => {
    assert.equal(canCreateBookings(teamLead), true)
    assert.equal(canCreateBookings(lucy), true)
    assert.equal(canCreateBookings(branchAdmin), false)
  })

  it('Lucy may create the same account roles as the Owner (rbac_edit), never another Owner', () => {
    assert.deepEqual(creatableRolesFor('assistant_super_admin', ALL_GRANTS), creatableRolesFor('BossMich'))
    assert.ok(!creatableRolesFor('assistant_super_admin', ALL_GRANTS).includes('BossMich'))
    assert.deepEqual(creatableRolesFor('assistant_super_admin', { rbac_edit: false }), ['team_lead', 'staff', 'detailer'])
  })

  it('booking status moves: an assistant owner has the Owner’s wider moves', () => {
    for (const [from, to] of [['in_progress', 'waiting'], ['for_payment', 'cancelled'], ['final_checking', 'in_progress']]) {
      assert.equal(transitionAllowedForRole(from, to, 'assistant_super_admin'), transitionAllowedForRole(from, to, 'BossMich'), `${from} -> ${to}`)
    }
  })

  it('no access rule anywhere depends on a person’s name (D-056 leftovers in the server)', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..')
    for (const file of ['server/financeOwnerOps.mjs', 'server/provisionStaff.mjs']) {
      const src = readFileSync(join(root, file), 'utf8')
      assert.doesNotMatch(src, /includes\('(lucy|luci|robert)'\)/, file)
    }
  })
})
