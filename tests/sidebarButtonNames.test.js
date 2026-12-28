// D-080: when the side menu folds to icons (tablet 768 px), its words are hidden, so every menu button needs
// an aria-label of its own. Found by the tablet page walk on 25 Dec (axe button-name on "More" and "Search all…").
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const src = readFileSync(new URL('../src/layouts/OperationsLayout.jsx', import.meta.url), 'utf8')

test('every side-menu button in the Operations layout has an aria-label', () => {
  const blocks = src.split('<SidebarMenuButton').slice(1).map((rest) => rest.slice(0, rest.indexOf('</SidebarMenuButton>')))
  assert.ok(blocks.length >= 5, 'expected the side-menu buttons to be found')
  const unnamed = blocks.filter((b) => !/aria-label=/.test(b)).map((b) => (b.match(/<span[^>]*>([^<]+)<\/span>/) || [])[1] || b.slice(0, 80))
  assert.deepEqual(unnamed, [])
})
