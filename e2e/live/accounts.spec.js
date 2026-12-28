// Live: every persona can sign in, and the real account behind it has the role and branch the persona claims.
// Read-only. A persona without an account yet is skipped with the reason (QA accounts per branch: plan step 3).
import { test, expect } from '../fixtures/target.js'
import { personas } from '../lib/personas.js'
import { watchPage } from '../lib/inspect.js'

for (const persona of personas({ perBranch: true }).filter((p) => p.role)) {
  test.describe(`account: ${persona.label}`, () => {
    test.use({ profile: persona.profile, persona })

    test(`signs in and has the right role and branch @live @p:${persona.id}`, async ({ page, backend }) => {
      const problems = watchPage(page)
      const row = backend.profileRow
      if (persona.role !== 'customer') {
        expect(row?.readError, 'staff_profiles readable with its own session (RLS)').toBeUndefined()
        expect(row, 'staff_profiles row exists for this account').toBeTruthy()
        expect(row.role, 'database role').toBe(persona.role)
        expect(row.is_active, 'account is active').not.toBe(false)
        expect(row.is_archived, 'account is not archived').not.toBe(true)
        if (persona.branch) {
          const branches = [row.branch_slug, ...(row.branch_slugs || [])].filter(Boolean)
          expect(branches, `assigned to ${persona.branch}`).toContain(persona.branch)
        }
      }
      await page.goto(persona.role === 'customer' ? '/account' : '/operations', { waitUntil: 'domcontentloaded' })
      await page.locator('h1, main, [role=main]').first().waitFor({ timeout: 20_000 })
      const landed = new URL(page.url()).pathname
      expect(landed, 'not sent back to a sign-in page').not.toMatch(/\/(signin|operations\/login)$/)
      expect(problems.filter((p) => p.kind !== 'console'), 'no RLS/CORS/5xx on the first screen').toEqual([])
    })
  })
}
