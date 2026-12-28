// The top bar says which Finance tab is open, not "Overview & Books" for all of them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getOperationsNav, ROLES } from '../src/auth/permissions.js'
import { resolveOpsBreadcrumb } from '../src/lib/opsNavigationRegistry.js'
import { FINANCE_TABS } from '../src/lib/financeData.js'

const nav = getOperationsNav({ role: ROLES.SUPER_ADMIN })
const crumb = (search) => resolveOpsBreadcrumb(nav, '/operations/finance', search, 'Ops')

test('Finance with no tab, or Home, is Overview & Books', () => {
  assert.equal(crumb(''), 'Financials / Overview & Books')
  assert.equal(crumb('?tab=overview'), 'Financials / Overview & Books')
})

test('every other Finance tab names itself in the top bar', () => {
  for (const t of FINANCE_TABS.filter((x) => x.id !== 'overview')) {
    assert.equal(crumb(`?tab=${t.id}&period=last_30`), `Financials / ${t.label}`, t.id)
  }
})

test('other hubs keep their breadcrumbs', () => {
  assert.equal(resolveOpsBreadcrumb(nav, '/operations/inventory', '?tab=cars', 'Ops'), 'Catalog & Inventory / Vehicle List')
})
