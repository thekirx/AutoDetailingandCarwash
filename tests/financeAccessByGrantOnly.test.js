import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { ROLES, canEditFinanceBooks, canManageSiteContent, canReviewDailySheet } from '../src/auth/permissions.js'
import { canEditDailySheet } from '../src/lib/dailySheet.js'

// D-056: finance, payroll, Daily Sheet and site-content rights were also granted by a person's NAME (an ASA whose
// full name contains Lucy, Luci or Robert) and, on screen, by an email containing lucy / assistant / robert.
// Anyone renamed to "Robert" got payroll rights. Access must come only from role and grants. On 27 Dec all 3 real
// ASAs hold every grant these checks need, so no one loses access.
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const dir = join(root, 'supabase', 'migrations')
const file = readdirSync(dir).find((f) => f.endsWith('_access_by_grant_only.sql'))
const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
const flat = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase()

const NO_GRANTS = { content: false, finance_view: false, finance_write: false, pos: false, people: false }
const asa = (full_name, login_email, grants = NO_GRANTS) =>
  ({ role: ROLES.ASSISTANT_SUPER_ADMIN, full_name, login_email, permission_grants: grants })
const NAMED = [asa('Lucy Cuady', 'lucy@example.invalid'), asa('Luci', 'assistant@example.invalid'), asa('Robert', 'robert@example.invalid')]

describe('a name or email never grants rights (D-056, screen)', () => {
  for (const p of NAMED) {
    it(`an ASA named ${p.full_name} with no grants gets no finance, sheet or content rights`, () => {
      assert.equal(canEditFinanceBooks(p), false, 'finance books')
      assert.equal(canReviewDailySheet(p), false, 'review daily sheets')
      assert.equal(canEditDailySheet(p), false, 'edit daily sheets')
      assert.equal(canManageSiteContent(p), false, 'site content')
    })
  }

  it('the grants still give the same rights, whatever the name', () => {
    const p = asa('Anyone', 'anyone@example.invalid', { ...NO_GRANTS, content: true, finance_view: true, finance_write: true })
    assert.equal(canEditFinanceBooks(p), true)
    assert.equal(canReviewDailySheet(p), true)
    assert.equal(canEditDailySheet(p), true)
    assert.equal(canManageSiteContent(p), true)
    assert.equal(canEditDailySheet(asa('Anyone', '', { ...NO_GRANTS, pos: true })), true, 'pos grant edits sheets')
  })

  it('no name or email rule is left in the screen checks', () => {
    for (const f of ['src/auth/permissions.js', 'src/lib/dailySheet.js']) {
      const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n')
      assert.doesNotMatch(code, /includes\('(lucy|luci|robert|assistant)'\)/, f)
    }
  })
})

const FUNCTIONS = [
  'can_manage_site_content()',
  'daily_sheet_can_edit(text)',
  'daily_sheet_can_review()',
  'send_payslip(uuid,text,date,date,integer,integer,text,text)',
  'set_payroll_period_lock(text,date,date,boolean)',
  'set_staff_monthly_salary(uuid,integer)',
  'update_office_payslip(uuid,integer,integer,text,text)',
]

describe('a name never grants rights (D-056, database)', () => {
  it('has a one-transaction migration', () => {
    assert.ok(file, 'no *_access_by_grant_only.sql migration found')
    assert.match(flat, /^\s*begin;/)
    assert.match(flat, /commit;\s*$/)
  })

  it('redefines all 7 functions that checked a name, each guarded by its 27 Dec fingerprint', () => {
    for (const sig of FUNCTIONS) {
      const name = sig.slice(0, sig.indexOf('('))
      assert.match(flat, new RegExp(`create or replace function public\\.${name}\\(`), name)
      assert.ok(flat.includes(`'public.${sig}'::regprocedure`), `guard for ${sig}`)
    }
    assert.ok((flat.match(/raise exception '[^']*changed since 27 dec/g) || []).length >= 1)
  })

  it('leaves no name or email rule in any function', () => {
    const body = flat.slice(flat.indexOf('$guard$;', flat.indexOf('$guard$') + 8))
    assert.doesNotMatch(body, /lucy|luci|robert/)
    assert.doesNotMatch(body, /login_email/)
  })

  it('keeps every grant check that was there', () => {
    for (const g of ["asa_has_grant('content')", "asa_has_grant('finance_view')", "asa_has_grant('finance_write')", "asa_has_grant('pos')", "asa_has_grant('people')"]) {
      assert.ok(flat.includes(g), g)
    }
  })
})
