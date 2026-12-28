// K08: the first page load must not download heavy feature libraries. On 24 Dec every page preloaded the whole
// charts chunk (~109 KB compressed) because the 300-byte clsx helper had been bundled into it.
// Reads the last build (dist/); `npm run build` first. Skips when there is no build.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const dist = 'dist'
const HEAVY = /^(charts|calendar|maps|three|csv)-/

function staticGraph(entry) {
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    const src = fs.readFileSync(path.join(dist, 'assets', file), 'utf8')
    // static imports only (dynamic import() loads on demand and is fine)
    for (const m of src.matchAll(/(?:^|[;}\s])import\s*(?:[\w${},*\s]+from\s*)?"\.\/([^"]+\.js)"/g)) walk(m[1])
  }
  walk(entry)
  return [...seen]
}

test('the start-up bundle loads no heavy feature library', { skip: !fs.existsSync(path.join(dist, 'index.html')) && 'no build' }, () => {
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
  const preloaded = [...html.matchAll(/\/assets\/([^"]+\.js)"/g)].map((m) => m[1])
  const entry = preloaded.find((f) => f.startsWith('index-'))
  assert.ok(entry, 'found the entry script')
  const loaded = new Set([...preloaded, ...staticGraph(entry)])
  assert.deepEqual([...loaded].filter((f) => HEAVY.test(f)), [])
})

// The Team Lead queue and the POS shared a chunk with the Owner's money chart, so the floor downloaded the whole
// charts library for screens with no chart (24 Dec). The chart panels load on demand instead.
test('floor and POS screens do not load the charts library up front', { skip: !fs.existsSync(path.join(dist, 'index.html')) && 'no build' }, () => {
  const files = fs.readdirSync(path.join(dist, 'assets')).filter((f) => /^(OperationsPages|PosPage)-.*\.js$/.test(f))
  assert.ok(files.length >= 2, 'found the floor and POS chunks')
  const pulled = files.filter((f) => staticGraph(f).some((g) => g.startsWith('charts-')))
  assert.deepEqual(pulled, [])
})
