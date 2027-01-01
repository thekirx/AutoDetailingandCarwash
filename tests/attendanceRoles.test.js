import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_ATTENDANCE_ROLES,
  normalizeAttendanceRoles,
  peopleInAttendanceRoles,
  ATTENDANCE_ROLE_OPTIONS,
} from '../src/lib/attendanceRoles.js'
import { canEditAttendanceRoles } from '../src/auth/permissions.js'
import { mergeAttendancePeople } from '../src/lib/attendanceGeo.js'

describe('attendance role config (SA-owned)', () => {
  it('exposes labeled options covering every ops role', () => {
    const keys = ATTENDANCE_ROLE_OPTIONS.map((o) => o.value)
    assert.ok(keys.includes('staff'))
    assert.ok(keys.includes('team_lead'))
    assert.ok(keys.includes('admin'))
    assert.ok(keys.includes('BossMich'))
    assert.ok(keys.includes('detailer') && keys.includes('video_editor'), 'D-142')
    assert.equal(keys.length, 8)
    assert.deepEqual(DEFAULT_ATTENDANCE_ROLES, ['staff', 'team_lead', 'admin'])
  })

  it('normalizeAttendanceRoles drops unknown + empties, dedupes, keeps order', () => {
    assert.deepEqual(
      normalizeAttendanceRoles(['staff', 'staff', 'nope', 'team_lead', '']),
      ['staff', 'team_lead'],
    )
  })

  it('normalizeAttendanceRoles falls back to defaults when empty/invalid', () => {
    assert.deepEqual(normalizeAttendanceRoles(null), [...DEFAULT_ATTENDANCE_ROLES])
    assert.deepEqual(normalizeAttendanceRoles([]), [...DEFAULT_ATTENDANCE_ROLES])
    assert.deepEqual(normalizeAttendanceRoles({ roles: ['staff'] }), ['staff'])
  })

  it('peopleInAttendanceRoles filters strictly by configured roles', () => {
    const people = [
      { id: '1', role: 'staff', full_name: 'A' },
      { id: '2', role: 'team_lead', full_name: 'B' },
      { id: '3', role: 'admin', full_name: 'C' },
      { id: '4', role: 'marketing', full_name: 'D' },
    ]
    const filtered = peopleInAttendanceRoles(people, ['staff', 'team_lead'])
    assert.deepEqual(filtered.map((p) => p.id), ['1', '2'])
  })

  it('mergeAttendancePeople then role filter keeps TL before staff', () => {
    const merged = mergeAttendancePeople(
      [{ id: 'a', full_name: 'Staff A', role: 'staff' }],
      [{ id: 'b', full_name: 'TL B', role: 'team_lead' }],
    )
    const onlyTl = peopleInAttendanceRoles(merged, ['team_lead'])
    assert.equal(onlyTl.length, 1)
    assert.equal(onlyTl[0].role, 'team_lead')
  })
})

describe('canEditAttendanceRoles — Owner or assistant owner with people (owner decision 28 Dec 2026: assistant owners have the Owner’s access through grants)', () => {
  it('allows BossMich', () => {
    assert.equal(canEditAttendanceRoles({ role: 'BossMich' }), true)
  })

  it('allows an assistant owner with people; denies one without it, admin, team_lead, staff', () => {
    assert.equal(canEditAttendanceRoles({ role: 'assistant_super_admin', permission_grants: { people: true } }), true)
    assert.equal(canEditAttendanceRoles({ role: 'assistant_super_admin', permission_grants: { people: false } }), false)
    for (const role of ['admin', 'team_lead', 'staff', 'marketing']) {
      assert.equal(canEditAttendanceRoles({ role }), false, role)
    }
  })
})
