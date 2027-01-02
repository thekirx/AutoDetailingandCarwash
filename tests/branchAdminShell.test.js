import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ROLES,
  allowRoute,
  canManageServices,
  canAccessPos,
  getOperationsNav,
  redirectForRole,
  isBranchAdmin,
} from '../src/auth/permissions.js'

describe('Branch Admin simplified shell', () => {
  const p = { role: ROLES.ADMIN, branch_slug: 'bacoor', branch_slugs: ['bacoor'] }

  it('isBranchAdmin matches role admin only', () => {
    assert.equal(isBranchAdmin(p), true)
    assert.equal(isBranchAdmin({ role: ROLES.SUPER_ADMIN }), false)
    assert.equal(isBranchAdmin({ role: ROLES.TEAM_LEAD }), false)
  })

  it('homes to POS', () => {
    assert.equal(redirectForRole(ROLES.ADMIN), '/operations/pos')
    assert.equal(redirectForRole(ROLES.SUPER_ADMIN), '/operations/dashboard')
  })

  it('Command nav: Floor, attendance, POS, Inventory restock, reviews, planner, history, audit', () => {
    assert.equal(allowRoute(p, 'inventory'), true)
    assert.deepEqual(
      getOperationsNav(p).map((i) => i.to),
      [
        '/operations/queue',
        '/operations/bookings',
        '/operations/planning',
        '/operations/pos',
        '/operations/finance',
        '/operations/inventory',
        '/operations/employees',
        '/operations/crm',
        '/operations/reviews',
        '/operations/my-advances',
        '/operations/payslips',
        '/operations/history',
        '/operations/system',
      ],
    )
    assert.equal(getOperationsNav(p).some((i) => i.label === 'Floor Board'), false)
    assert.ok(getOperationsNav(p).some((i) => i.label === 'Carwash Queue'))
    assert.equal(getOperationsNav(p).some((i) => i.label === 'Queue'), false)
    assert.equal(getOperationsNav(p).some((i) => i.label === 'Ops Lab'), false)
    assert.equal(getOperationsNav(p).some((i) => i.label === 'Detailing Queue'), false)
    assert.equal(getOperationsNav(p).some((i) => i.label === 'Car Wash Queue'), false)
  })

  it('dock contract matches Command nav (BA uses Command shell, not thumb dock)', () => {
    const nav = getOperationsNav(p)
    const navPaths = nav.map((i) => i.to)
    assert.equal(navPaths.includes('/operations/dashboard'), false)
    assert.ok(navPaths.includes('/operations/queue'))
    assert.ok(navPaths.includes('/operations/employees'))
    assert.ok(navPaths.includes('/operations/pos'))
  })

  it('POS checkout allowed but cannot manage services/merch catalog', () => {
    assert.equal(canAccessPos(p), true)
    assert.equal(canManageServices(p), false)
    assert.equal(canManageServices({ role: ROLES.SUPER_ADMIN }), true)
  })
})

describe('Branch Admin POS checkout and add-ons', () => {
  it('shows ticket-bound services and packages while hiding catalog management', async () => {
    const { readFile } = await import('node:fs/promises')
    const { fileURLToPath } = await import('node:url')
    const { dirname, join } = await import('node:path')
    const root = join(dirname(fileURLToPath(import.meta.url)), '..')
    const src = await readFile(join(root, 'src/pages/PosPage.jsx'), 'utf8')
    assert.match(src, /Merch, coffee and cars waiting to pay — one counter/)
    // Service/package lines are additions to an open queue ticket, never walk-in sales.
    assert.match(src, /if \(branchAdmin\) return \[\{ id: 'bay', label: 'Services & packages'/)
    assert.match(src, /before adding services or packages/)
    assert.match(src, /<DailySheetPanel /)
    assert.doesNotMatch(src, /ShiftCloseWizard/)
    assert.doesNotMatch(src, /Manage services/)
  })
})
