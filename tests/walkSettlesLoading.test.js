// D-087: the axe scan must run only after loading states have settled.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'

it('axeScan waits for loading to settle before it scans', () => {
  const src = readFileSync('e2e/lib/inspect.js', 'utf8')
  const scan = src.slice(src.indexOf('export async function axeScan'))
  assert.ok(scan.indexOf('settleLoading(page)') > -1 && scan.indexOf('settleLoading(page)') < scan.indexOf('.analyze()'))
})
