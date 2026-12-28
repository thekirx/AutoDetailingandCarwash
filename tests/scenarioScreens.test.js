/**
 * Every screen the router can show has a row in SCENARIOS.md "Screens", and every scenario that row cites exists.
 * A new <Route> in src/App.jsx without a row fails here, so no page is ever left out of the catalogue.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { routeCatalog } from '../e2e/lib/routeCatalog.js'

const root = path.resolve(import.meta.dirname, '..')
const doc = fs.readFileSync(path.join(root, 'docs/system/SCENARIOS.md'), 'utf8')
const lines = doc.split(/\r?\n/)
const scenarioIds = new Set(lines.filter((l) => /^\| [A-Z]\d{2} \|/.test(l)).map((l) => l.split('|')[1].trim()))
const start = lines.findIndex((l) => /^## Screens\b/.test(l))
const screenRows = start < 0 ? [] : lines.slice(start + 1).filter((l, i, a) => l.startsWith('| `') && !a.slice(0, i).some((x) => /^## /.test(x)))
const listed = new Map(screenRows.map((l) => {
  const cells = l.split('|').slice(1, -1).map((c) => c.trim())
  return [cells[0].replace(/`/g, ''), cells]
}))

test('SCENARIOS.md has a Screens section', () => {
  assert.ok(start > -1, 'add a "## Screens" section')
})

test('every routed screen has a row in Screens', () => {
  const pages = [...new Set(routeCatalog().filter((r) => r.kind === 'page').map((r) => r.path))]
  assert.ok(pages.length >= 80, `expected the whole router, found ${pages.length}`)
  assert.deepEqual(pages.filter((p) => !listed.has(p)), [], 'screens with no row in SCENARIOS.md Screens')
})

test('every Screens row names scenarios that exist, and no screen that no longer exists', () => {
  const pages = new Set(routeCatalog().filter((r) => r.kind === 'page').map((r) => r.path))
  const stale = [...listed.keys()].filter((p) => !pages.has(p))
  assert.deepEqual(stale, [], 'rows for screens that are gone')
  const missing = []
  for (const [p, cells] of listed) {
    const ids = (cells.at(-1).match(/\b[A-Z]\d{2}\b/g) || [])
    if (!ids.length) missing.push(`${p}: no scenario id`)
    for (const id of ids) if (!scenarioIds.has(id)) missing.push(`${p}: ${id} is not a scenario`)
  }
  assert.deepEqual(missing, [])
})
