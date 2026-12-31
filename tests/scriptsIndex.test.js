// B-010: docs/system/SCRIPTS.md says which scripts are the routine and which are one-offs. It is generated from the
// code (package.json, each script's header, who references it), so it cannot drift: regenerate with `npm run docs:scripts`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildScriptsIndex, classify, scriptFiles } from '../scripts/scripts-index.mjs'

test('SCRIPTS.md is current (run npm run docs:scripts after adding, renaming or removing a script)', () => {
  assert.equal(fs.readFileSync('docs/system/SCRIPTS.md', 'utf8').replace(/\r\n/g, '\n'), buildScriptsIndex('.'))
})

test('every npm script that runs a file points at a file that exists', () => {
  const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts
  for (const [name, cmd] of Object.entries(scripts)) {
    for (const m of cmd.matchAll(/(?:node|python)\s+(?:--[\w-]+(?:=\S+)?\s+)*([\w./-]+\.(?:mjs|js|cjs|py))/g)) {
      assert.ok(fs.existsSync(m[1]), `npm run ${name} runs ${m[1]}, which does not exist`)
    }
  }
})

test('a script is routine when an npm script or the workflow docs name it, a helper when only code imports it, else a one-off', () => {
  assert.equal(classify({ npm: ['ready'], docs: false, code: false }), 'routine')
  assert.equal(classify({ npm: [], docs: true, code: false }), 'routine')
  assert.equal(classify({ npm: [], docs: false, code: true }), 'helper')
  assert.equal(classify({ npm: [], docs: false, code: false }), 'one-off')
})

test('the index covers every file in scripts/ (top level and qa/)', () => {
  const names = scriptFiles('.').map((f) => f.file)
  assert.ok(names.includes('scripts/ready.mjs'))
  assert.ok(names.includes('scripts/qa/nextSteps.mjs'))
  assert.ok(!names.some((n) => n.startsWith('scripts/rollback/')), 'undo scripts are listed by the migration contract, not here')
})

test('the old e2e retirement table keeps its own page, is linked, and does not make the scripts it lists "routine"', () => {
  assert.ok(fs.existsSync('docs/system/E2E-SCRIPT-RETIREMENT.md'), 'the hand-written table is kept')
  const md = buildScriptsIndex('.')
  assert.match(md, /\[E2E-SCRIPT-RETIREMENT\.md\]\(E2E-SCRIPT-RETIREMENT\.md\)/)
  const row = md.split('\n').find((l) => l.startsWith('| `e2e-nav-walk.mjs` |'))
  if (row) assert.doesNotMatch(row, /\| routine \|.*E2E-SCRIPT-RETIREMENT/)
  assert.doesNotMatch(md, /E2E-SCRIPT-RETIREMENT\.md`/, 'not cited as a doc that names a script')
})
