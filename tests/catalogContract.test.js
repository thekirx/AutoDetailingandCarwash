import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { routeCatalog, walkableRoutes } from '../e2e/lib/routeCatalog.js'
import { personas, mayOpen, ROLE_IDS } from '../e2e/lib/personas.js'
import { ROLES } from '../src/auth/permissions.js'

/**
 * Contract for the system catalog (docs/system) and the Playwright matrix (e2e/matrix).
 * A new screen must arrive with a one-line purpose note, so the generated docs never go stale,
 * and the catalog must keep reading every route the router declares.
 */
const notes = JSON.parse(readFileSync(new URL('../docs/system/page-notes.json', import.meta.url), 'utf8'))

describe('system catalog contract', () => {
  it('reads every <Route> in src/App.jsx', () => {
    const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
    const declared = (src.match(/<Route\s+(path=|index)/g) || []).length
    // Two declarations share a path with the layout route; the catalog keeps one of each.
    assert.ok(routeCatalog().length >= declared - 2, `catalog has ${routeCatalog().length} routes, App.jsx declares ${declared}`)
  })

  it('every screen has a purpose note in docs/system/page-notes.json', () => {
    const missing = walkableRoutes().map((r) => r.path).filter((p) => !notes[p])
    assert.deepEqual(missing, [], 'add a one-line note for each new screen')
  })

  it('has no stale notes for screens that no longer exist', () => {
    const live = new Set(walkableRoutes().map((r) => r.path))
    assert.deepEqual(Object.keys(notes).filter((p) => !live.has(p)), [])
  })

  it('every operations screen carries a permission key, so the access matrix can test it', () => {
    const ungated = routeCatalog().filter((r) => r.layout === 'operations' && r.kind === 'page' && !r.gate)
      .map((r) => r.path).filter((p) => p !== '/operations')
    assert.deepEqual(ungated, [])
  })

  it('every role has a persona id and at least one screen it can open', () => {
    for (const role of Object.values(ROLES)) assert.ok(ROLE_IDS[role], `no persona id for ${role}`)
    const ops = routeCatalog().filter((r) => r.layout === 'operations' && r.kind === 'page')
    for (const p of personas({ perBranch: false }).filter((x) => x.role && x.role !== 'customer')) {
      assert.ok(ops.some((r) => mayOpen(p, r.gate)), `${p.id} can open no operations screen`)
    }
  })

  it('creates one persona per branch for branch-scoped roles', () => {
    const tl = personas().filter((p) => p.role === ROLES.TEAM_LEAD).map((p) => p.branch)
    assert.deepEqual(tl.sort(), ['bacoor', 'batangas', 'dasmarinas', 'imus'])
  })
})
