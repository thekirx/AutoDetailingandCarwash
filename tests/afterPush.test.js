// After a push to main, the main domain is only tested once it serves that commit (docs/system/ENVIRONMENTS.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deployState } from '../scripts/after-push.mjs'

const head = 'aaaa111'
test('live only when every address serves HEAD', () => {
  assert.deepEqual(deployState([{ name: 'main', commit: head }, { name: 'vercel', commit: head }], head), { live: true, waiting: [] })
})

test('an address still on the old build is named', () => {
  assert.deepEqual(deployState([{ name: 'main', commit: 'old' }, { name: 'vercel', commit: head }], head), { live: false, waiting: ['main'] })
})

test('an address that does not answer or has no stamp is waiting, not live', () => {
  assert.deepEqual(deployState([{ name: 'main', commit: null }], head).waiting, ['main'])
})
