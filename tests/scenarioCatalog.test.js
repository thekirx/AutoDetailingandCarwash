/**
 * docs/system/SCENARIOS.md is the one list of everything the shop does and the test that proves it.
 * This keeps it honest: every file it names exists, every ticket status and every /api entry point
 * is listed, and every scenario has a known state. A new status or API without a row fails here.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { QUEUE_STATUS_TRANSITIONS } from '../src/queue/queueLogic.js'
import { BOOKING_STATUS_TRANSITIONS } from '../src/lib/detailingBoardStatuses.js'

const root = path.resolve(import.meta.dirname, '..')
const doc = fs.readFileSync(path.join(root, 'docs/system/SCENARIOS.md'), 'utf8')
const STATES = new Set(['covered', 'partial', 'gap', 'owner', 'manual', 'blocked'])

const rows = doc
  .split(/\r?\n/)
  .filter((line) => /^\| [A-Z]\d{2} \|/.test(line))
  .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))

test('every scenario has a unique id and a known state', () => {
  assert.ok(rows.length >= 80, `expected the full catalogue, found ${rows.length} rows`)
  const ids = rows.map((r) => r[0])
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'duplicate scenario ids')
  for (const r of rows) {
    const state = r[r.length - 1].split(/\s/)[0].replace(/\*/g, '')
    assert.ok(STATES.has(state), `${r[0]} has state "${state}"`)
  }
})

test('every file the catalogue cites exists', () => {
  const cited = [...doc.matchAll(/`((?:tests|e2e|docs|server|src|api|scripts)\/[^`\s*]+\.(?:js|mjs|jsx|md|json))`/g)].map((m) => m[1])
  assert.ok(cited.length > 50)
  const missing = [...new Set(cited)].filter((p) => !fs.existsSync(path.join(root, p)))
  assert.deepEqual(missing, [], 'cited files that do not exist')
})

test('a covered scenario names at least one test that proves it', () => {
  const unproven = rows
    .filter((r) => r[r.length - 1].startsWith('covered'))
    .filter((r) => !/`(tests\/[^`]+\.test\.js|e2e\/[^`]+\.spec\.js)`/.test(r.join(' ')))
    .map((r) => r[0])
  assert.deepEqual(unproven, [])
})

test('every ticket status the code knows is in the status table', () => {
  const statuses = new Set([...Object.keys(QUEUE_STATUS_TRANSITIONS), ...Object.keys(BOOKING_STATUS_TRANSITIONS)])
  const section = doc.split('## Ticket statuses')[1]?.split('\n## ')[0] || ''
  const missing = [...statuses].filter((s) => !section.includes(`\`${s}\``))
  assert.deepEqual(missing, [], 'statuses missing from SCENARIOS.md → Ticket statuses')
})

test('every /api entry point is in the API table', () => {
  const apis = fs.readdirSync(path.join(root, 'api')).filter((f) => f.endsWith('.js'))
  const missing = apis.filter((f) => !doc.includes(`\`api/${f}\``))
  assert.deepEqual(missing, [], 'api files missing from SCENARIOS.md → API surface')
})

test('every ?operation= of every /api file is named in its row of the API table', () => {
  const missing = []
  for (const f of fs.readdirSync(path.join(root, 'api')).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(root, 'api', f), 'utf8')
    const block = src.match(/export const operations = Object\.freeze\(\{([\s\S]*?)\n\}\)/)
    if (!block) continue
    const ops = [...block[1].matchAll(/^\s{2}'([a-z0-9-]+)'\s*:/gm)].map((m) => m[1])
    const row = doc.split('\n').find((line) => line.startsWith(`| \`api/${f}\``)) || ''
    for (const op of ops) if (!row.includes(op)) missing.push(`${f}: ${op}`)
  }
  assert.deepEqual(missing, [], 'operations missing from SCENARIOS.md → API surface')
})
