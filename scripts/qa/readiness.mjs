/**
 * The "is the live system healthy?" checks behind `npm run ready` (tests/readinessRun.test.js).
 * Quick list: read-only probes of production, about 1-2 minutes. Full list: adds the code gates.
 */
import { spawn } from 'node:child_process'

const node = (id, label, ...args) => ({ id, label, cmd: ['node', ...args] })

export const READY_CHECKS = [
  node('envs', 'main domain and Vercel link serve the same build', 'scripts/probe-environments.mjs'),
  node('signup', 'Supabase open sign-up is off (D-007)', 'scripts/probe-auth-signup.mjs'),
  node('api-auth', 'no /api handler is reachable without sign-in', 'scripts/audit-api-auth.mjs'),
  node('qa-footprint', 'QA accounts are not in payroll, KPI or pay lines (F06)', 'scripts/probe-qa-footprint.mjs'),
  node('rls', 'no RLS or permission errors in the last 24 h of real traffic', 'scripts/db-rls-error-scan.mjs', '24'),
  node('writes', 'every screen write has a grant and a policy', 'scripts/qa/frontend-write-policy-audit.mjs'),
]

export const FULL_CHECKS = [
  ...READY_CHECKS,
  { id: 'unit', label: 'unit tests', cmd: ['npm', 'test'] },
  { id: 'lint', label: 'eslint', cmd: ['npx', 'eslint', '.'] },
  { id: 'build', label: 'production build', cmd: ['npm', 'run', 'build'] },
  node('secrets', 'no secret in the built bundle', 'scripts/check-bundle-secrets.mjs'),
]

/** Run each check (all of them, so one report shows everything) and say GO or NO-GO. `run` is injectable for tests. */
export async function runReadiness({ checks, run = defaultRun }) {
  const results = []
  for (const c of checks) {
    let r
    try {
      r = await run(c)
    } catch (err) {
      r = { code: 1, out: `could not run: ${err?.message || err}` }
    }
    const pass = r.code === 0
    results.push({ id: c.id, label: c.label, status: pass ? 'pass' : c.advisory ? 'warn' : 'fail', detail: String(r.out || '').trim().split('\n').slice(-4).join(' | ').slice(0, 400) })
  }
  const failed = results.filter((x) => x.status === 'fail')
  return { go: results.length > 0 && failed.length === 0, results, failed }
}

function defaultRun(c) {
  return new Promise((resolve) => {
    const p = spawn(c.cmd[0], c.cmd.slice(1), { shell: process.platform === 'win32' && /^(npm|npx)$/.test(c.cmd[0]), env: process.env })
    let out = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { out += d })
    p.on('error', (e) => resolve({ code: 1, out: `could not run: ${e.message}` }))
    p.on('close', (code) => resolve({ code: code ?? 1, out }))
  })
}
