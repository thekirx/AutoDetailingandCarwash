// After a push to main: wait until the main domain and the Vercel link both serve this commit (their /version.json),
// then run the read-only checks against the real sites. Never signs in, never writes.
//   npm run after-push                     wait (up to 10 min), then probe:envs and ready
//   AFTER_PUSH_WAIT_MIN=20 npm run after-push
// Exit 1 if the deploy never appears or a check fails. Record the result in docs/system/ENVIRONMENTS.md (deploy log).
import { execSync, spawnSync } from 'node:child_process'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export const ADDRESSES = [
  { name: 'main', base: process.env.PROBE_MAIN || 'https://www.hakumautocare.com' },
  { name: 'vercel', base: process.env.PROBE_VERCEL || 'https://hakumauto.vercel.app' },
]

export function deployState(stamps, head) {
  const waiting = stamps.filter((s) => s.commit !== head).map((s) => s.name)
  return { live: waiting.length === 0, waiting }
}

async function stamp({ name, base }) {
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    return { name, commit: res.ok ? (await res.json()).commit || null : null }
  } catch {
    return { name, commit: null }
  }
}

async function main() {
  const head = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
  const pushed = execSync('git branch -r --contains HEAD', { encoding: 'utf8' })
  if (!/origin\/main\b/.test(pushed)) console.log('NOTE  HEAD is not on origin/main yet: push first, or this waits for nothing.')
  const deadline = Date.now() + Number(process.env.AFTER_PUSH_WAIT_MIN || 10) * 60_000
  let state
  for (;;) {
    const stamps = await Promise.all(ADDRESSES.map(stamp))
    state = deployState(stamps, head)
    console.log(`${new Date().toLocaleTimeString()}  ${stamps.map((s) => `${s.name} ${s.commit ? s.commit.slice(0, 7) : '—'}`).join(' · ')}  (HEAD ${head.slice(0, 7)})`)
    if (state.live || Date.now() > deadline) break
    await new Promise((r) => setTimeout(r, 20_000))
  }
  if (!state.live) {
    console.log(`\nNOT LIVE  ${state.waiting.join(', ')} still serve an older build. Check \`npx vercel ls\` and the build log; do not test the old build as proof.`)
    process.exitCode = 1
    return
  }
  console.log(`\nLIVE  both addresses serve ${head.slice(0, 7)}. Read-only checks:`)
  const results = ['probe:envs', 'ready'].map((script) => {
    console.log(`\n=== npm run ${script}`)
    return { script, ok: spawnSync('npm', ['run', script], { stdio: ['ignore', 'inherit', 'inherit'], shell: true }).status === 0 }
  })
  console.log(`\nAfter-push: ${results.map((r) => `${r.script} ${r.ok ? 'PASS' : 'FAIL'}`).join(' · ')}`)
  console.log('Add a row to the deploy log in docs/system/ENVIRONMENTS.md.')
  if (results.some((r) => !r.ok)) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
