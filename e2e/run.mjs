// npm run e2e:<target> [-- <playwright args>]
//   node e2e/run.mjs mock                       all mocked tests on every device project
//   node e2e/run.mjs mock --docs                same, then regenerate docs/system (ROUTES, pages, COVERAGE)
//   node e2e/run.mjs mock -- --project=desktop-1440 --grep @p:tl     any Playwright filter after --
//   node e2e/run.mjs local | vercel | prod      real backend (see docs/system/TESTING.md first)
// A hard time limit stops a stuck run (default 45 min; E2E_LIMIT_MIN to change), so nothing hangs forever.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import process from 'node:process'
import { portListening, reuseRefusal, stopTreeCommand } from './lib/runnerSafety.js'

const [target = 'mock', ...rest] = process.argv.slice(2)
if (!['mock', 'local', 'vercel', 'prod'].includes(target)) {
  console.error(`Unknown target "${target}". Use mock, local, vercel or prod.`)
  process.exit(2)
}
const docs = rest.includes('--docs')
const CATALOG = './e2e/reporters/catalog-reporter.js'
// A --reporter flag replaces the config's reporters; always keep the catalog one so the gallery and docs update.
const passthrough = rest
  .filter((a) => a !== '--docs' && a !== '--')
  .map((a) => (a.startsWith('--reporter=') && !a.includes('catalog-reporter') ? `${a},${CATALOG}` : a))
const env = { ...process.env, E2E_TARGET: target, ...(docs ? { E2E_DOCS: '1' } : {}) }

if (target === 'vercel' && !env.E2E_BASE_URL) { console.error('Set E2E_BASE_URL to the *.vercel.app link first.'); process.exit(2) }
if (target === 'vercel' && !env.HAKUM_QA_KEY) { console.error('Set HAKUM_QA_KEY (the QA sign-in key) first. It is never written to a file.'); process.exit(2) }

// Local live runs use a production build (much faster than the dev server). A built server only accepts the
// QA sign-in with a key, so this run makes a throwaway one: the server gets only its SHA-256, the tests get the
// key, and both disappear when the run ends. Nothing is written to a file. E2E_SERVER=dev uses the dev server.
if (target === 'local' && env.E2E_SERVER !== 'dev' && !env.HAKUM_QA_KEY) {
  const key = randomBytes(24).toString('hex')
  env.HAKUM_QA_KEY = key
  env.DEMO_LOGIN_KEY_SHA256 = createHash('sha256').update(key).digest('hex')
}

// A server already on the port makes Playwright skip the build and test an old one (31 Dec): refuse instead.
const port = Number(env.E2E_PORT || (target === 'mock' ? 4174 : 4175))
const refusal = reuseRefusal({ target, port, listening: await portListening(port), reuse: env.E2E_REUSE === '1', server: env.E2E_SERVER === 'dev' ? 'dev' : 'build' })
if (refusal) { console.error(refusal); process.exit(2) }

const limitMs = Number(env.E2E_LIMIT_MIN || 45) * 60_000
// Run Playwright's CLI with this Node directly: no shell, so filters like --grep "@p:(tl|boss)" reach it intact.
// Its own process group off Windows, so the time limit can stop the preview server Playwright starts as well.
const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...passthrough], { env, stdio: 'inherit', detached: process.platform !== 'win32' })
const timer = setTimeout(() => {
  console.error(`\n[e2e] TIMEOUT after ${limitMs / 60_000} min — stopping the run (raise E2E_LIMIT_MIN if the run is genuinely longer).`)
  // Stop the whole tree: killing only Playwright left its preview server running, and later runs reused its old build.
  const tree = stopTreeCommand(process.platform, child.pid)
  if (tree) spawn(tree[0], tree[1], { stdio: 'ignore' })
  else { try { process.kill(-child.pid, 'SIGTERM') } catch { child.kill('SIGTERM') } }
}, limitMs)
child.on('exit', (code) => { clearTimeout(timer); process.exit(code ?? 1) })
