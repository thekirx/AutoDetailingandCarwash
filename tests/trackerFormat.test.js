// `npm run next` reads these files (docs/system/WORKFLOW.md). Keep them machine-readable.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseTable } from '../scripts/qa/nextSteps.mjs'

const read = (f) => fs.readFileSync(`docs/system/${f}`, 'utf8')
const dupes = (ids) => ids.filter((id, i) => ids.indexOf(id) !== i)

test('defect ids are unique', () => {
  const ids = parseTable(read('DEFECTS.md')).map((r) => r[0])
  assert.ok(ids.length > 50)
  assert.deepEqual(dupes(ids), [])
})

test('backlog rows have a unique id, a known kind and a known state', () => {
  const KINDS = ['missing button', 'missing step', 'redesign', 'feature', 'simplify']
  const STATES = ['idea', 'needs decision', 'needs design', 'ready', 'building', 'done', 'dropped']
  const rows = parseTable(read('BACKLOG.md'))
  assert.deepEqual(dupes(rows.map((r) => r[0])), [])
  for (const r of rows) {
    assert.equal(r.length, 7, `${r[0]} has 7 cells`)
    assert.ok(KINDS.includes(r[1]), `${r[0]} kind "${r[1]}"`)
    assert.ok(STATES.some((s) => r[6].startsWith(s)), `${r[0]} state "${r[6]}"`)
  }
})

test('the inbox keeps its New and Sorted sections', () => {
  const inbox = read('INBOX.md')
  assert.match(inbox, /^## New\s*$/m)
  assert.match(inbox, /^## Sorted\s*$/m)
})
