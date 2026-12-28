#!/usr/bin/env node
/**
 * One command to check "is it still good?" without repeating work or hanging.
 *
 *   npm run verify            -> fast tier: lint changed files + only the unit tests that touch them
 *   npm run verify -- unit    -> + the whole unit suite
 *   npm run verify -- flow    -> + the shop-day screens: TL ticket to payment, POS sale, crew clock-in, customer tracker, Daily Sheet totals and approval (scripted backend)
 *   npm run verify -- ui      -> + responsive and account-menu browser contracts (scripted backend)
 *   npm run verify -- all     -> fast + unit + flow + ui
 *   npm run verify -- --force -> ignore the "already green" cache
 *
 * Rules that keep it fast and un-stuck:
 *   - A step is skipped when the files it depends on are byte-identical to its last green run.
 *   - Every step has a hard time limit; on timeout the step's own process tree is killed by PID and
 *     the step is reported TIMEOUT (a result, not a hang). Output goes to a log file, never the screen.
 *   - Nothing here talks to the real Supabase project: the ui tier uses the scripted backend.
 *   - Source files with NO test mentioning them are listed, so gaps are visible instead of silent.
 *
 * Exit code: 0 all run steps green, 1 any FAIL/TIMEOUT.
 */
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, openSync, closeSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.cwd()
const args = process.argv.slice(2)
const force = args.includes('--force')
const tier = args.find((a) => !a.startsWith('--')) || 'fast'
const WANT = { fast: ['fast'], unit: ['fast', 'unit'], flow: ['fast', 'flow'], ui: ['fast', 'ui'], all: ['fast', 'unit', 'flow', 'ui'] }[tier]
if (!WANT) {
  console.error(`Unknown tier "${tier}". Use: fast | unit | flow | ui | all`)
  process.exit(2)
}

const outDir = join(root, 'node_modules', '.cache', 'verify')
mkdirSync(outDir, { recursive: true })
const cachePath = join(outDir, 'green.json')
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'graphify-out', 'e2e-evidence', 'docs', '.vercel', '.output', '.auth'])
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
function scopeHash(paths) {
  const h = createHash('sha1')
  for (const p of paths) {
    const full = join(root, p)
    if (!existsSync(full)) continue
    const files = statSync(full).isDirectory() ? walk(full) : [full]
    for (const f of files.sort()) {
      h.update(relative(root, f))
      h.update(readFileSync(f))
    }
  }
  return h.digest('hex').slice(0, 16)
}

function changedFiles() {
  const run = (a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  const tracked = run(['diff', '--name-only', 'HEAD'])
  const untracked = run(['ls-files', '-o', '--exclude-standard'])
  return [...new Set([...tracked, ...untracked])].filter((f) => existsSync(join(root, f)))
}

/** Tests that mention a changed source file (by path, or by file name without extension). */
function mapTests(changed) {
  const testFiles = readdirSync(join(root, 'tests')).filter((f) => /\.test\.(js|mjs)$/.test(f) && !/\.browser\./.test(f))
  const bodies = new Map(testFiles.map((f) => [f, readFileSync(join(root, 'tests', f), 'utf8')]))
  const picked = new Set()
  const uncovered = []
  for (const f of changed) {
    if (/^tests\/.+\.test\.(js|mjs)$/.test(f) && !/\.browser\./.test(f)) {
      picked.add(f.slice('tests/'.length))
      continue
    }
    if (!/^(src|api)\/.+\.(js|jsx)$/.test(f)) continue
    const base = f.replace(/\.(js|jsx)$/, '')
    const name = base.split('/').pop()
    const hits = testFiles.filter((t) => {
      const body = bodies.get(t)
      return body.includes(base) || body.includes(`/${name}.js`) || body.includes(`/${name}.jsx`) || body.includes(`/${name}'`) || body.includes(`/${name}"`)
    })
    hits.forEach((t) => picked.add(t))
    if (!hits.length) uncovered.push(f)
  }
  return { tests: [...picked].sort(), uncovered }
}

function killTree(pid) {
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {
    try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
  }
}

function runStep(name, cmd, cmdArgs, { limitMs }) {
  return new Promise((resolve) => {
    const log = join(outDir, `${name}.log`)
    const fd = openSync(log, 'w')
    const t0 = Date.now()
    const child = spawn(cmd, cmdArgs, { cwd: root, stdio: ['ignore', fd, fd], shell: process.platform === 'win32' })
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child.pid)
    }, limitMs)
    child.on('close', (code) => {
      clearTimeout(timer)
      closeSync(fd)
      const secs = Math.round((Date.now() - t0) / 1000)
      resolve({ name, code: timedOut ? 'TIMEOUT' : code, secs, log })
    })
  })
}

const results = []
const changed = changedFiles()
const { tests, uncovered } = mapTests(changed)
const uiTouched = changed.some((f) => /^(src\/(layouts|components|styles|pages)\/|src\/index\.css|src\/App\.jsx|src\/auth\/)/.test(f) || /^e2e\//.test(f))

const relevant = changed.filter((f) => /^(src|api|tests|e2e|supabase\/migrations)\//.test(f))
console.log(`verify (${tier}) — ${relevant.length} changed code/test file(s), ${tests.length} mapped unit test file(s)`)

async function step(id, label, scope, runner) {
  const key = scopeHash(scope)
  if (!force && cache[id] === key) {
    results.push({ id, label, status: 'SKIP (unchanged since last green)' })
    return
  }
  const r = await runner()
  const ok = r.code === 0
  results.push({ id, label, status: ok ? `PASS ${r.secs}s` : `${r.code === 'TIMEOUT' ? 'TIMEOUT' : 'FAIL'} ${r.secs}s  -> ${relative(root, r.log)}` })
  if (ok) cache[id] = key
  else delete cache[id]
}

if (WANT.includes('fast')) {
  const lintable = changed.filter((f) => /\.(js|jsx|mjs)$/.test(f) && !/^(graphify-out|docs|e2e-evidence)\//.test(f))
  if (lintable.length) {
    await step('lint-changed', `lint ${lintable.length} changed file(s)`, lintable, () =>
      runStep('lint-changed', 'npx', ['eslint', ...lintable.map((f) => `"${f}"`)], { limitMs: 120_000 }))
  }
  if (tests.length) {
    await step('unit-mapped', `${tests.length} unit file(s) touching your changes`, [...tests.map((t) => `tests/${t}`), ...changed.filter((f) => /^(src|api)\//.test(f))], () =>
      runStep('unit-mapped', 'node', ['--test', ...tests.map((t) => `tests/${t}`)], { limitMs: 180_000 }))
  }
}
if (WANT.includes('unit')) {
  await step('unit-all', 'whole unit suite', ['src', 'api', 'tests', 'scripts/run-unit-tests.mjs', 'package.json'], () =>
    runStep('unit-all', 'npm', ['test'], { limitMs: 420_000 }))
}
if (WANT.includes('flow')) {
  await step('flow-screens', 'shop-day journeys (e2e/mock, desktop + iPhone, scripted backend)', ['src', 'e2e', 'playwright.config.js', 'package.json'], () =>
    runStep('flow-screens', 'node', ['e2e/run.mjs', 'mock', '--', 'e2e/mock', '--project=desktop-1440', '--project=iphone-390'], { limitMs: 900_000 }))
}
if (WANT.includes('ui')) {
  if (!uiTouched && !force && cache['ui-contracts']) {
    results.push({ id: 'ui', label: 'ui contracts', status: 'SKIP (no UI files changed)' })
  } else {
    await step('ui-contracts', 'page matrix: every role x page x device, route access, TV (scripted backend)', ['src', 'e2e', 'playwright.config.js', 'package.json'], () =>
      runStep('ui-contracts', 'node', ['e2e/run.mjs', 'mock', '--', 'e2e/matrix', 'e2e/mock/admin-responsive', 'e2e/mock/account-menu'], { limitMs: 5_400_000 }))
  }
}

writeFileSync(cachePath, JSON.stringify(cache, null, 2))
console.log('')
for (const r of results) console.log(`  ${r.status.padEnd(34)} ${r.label}`)
if (uncovered.length) {
  console.log(`\n  No unit test mentions these changed files (gap, not a failure):`)
  for (const f of uncovered) console.log(`    - ${f}`)
}
const bad = results.some((r) => /^(FAIL|TIMEOUT)/.test(r.status))
console.log(bad ? '\nRESULT: NOT GREEN' : '\nRESULT: GREEN')
process.exit(bad ? 1 : 0)
