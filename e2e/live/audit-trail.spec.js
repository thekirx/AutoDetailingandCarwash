// Live: an attendance override changes pay, so it must be in the audit log (J12, found missing 24 Dec).
//
//   E2E_JOURNEY=1 npm run e2e:local -- e2e/live/audit-trail --project=desktop-1440 --workers=1
//
// Bacoor Branch Admin re-saves Crew One (QA account, daily rate 0) as Absent for today. Crew One must
// already be absent (no real change, no pay effect); the test refuses to run otherwise.
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { manilaTodayISO } from '../../src/lib/bookingLead.js'
import { AttendancePage } from '../pages/AttendancePage.js'
import { attendanceFor, auditSince } from '../lib/verify.js'

const TODAY = manilaTodayISO()
const CREW = 'Crew One'
const CREW_ID = 'f5b65413-8ea1-4680-996d-348e543397fd'
const P = Object.fromEntries(personas({ perBranch: true }).map((p) => [p.id, p]))

test.describe('audit trail (live) @journey @desktop-only', () => {
  test.skip(process.env.E2E_JOURNEY !== '1', 'writes to production: set E2E_JOURNEY=1 to run')
  test.use({ profile: P['admin-bacoor'].profile, persona: P['admin-bacoor'] })

  test('a Branch Admin attendance override is in the audit log with who, branch and day @p:admin-bacoor', async ({ page, backend }) => { // eslint-disable-line no-unused-vars -- backend signs the persona in
    const before = await attendanceFor(CREW_ID, TODAY)
    test.skip(before?.status !== 'absent', `${CREW} is not marked absent today; this check only re-saves an absent day`)
    const since = new Date(Date.now() - 5_000).toISOString()
    const att = new AttendancePage(page)
    await att.openRegister(CREW)
    await att.override(CREW, 'Absent')
    expect((await attendanceFor(CREW_ID, TODAY)).status).toBe('absent')
    await expect.poll(async () => (await auditSince(since)).filter((r) => r.entity_type === 'staff_attendance').length, { timeout: 20_000 }).toBe(1)
    const [row] = (await auditSince(since)).filter((r) => r.entity_type === 'staff_attendance')
    expect(row.action).toBe('attendance_override')
    expect(row.actor_role).toBe('admin')
    expect(row.actor_id).toBeTruthy()
    expect(row.meta).toMatchObject({ branch: 'bacoor', staff_id: CREW_ID, date: TODAY, status: 'absent' })
  })
})
