// 31 Dec: a run stopped at its time limit left its preview server running (Windows kills only the parent), and every
// later mocked run reused that server and its old build, so tests "passed" against code that was no longer there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stopTreeCommand, reuseRefusal } from '../e2e/lib/runnerSafety.js'

test('on Windows the time limit stops the whole process tree, not just Playwright', () => {
  assert.deepEqual(stopTreeCommand('win32', 4242), ['taskkill', ['/pid', '4242', '/T', '/F']])
})

test('elsewhere it signals the process group the run was started in', () => {
  assert.deepEqual(stopTreeCommand('linux', 4242), null)
})

test('a mocked or local run refuses to start when a server is already on its port (it would test an old build)', () => {
  const why = reuseRefusal({ target: 'mock', port: 4180, listening: true, reuse: false, server: 'build' })
  assert.match(why, /4180/)
  assert.match(why, /old build/)
  assert.match(why, /E2E_REUSE=1/)
})

test('it starts when the port is free, when reuse is asked for, for the dev server, or for a remote target', () => {
  assert.equal(reuseRefusal({ target: 'mock', port: 4180, listening: false, reuse: false, server: 'build' }), '')
  assert.equal(reuseRefusal({ target: 'mock', port: 4180, listening: true, reuse: true, server: 'build' }), '')
  assert.equal(reuseRefusal({ target: 'mock', port: 5173, listening: true, reuse: false, server: 'dev' }), '')
  assert.equal(reuseRefusal({ target: 'vercel', port: 4175, listening: true, reuse: false, server: 'build' }), '')
})
