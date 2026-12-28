// Live journey: the Owner creates the QA staff accounts for every branch through the real
// Employees → Create employee account screen. This is both the "Owner creates staff" test and the way the
// per-branch QA accounts come to exist. It writes to production, so it runs only when asked:
//
//   E2E_CREATE_ACCOUNTS=1 npm run e2e:local -- e2e/live/account-creation --project=desktop-1440 --workers=1
//
// Idempotent: an account that already exists is reported and skipped, never duplicated.
import process from 'node:process'
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { qaAccounts } from '../lib/qaAccounts.js'
import { liveAccountFor } from '../lib/liveAccounts.js'
import { StaffAdminPage } from '../pages/StaffAdminPage.js'

const owner = personas({ perBranch: false }).find((p) => p.id === 'boss')
// Only the QA accounts some persona actually signs in with (the rest of each branch uses demo accounts),
// so the run adds no staff nobody tests with.
const needed = new Set(personas({ perBranch: true }).map((p) => liveAccountFor(p)).filter((id) => id?.startsWith('qa-')))

test.describe('Owner creates QA staff for every branch @journey @desktop-only', () => {
  test.skip(process.env.E2E_CREATE_ACCOUNTS !== '1', 'writes to production: set E2E_CREATE_ACCOUNTS=1 to run')
  test.describe.configure({ mode: 'serial' })
  test.use({ profile: owner.profile, persona: owner })

  for (const acct of qaAccounts().filter((a) => needed.has(a.id))) {
    test(`${acct.fullName} <${acct.email}> @p:boss`, async ({ page, backend }) => {
      const exists = await page.request.get(`${process.env.VITE_SUPABASE_URL}/rest/v1/staff_profiles?login_email=eq.${encodeURIComponent(acct.email)}&select=id,role,branch_slug`, {
        headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${backend.session.access_token}` },
      }).then((r) => r.json()).catch(() => [])
      if (Array.isArray(exists) && exists.length) {
        expect(exists[0].role, 'existing QA account has the expected role').toBe(acct.role)
        test.info().annotations.push({ type: 'note', description: 'already existed' })
        return
      }
      const staff = new StaffAdminPage(page)
      await staff.open()
      await staff.openCreate()
      await staff.create(acct)
      await staff.expectCreated()
      // The database agrees: staff record with the right role, assigned to exactly this branch.
      const headers = { apikey: process.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${backend.session.access_token}` }
      const [row] = await page.request.get(`${process.env.VITE_SUPABASE_URL}/rest/v1/staff_profiles?login_email=eq.${encodeURIComponent(acct.email)}&select=id,role,branch_slug,is_active`, { headers }).then((r) => r.json())
      expect(row, 'staff record created').toBeTruthy()
      expect(row.role).toBe(acct.role)
      expect(row.is_active).not.toBe(false)
      const assigned = await page.request.get(`${process.env.VITE_SUPABASE_URL}/rest/v1/staff_branch_assignments?staff_id=eq.${row.id}&select=branch_slug`, { headers }).then((r) => r.json())
      const branches = [...new Set([row.branch_slug, ...assigned.map((x) => x.branch_slug)].filter(Boolean))]
      expect(branches, 'assigned to exactly this branch').toEqual([acct.branch])
    })
  }
})
