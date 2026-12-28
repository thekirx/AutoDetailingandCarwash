/**
 * Read-only: does the app's list of live tables (src/lib/realtimeTables.js) match the database's
 * `supabase_realtime` publication? (D-111)
 *   node scripts/qa/check-realtime-publication.mjs
 * A table the app listens to but the database does not publish refuses the whole channel, so the screen gets no
 * live updates while it still says SUBSCRIBED. Reads the Supabase token from ~/.hakum-qa/supabase-pat.txt and
 * prints no secrets. Exit 1 when they differ.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { REALTIME_TABLES } from '../../src/lib/realtimeTables.js'

const PROJECT = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1" }),
})
if (!res.ok) {
  console.error(`database query failed: ${res.status}`)
  process.exit(2)
}
const live = new Set((await res.json()).map((r) => r.tablename))
const app = new Set(REALTIME_TABLES)
const missing = [...app].filter((t) => !live.has(t))
const extra = [...live].filter((t) => !app.has(t))
console.log(`published: ${live.size} · in the app's list: ${app.size}`)
if (missing.length) console.log(`the app listens to, but the database does not publish: ${missing.join(', ')}`)
if (extra.length) console.log(`published but not in the app's list (fine; add it there before listening): ${extra.join(', ')}`)
if (!missing.length) console.log('match: every table the app may listen to is published')
process.exitCode = missing.length ? 1 : 0
