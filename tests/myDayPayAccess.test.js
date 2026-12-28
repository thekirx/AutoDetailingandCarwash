// Day crew can reach their own pay: crew from the dock, Team Leads and detailers from More.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { allowRoute, canAccessMyPayslips, getDetailerMore, getStaffDock, getTeamLeadMore, ROLES } from '../src/auth/permissions.js'

const crew = { id: 'c1', role: ROLES.STAFF, branch_slug: 'bacoor', is_active: true }
const tl = { id: 't1', role: ROLES.TEAM_LEAD, branch_slug: 'bacoor', is_active: true }
const detailer = { id: 'd1', role: ROLES.DETAILER, branch_slug: 'bacoor', is_active: true }
const myPay = (items) => items.find((i) => i.to === '/operations/payslips')

test('crew, Team Leads and detailers may open their pay page; investors may not', () => {
  for (const p of [crew, tl, detailer]) {
    assert.equal(canAccessMyPayslips(p), true, p.role)
    assert.equal(allowRoute(p, 'payslips'), true, p.role)
  }
  assert.equal(canAccessMyPayslips({ role: ROLES.INVESTOR }), false)
})

test('the link is called "My pay" for day crew', () => {
  assert.equal(myPay(getStaffDock(crew))?.label, 'My pay')
  assert.equal(myPay(getTeamLeadMore(tl))?.label, 'My pay')
  assert.equal(myPay(getDetailerMore(detailer))?.label, 'My pay')
  assert.ok(getStaffDock(crew).length <= 5, 'the crew dock still fits a phone')
})

test('the pay page shows day pay to day crew from the server, not from Daily Sheets they cannot read', () => {
  const page = readFileSync('src/pages/MyPayslipsPage.jsx', 'utf8')
  assert.match(page, /isDayCrewRole\(profile\?\.role\)/)
  assert.match(page + readFileSync('src/lib/myDayPayApi.js', 'utf8'), /operation=my-day-pay/)
  const api = readFileSync('api/staff.js', 'utf8')
  assert.match(api, /'my-day-pay': handleMyDayPayRequest/)
})
