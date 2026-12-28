// K08: Vite names every built file by its content hash, so /assets/* can be cached for a year. On 24 Dec the live
// site sent "max-age=0, must-revalidate" for them, so each visit re-asked the server for ~30 files.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))

test('built, content-hashed assets are cached for a year as immutable', () => {
  const rule = (vercel.headers || []).find((h) => h.source === '/assets/(.*)')
  assert.ok(rule, 'a header rule for /assets/(.*)')
  const cache = rule.headers.find((h) => h.key.toLowerCase() === 'cache-control')?.value || ''
  assert.match(cache, /max-age=31536000/)
  assert.match(cache, /immutable/)
})

test('the app shell itself is never cached for long, so a deploy shows at once', () => {
  const long = (vercel.headers || []).filter((h) => !h.source.startsWith('/assets/'))
    .flatMap((h) => h.headers.filter((x) => x.key.toLowerCase() === 'cache-control' && /max-age=[1-9]/.test(x.value)).map(() => h.source))
  assert.deepEqual(long, [])
})
