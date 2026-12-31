// Writes docs/system/SCRIPTS.md: every script in scripts/ (and scripts/qa/), what its header says it does, and whether
// it is part of the routine (an npm script or the workflow docs name it), a helper (only code imports it) or a one-off.
//   npm run docs:scripts
// Read-only apart from that one file. tests/scriptsIndex.test.js fails when the file is out of date (B-010).
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const SCRIPT_EXT = /\.(mjs|js|cjs|py|sql|sh|ps1)$/
// Where a script counts as "named by the workflow docs". The retirement table names old scripts to retire, not to run.
const NOT_A_ROUTINE_SOURCE = new Set(['SCRIPTS.md', 'NEXT.md', 'E2E-SCRIPT-RETIREMENT.md'])
const DOC_FILES = (root) => [
  ...fs.readdirSync(path.join(root, 'docs/system')).filter((f) => f.endsWith('.md') && !NOT_A_ROUTINE_SOURCE.has(f)).map((f) => `docs/system/${f}`),
  'CLAUDE.md',
]
// Where a script counts as "imported or run by code".
const CODE_DIRS = ['scripts', 'tests', 'e2e', 'src', 'server', 'api']
const SKIP_DIR = /(^|[\\/])(node_modules|\.output|results|dist|rollback)([\\/]|$)/

const GROUPS = [
  ['Gates and readiness', /^(ready|run-unit-tests|next-steps|after-push|buildStamp|check-bundle-secrets|check-archify|archify|archifyBin|scripts-index|verify)\./],
  ['Live checks (read-only probes of production)', /^(probe-|live-vitals|db-rls-error-scan|db-read-timings|db-load-burst|rls-visibility|check-session|check-auth-token|sms-delivery-audit)/],
  ['Proofs on the real database (rolled back)', /^(prove-|revert-prove|qa-.*-rollback|verify-after)/],
  ['Browser journeys and QA runs', /^(e2e-|qa-|_qa-|responsive-|screenshot|staff-regression|customer-regression|marketing-regression|test-ops)/],
  ['Audits and checks', /^(audit-|check-|axe-)/],
  ['Data: seed, import, generate, sync', /^(seed|gen-|import-|sync-|split-|diff-|apply-|clean-test-day|set-sms|new-qa-key|push-audit)/],
  ['Documents and exports', /^(build-|export-|generate-|verify-owner|hakum-map|prerender)/],
  ['QA helpers (scripts/qa)', /^qa\//],
]

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n)
    if (SKIP_DIR.test(p)) continue
    const st = fs.statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (/\.(mjs|js|cjs|jsx|ts|tsx|py|json|md)$/.test(n)) out.push(p)
  }
  return out
}

/** The files the index lists: scripts/* and scripts/qa/*, not the undo scripts, seeds or the archify bundle. */
export function scriptFiles(root) {
  const list = []
  for (const sub of ['', 'qa']) {
    const dir = path.join(root, 'scripts', sub)
    for (const n of fs.readdirSync(dir).sort()) {
      if (!SCRIPT_EXT.test(n) || !fs.statSync(path.join(dir, n)).isFile()) continue
      list.push({ file: ['scripts', sub, n].filter(Boolean).join('/'), name: sub ? `${sub}/${n}` : n })
    }
  }
  return list
}

/** The first line of the script's leading comment, as its own description. */
export function header(text) {
  for (const raw of text.split(/\r?\n/).slice(0, 25)) {
    const line = raw.trim()
    if (!line || line.startsWith('#!') || line === '/**' || line === '/*' || line === '"""') continue
    const m = line.match(/^(?:\/\/+|\/\*+|\*|#|--|""")\s*(.*?)\s*(?:\*\/)?$/)
    if (!m) return ''
    if (m[1]) return m[1].replace(/\|/g, '/')
  }
  return ''
}

export function classify({ npm, docs, code }) {
  if (npm.length || docs) return 'routine'
  return code ? 'helper' : 'one-off'
}

export function buildScriptsIndex(root) {
  const npmScripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts
  const docsText = DOC_FILES(root).filter((f) => fs.existsSync(path.join(root, f))).map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n')
  const codeFiles = CODE_DIRS.flatMap((d) => walk(path.join(root, d))).concat(['vite.config.js', 'vercel.json'].map((f) => path.join(root, f)).filter((f) => fs.existsSync(f)))
  const codeText = new Map(codeFiles.map((f) => [path.relative(root, f).replace(/\\/g, '/'), fs.readFileSync(f, 'utf8')]))

  const rows = scriptFiles(root).map(({ file, name }) => {
    const base = path.basename(name)
    const stem = base.replace(SCRIPT_EXT, '')
    const npm = Object.entries(npmScripts).filter(([, cmd]) => cmd.includes(file) || cmd.includes(`scripts/${name}`)).map(([k]) => k)
    const docs = docsText.includes(name) || docsText.includes(file)
    const rx = new RegExp(`[/'"\`]${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\.(mjs|js|cjs|py))?['"\`\\s]`)
    let code = false
    for (const [f, t] of codeText) if (f !== file && rx.test(t)) { code = true; break }
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    const group = (GROUPS.find(([, g]) => g.test(name)) || ['Other'])[0]
    return { name, file, npm, docs, code, kind: classify({ npm, docs, code }), what: header(text), group }
  })

  const count = (k) => rows.filter((r) => r.kind === k).length
  const out = [
    '# Scripts (generated, do not edit)',
    '',
    'Every script in `scripts/` and `scripts/qa/`, from the code: `npm run docs:scripts` regenerates this page and `tests/scriptsIndex.test.js` fails when it is out of date. Undo scripts for migrations are in `scripts/rollback/` (one per migration, listed by `tests/guardedMigrationContract.test.js`). Which old `scripts/e2e-*` files Playwright has replaced: [E2E-SCRIPT-RETIREMENT.md](E2E-SCRIPT-RETIREMENT.md).',
    '',
    `**${rows.length}** scripts: **${count('routine')}** routine (an npm script or the workflow docs name it) · **${count('helper')}** helpers (only other code uses them) · **${count('one-off')}** one-offs (nothing names them: kept as a record of an investigation; safe to archive, never to run on production without reading first).`,
    '',
    '## npm scripts',
    '',
    '| npm run | Runs |',
    '|---|---|',
    ...Object.entries(npmScripts).map(([k, v]) => `| \`${k}\` | \`${v.replace(/\|/g, '\\|')}\` |`),
    '',
  ]
  for (const [title] of [...GROUPS, ['Other']]) {
    const inGroup = rows.filter((r) => r.group === title)
    if (!inGroup.length) continue
    out.push(`## ${title}`, '', '| Script | Kind | What it does | Named by |', '|---|---|---|---|')
    for (const r of inGroup) {
      const by = [r.npm.length ? r.npm.map((n) => `\`npm run ${n}\``).join(', ') : '', r.docs ? 'docs' : '', r.code ? 'code' : ''].filter(Boolean).join(' · ') || '—'
      out.push(`| \`${r.name}\` | ${r.kind} | ${r.what || '—'} | ${by} |`)
    }
    out.push('')
  }
  return out.join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const md = buildScriptsIndex('.')
  fs.writeFileSync('docs/system/SCRIPTS.md', md)
  console.log(md.split('\n').find((l) => l.startsWith('**')))
}
