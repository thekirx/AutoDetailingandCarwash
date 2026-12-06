import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const ROOT = process.cwd()
const ARCH_DIR = path.join(ROOT, 'docs', 'architecture')
const ARCHIFY_BIN = path.join(homedir(), '.agents', 'skills', 'archify', 'bin', 'archify.mjs')
const TYPES = new Set([
  'architecture',
  'workflow',
  'sequence',
  'dataflow',
  'lifecycle',
  'erd',
  'class',
  'tree',
  'timeline',
  'waterfall',
  'explainer',
])

function runArchify(args, { capture = false } = {}) {
  const res = spawnSync(process.execPath, [ARCHIFY_BIN, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
    shell: false,
  })
  if (res.status !== 0) {
    if (capture && res.stderr) process.stderr.write(res.stderr)
    if (capture && res.stdout) process.stdout.write(res.stdout)
    process.exit(res.status ?? 1)
  }
  return res.stdout || ''
}

function diagramTypeFromFilename(name) {
  const match = name.match(/\.([a-z]+)\.json$/i)
  if (!match) return null
  const candidate = match[1].toLowerCase()
  return TYPES.has(candidate) ? candidate : null
}

function main() {
  if (!fs.existsSync(ARCHIFY_BIN)) {
    console.error(`Missing Archify CLI at ${ARCHIFY_BIN}. Install tt-a1i/archify first.`)
    process.exit(1)
  }

  const fullAudit = process.argv.includes('--full')

  console.log('[check-archify] 1. archify doctor')
  runArchify(['doctor'])

  console.log('[check-archify] 2. validating docs/architecture/*.json diagrams')
  const files = fs.readdirSync(ARCH_DIR).filter((f) => f.endsWith('.json')).sort()
  let validatedCount = 0

  for (const file of files) {
    if (file.startsWith('archify-') || file.endsWith('.visual-check.json') || file.endsWith('.delivery.json')) continue
    const type = diagramTypeFromFilename(file)
    if (!type) continue
    const fullPath = path.join(ARCH_DIR, file)
    const spec = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
    const quality = spec?.meta?.quality_profile === 'standard' ? 'standard' : 'showcase'
    const args = ['validate', type, fullPath, '--quality', quality, '--json']
    if (spec?.meta?.repository) args.push('--repo-root', '.')
    const out = JSON.parse(runArchify(args, { capture: true }))
    if (!out?.ok) {
      console.error(`[check-archify] FAIL validate ${file}`)
      process.exit(1)
    }
    validatedCount += 1
    console.log(`  ok  ${file} (${type}, ${quality})`)
  }

  console.log(`[check-archify] 3. checking rendered platform architecture HTML (${validatedCount} specs valid)`)
  const masterHtml = path.join(ARCH_DIR, 'hakum-platform.architecture.html')
  const checkOut = JSON.parse(runArchify(['check', masterHtml, '--require-provenance', '--json'], { capture: true }))
  if (!checkOut?.ok) {
    console.error('[check-archify] FAIL provenance check on hakum-platform.architecture.html')
    process.exit(1)
  }
  console.log('  ok  hakum-platform.architecture.html (provenance verified)')

  if (fullAudit) {
    console.log('[check-archify] 4. running code-analysis boundary & new-finding gate')
    const out = JSON.parse(
      runArchify(
        [
          'code-analysis',
          'check',
          '.',
          '--config',
          'archify.config.json',
          '--ir',
          'docs/architecture/hakum-platform.architecture.json',
          '--map',
          'docs/architecture/archify-map.json',
          '--baseline',
          'docs/architecture/archify-baseline.json',
          '--new-only',
          '--fail-on',
          'warning',
          '--json',
        ],
        { capture: true },
      ),
    )
    console.log(
      `  ok  code-analysis verdict=${out.verdict} total=${out.counts?.total} unmapped=${out.coverage?.unmappedModules?.length ?? 0} ambiguous=${out.coverage?.ambiguousModules?.length ?? 0}`,
    )
  }
}

main()
