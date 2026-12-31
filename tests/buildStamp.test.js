// The live site must say which commit it runs, so "did my push go live?" is a check, not a guess
// (docs/system/ENVIRONMENTS.md, "After a push"). version.json carries it; scripts/after-push.mjs waits for it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCommit, versionPayload } from '../scripts/buildStamp.mjs'

test('Vercel builds stamp the commit Vercel built', () => {
  assert.equal(buildCommit({ VERCEL_GIT_COMMIT_SHA: 'abc123def' }, () => 'local'), 'abc123def')
})

test('local builds stamp the checked-out commit', () => {
  assert.equal(buildCommit({}, () => 'f00dcafe\n'), 'f00dcafe')
})

test('a build outside git says unknown instead of failing', () => {
  assert.equal(buildCommit({}, () => { throw new Error('not a git repo') }), 'unknown')
})

test('version.json keeps version and builtAt and adds the commit', () => {
  const p = JSON.parse(versionPayload({ version: 'v1', commit: 'abc', now: new Date('2027-01-01T00:00:00Z') }))
  assert.deepEqual(p, { version: 'v1', builtAt: '2027-01-01T00:00:00.000Z', commit: 'abc' })
})
