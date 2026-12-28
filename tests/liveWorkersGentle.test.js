// D-093: every live target (local, vercel, prod) uses the one production database (Supabase's smallest compute:
// 60 connections, ~1 GB). Four parallel browsers on 26 Dec caused 33 statement timeouts in two hours and one 500
// on the public home stats, while real staff could be using it. Live runs default to 2 workers; mock keeps 8.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'
import { workerCount } from '../e2e/lib/workers.js'

it('live targets default to 2 workers, mock to 8, CI to 2', () => {
  for (const target of ['local', 'vercel', 'prod']) assert.equal(workerCount({ target, env: {} }), 2, target)
  assert.equal(workerCount({ target: 'mock', env: {} }), 8)
  assert.equal(workerCount({ target: 'mock', env: { CI: '1' } }), 2)
})

it('E2E_WORKERS still overrides, and a bad value falls back to the default', () => {
  assert.equal(workerCount({ target: 'vercel', env: { E2E_WORKERS: '1' } }), 1)
  assert.equal(workerCount({ target: 'mock', env: { E2E_WORKERS: '4' } }), 4)
  assert.equal(workerCount({ target: 'vercel', env: { E2E_WORKERS: 'lots' } }), 2)
})

it('playwright.config.js takes its worker count from workerCount', () => {
  const src = readFileSync('playwright.config.js', 'utf8')
  assert.match(src, /workers:\s*workerCount\(/)
})
