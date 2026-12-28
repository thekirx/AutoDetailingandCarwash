// WCAG 2.1.1: a table that scrolls sideways must be keyboard-reachable. Safari does not focus scroll boxes by
// itself (axe scrollable-region-focusable, iPhone/WebKit walk, 24 Dec).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execSync } from 'node:child_process'

const files = execSync('git ls-files src', { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.jsx'))

test('every sideways-scrolling table wrapper can take keyboard focus', () => {
  const missing = []
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/<div\b([^>]*overflow-x-auto[^>]*)>\s*<(table|Table)\b/g)) {
      if (!/tabIndex=\{0\}/.test(m[1])) missing.push(`${f}:${src.slice(0, m.index).split('\n').length}`)
    }
  }
  assert.deepEqual(missing, [])
})
