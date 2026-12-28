import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { allowRoute, ROLES } from '../src/auth/permissions.js'

// D-102: Planning and the form results board showed "Detailing Schedule" to Crew, who cannot open
// the schedule, so the button led to "no access". Show it only to people the router lets in.
describe('Detailing Schedule links follow the bookings route rule (D-102)', () => {
  it('Crew cannot open the schedule; a Team Lead and the Owner can', () => {
    assert.equal(allowRoute({ role: ROLES.STAFF, branch: 'bacoor' }, 'bookings'), false)
    assert.equal(allowRoute({ role: ROLES.TEAM_LEAD, branch: 'bacoor' }, 'bookings'), true)
    assert.equal(allowRoute({ role: 'BossMich' }, 'bookings'), true)
  })

  for (const file of ['src/pages/planning/PlanningFormsSmartPanel.jsx', 'src/pages/FormResultsBoardPage.jsx']) {
    it(`${file}: every schedule link is behind canOpenSchedule`, () => {
      const src = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
      assert.match(src, /const canOpenSchedule = allowRoute\(profile, 'bookings'\)/)
      const links = [...src.matchAll(/to="\/operations\/bookings"/g)]
      assert.ok(links.length > 0)
      for (const m of links) {
        const before = src.slice(Math.max(0, m.index - 400), m.index)
        assert.match(before, /canOpenSchedule/, `ungated schedule link near: ${src.slice(m.index - 120, m.index + 40)}`)
      }
    })
  }
})
