import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

// The write module ratchet (architecture review 27 Dec, candidate 1). An update or delete that row-level security
// hides changes 0 rows with no error, so a screen that only checks `error` says "saved" when nothing was. Every
// update / delete goes through src/lib/checkedWrite.js, which reads the changed rows back. This counts the raw ones
// left per file: a count may only go down (lower the baseline when it does), and a new file must have none.
// Regenerate after converting more: WRITE_RATCHET_UPDATE=1 node --test tests/writeModuleRatchet.test.js
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const baselinePath = join(root, 'tests', 'fixtures', 'raw-write-baseline.json')
const PUBLIC = /src[\\/](pages[\\/]PublicLandingPage\.jsx|components[\\/]public[\\/])/

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : /\.(jsx?|mjs)$/.test(n) ? [p] : []
  })
}

export function rawWrites(src) {
  let count = 0
  for (const m of src.matchAll(/\bsupabase\s*\.from\(\s*['"`][a-z0-9_]+['"`]\s*\)\s*\.(update|delete)\s*\(/g)) {
    const before = src.slice(Math.max(0, m.index - 20), m.index)
    if (/checkedWrite\(\s*$/.test(before)) continue
    const after = src.slice(m.index, m.index + 600).split(/\n\s*\n|;\s*\n|\)\s*\n\s*(?:if|const|let|return|await|setSaving|setLoading|setBusy)\b/)[0]
    if (/\.select\s*\(/.test(after)) continue // reads rows back and checks them itself
    count++
  }
  return count
}

const current = {}
for (const f of files(join(root, 'src'))) {
  if (PUBLIC.test(f)) continue
  const n = rawWrites(readFileSync(f, 'utf8'))
  if (n) current[relative(root, f).replace(/\\/g, '/')] = n
}

if (process.env.WRITE_RATCHET_UPDATE) writeFileSync(baselinePath, JSON.stringify(current, null, 2) + '\n')
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))

test('no file gained a raw update/delete outside the write module', () => {
  const grew = Object.entries(current).filter(([f, n]) => n > (baseline[f] || 0)).map(([f, n]) => `${f}: ${n} (was ${baseline[f] || 0})`)
  assert.deepEqual(grew, [], 'wrap new updates / deletes in checkedWrite(...) from src/lib/checkedWrite.js')
})

test('the baseline is tight: lower it when a file loses raw writes', () => {
  const shrank = Object.entries(baseline).filter(([f, n]) => (current[f] || 0) < n).map(([f, n]) => `${f}: ${current[f] || 0} (baseline ${n})`)
  assert.deepEqual(shrank, [], 'run WRITE_RATCHET_UPDATE=1 node --test tests/writeModuleRatchet.test.js')
})

test('the converted money and queue saves stay converted', () => {
  for (const f of ['src/queue/queueApi.js', 'src/pages/VouchersPage.jsx', 'src/pages/finance/FinanceVendorsTab.jsx', 'src/pages/finance/FinanceBillForm.jsx', 'src/pages/ProductsManagePage.jsx']) {
    assert.match(readFileSync(join(root, f), 'utf8'), /checkedWrite\(/, f)
  }
})
