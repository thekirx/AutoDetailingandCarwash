import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Contract for the CI workflow (.github/workflows/ci.yml).
 *
 * The repo had no CI at all: lint, 3,000+ unit tests, the API auth audit and the
 * build only ran when someone remembered to. This file pins what the workflow must
 * do and, just as important, what it must never be able to do:
 *
 *   - it must run the checks the team already relies on;
 *   - it must never carry a real secret or point at the production database,
 *     because pull requests (including forks) execute it;
 *   - it must stay least-privilege and bounded in time.
 *
 * It reads the YAML as text on purpose: no new dependency, and the assertions are
 * about presence of commands and absence of dangerous values, not YAML structure.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const workflowPath = join(root, '.github', 'workflows', 'ci.yml')
const PRODUCTION_PROJECT_REF = 'lybxhpzzqqyqswvuwpxv'

function workflow() {
  assert.ok(existsSync(workflowPath), '.github/workflows/ci.yml must exist')
  return readFileSync(workflowPath, 'utf8')
}

describe('CI workflow contract', () => {
  it('exists and runs on pull requests and on pushes to main', () => {
    const yml = workflow()
    assert.match(yml, /^on:\s*$/m)
    assert.match(yml, /^\s+pull_request:/m)
    assert.match(yml, /^\s+push:\s*\n\s+branches:\s*\[\s*main\s*\]/m)
  })

  it('never uses pull_request_target (it would run untrusted code with secrets)', () => {
    assert.doesNotMatch(workflow(), /pull_request_target/)
  })

  it('is least-privilege: read-only contents permission at the top level', () => {
    assert.match(workflow(), /^permissions:\s*\n\s+contents:\s*read\s*$/m)
  })

  it('cancels superseded runs for the same ref', () => {
    const yml = workflow()
    assert.match(yml, /^concurrency:/m)
    assert.match(yml, /cancel-in-progress:\s*true/)
  })

  it('bounds every job with a timeout', () => {
    const yml = workflow()
    const jobsSection = yml.split(/^jobs:\s*$/m)[1] || ''
    const jobs = (jobsSection.match(/^ {2}[a-z][a-z0-9-]*:\s*$/gm) || []).length
    const timeouts = (jobsSection.match(/timeout-minutes:\s*\d+/g) || []).length
    assert.ok(jobs >= 2, 'expected at least two jobs')
    assert.equal(timeouts, jobs, 'every job needs timeout-minutes')
  })

  it('installs from the lockfile with npm ci, never npm install', () => {
    const yml = workflow()
    assert.match(yml, /npm ci/)
    assert.doesNotMatch(yml, /npm install/)
  })

  it('runs the checks the team already relies on', () => {
    const yml = workflow()
    for (const command of [
      'npm run lint',
      'npm test',
      'npm run check',
      'npm run audit:api-auth',
      'npm run build',
      'npm run e2e:mock',
    ]) {
      assert.ok(yml.includes(command), `CI must run: ${command}`)
    }
  })

  it('scans the production bundle for secrets and server-only keys', () => {
    // The scan itself is tested in tests/bundleSecretScan.test.js.
    assert.match(workflow(), /node scripts\/check-bundle-secrets\.mjs dist/)
  })

  it('uses placeholder Supabase values, never the production project or a real key', () => {
    const yml = workflow()
    assert.ok(!yml.includes(PRODUCTION_PROJECT_REF), 'CI must not reference the production project ref')
    assert.doesNotMatch(yml, /sbp_[a-f0-9]{20,}/i)
    assert.doesNotMatch(yml, /eyJ[A-Za-z0-9_-]{30,}\./, 'no JWT may be written into the workflow')
    assert.match(yml, /VITE_SUPABASE_URL:\s*https:\/\/ci-placeholder\.supabase\.co/)
    assert.doesNotMatch(yml, /secrets\.[A-Z_]*(SERVICE|SUPABASE|BUSYBEE|VAPID)/i, 'CI must not read production secrets')
  })

  it('pins every third-party action to a version', () => {
    const uses = [...workflow().matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1])
    assert.ok(uses.length > 0)
    for (const ref of uses) {
      assert.match(ref, /@(v\d+(\.\d+){0,2}|[0-9a-f]{40})$/, `${ref} must be pinned (version tag or full SHA), never a branch`)
    }
  })

  it('keeps unproven jobs advisory so they cannot block merges until they have run green on a real runner', () => {
    const yml = workflow()
    assert.match(yml, /continue-on-error:\s*true/)
  })
})
