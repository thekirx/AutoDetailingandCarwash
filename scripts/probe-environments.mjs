/**
 * Read-only check of the two live addresses: the main domain and the Vercel test link.
 *   npm run probe:envs
 *   PROBE_MAIN=https://www.hakumautocare.com PROBE_VERCEL=https://hakumauto.vercel.app npm run probe:envs
 * What it does: loads each site like a visitor, reads the public JavaScript, and asks /api/demo-login (check-only: it
 * never signs anyone in) whether a key found in that JavaScript opens the door. It never prints the key.
 * Exit code 1 if either address fails its rule (see verdictFor in scripts/qa/envProbe.mjs). Rules: docs/system/ENVIRONMENTS.md.
 */
import process from 'node:process'
import { assetRefs, findGateKey, leakedStaffEmails, staffEmailsIn, verdictFor } from './qa/envProbe.mjs'

const TARGETS = [
  { kind: 'main', base: (process.env.PROBE_MAIN || 'https://www.hakumautocare.com').replace(/\/$/, '') },
  { kind: 'vercel', base: (process.env.PROBE_VERCEL || 'https://hakumauto.vercel.app').replace(/\/$/, '') },
]
// Hashes of keys to look for in a site's public JavaScript: the one that was published until 25 Dec (D-081) and the
// current one, if DEMO_LOGIN_KEY_SHA256 is in this shell. PROBE_OLD_KEY (optional, never printed) is tried against the
// server to prove a retired key no longer works.
const RETIRED_HASH = '24e914e1f6c13f47568d7676f8be96c5ede6f5acb64d788a58c5732f68feaae7'
const HASHES = [...new Set([RETIRED_HASH, process.env.DEMO_LOGIN_KEY_SHA256].filter(Boolean))]
const OLD_KEY = process.env.PROBE_OLD_KEY || ''
const get = (url) => fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30_000) })

async function crawl(base) {
  const home = await get(`${base}/home`)
  const html = await home.text()
  const seen = new Map()
  let queue = assetRefs(html)
  while (queue.length && seen.size < 500) {
    const batch = queue.splice(0, 8).filter((f) => !seen.has(f))
    const texts = await Promise.all(batch.map(async (f) => { const r = await get(`${base}/${f}`).catch(() => null); return [f, r?.ok ? await r.text() : ''] }))
    for (const [f, t] of texts) { seen.set(f, t); for (const n of assetRefs(t)) if (!seen.has(n) && !queue.includes(n)) queue.push(n) }
  }
  return { status: home.status, html, files: seen }
}

const post = (base, body) => fetch(`${base}/api/demo-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) })

let failed = false
const builds = []
for (const t of TARGETS) {
  const site = await crawl(t.base)
  const js = [...site.files.values()].join('\n')
  const entry = [...site.files.keys()].find((f) => /\/index-[^/]+\.js$/.test(f)) || '?'
  builds.push(entry)
  const key = HASHES.map((h) => findGateKey(js, h)).find((k) => k.found) || { found: false }
  const empty = await post(t.base, {})
  const checked = key.found ? await post(t.base, { key: key.token, check: true }) : null
  const old = OLD_KEY ? await post(t.base, { key: OLD_KEY, check: true }) : null
  const emails = staffEmailsIn(js, 'hakumautocare.com')
  const leaked = leakedStaffEmails(emails)
  const demoFiles = [...site.files.keys()].filter((f) => /demoAccounts|DemoAccountChips|VercelQuickRoleSwitcher/.test(f)).map((f) => f.replace(/^assets\//, ''))
  const v = verdictFor({ kind: t.kind, demoLoginStatus: empty.status, keyPublished: key.found, keyAccepted: checked?.status === 200, oldKeyAccepted: old?.status === 200, staffEmailsLeaked: leaked.length })
  if (!v.pass) failed = true
  console.log(`\n${v.pass ? 'PASS' : 'FAIL'}  ${t.kind.padEnd(6)} ${t.base}`)
  console.log(`      page /home: ${site.status} · ${site.files.size} script files read · entry ${entry}`)
  console.log(`      /api/demo-login with no key: ${empty.status}`)
  console.log(`      QA key readable in the public JavaScript: ${key.found ? `YES (fingerprint ${key.fingerprint})` : 'no'}${checked ? ` · server accepts it (check-only): ${checked.status === 200 ? 'YES' : `no (${checked.status})`}` : ''}`)
  if (old) console.log(`      retired key tried (PROBE_OLD_KEY): ${old.status === 200 ? 'STILL ACCEPTED' : `refused (${old.status})`}`)
  console.log(`      shop addresses in the JavaScript: ${emails.length} (${leaked.length} staff sign-in address(es)${leaked.length ? `: ${leaked.slice(0, 3).join(', ')}${leaked.length > 3 ? ', …' : ''}` : ''}; the rest are public contact addresses)`)
  console.log(`      demo-sign-in files served: ${demoFiles.length ? demoFiles.join(', ') : 'none'}`)
  console.log(`      verdict: ${v.reason}`)
}
console.log(`\nSame build on both addresses: ${builds[0] === builds[1] ? 'yes' : `NO (${builds.join(' vs ')})`}`)
process.exit(failed ? 1 : 0)
