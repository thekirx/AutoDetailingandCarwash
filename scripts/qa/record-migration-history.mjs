// D-089: record migrations that are already live in supabase_migrations.schema_migrations, like
// `supabase migration repair --status applied <version>` does, without linking the CLI.
// It only inserts history rows (version, name); it never runs the migration itself and skips versions already there.
//
//   node scripts/qa/record-migration-history.mjs --check                   list repo files missing from the history
//   node scripts/qa/record-migration-history.mjs 20261222120000 ...        record those versions (each must be a repo file)
//
// Check each migration is live first (its functions, triggers or policies). The token is read from
// ~/.hakum-qa/supabase-pat.txt and never printed.
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'

const PROJECT = 'lybxhpzzqqyqswvuwpxv'
const token = fs.readFileSync(path.join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()

async function sql(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${PROJECT}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const body = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(body).slice(0, 300)}`)
  return body
}

const files = fs.readdirSync('supabase/migrations').filter((f) => /^\d{14}_.+\.sql$/.test(f))
const byVersion = new Map(files.map((f) => [f.slice(0, 14), f.slice(15, -4)]))
const live = new Set((await sql('begin read only; select version from supabase_migrations.schema_migrations; commit;')).map((r) => r.version))

const args = process.argv.slice(2)
if (!args.length || args[0] === '--check') {
  const missing = files.filter((f) => !live.has(f.slice(0, 14)))
  console.log(`history ${live.size} · repo files ${files.length} · repo files not in the history ${missing.length}`)
  console.log(missing.slice(-20).join('\n'))
} else {
  const bad = args.filter((v) => !byVersion.has(v))
  if (bad.length) throw new Error(`not a repo migration: ${bad.join(', ')}`)
  const todo = args.filter((v) => !live.has(v))
  if (todo.length) {
    const values = todo.map((v) => `('${v}', '${byVersion.get(v).replace(/'/g, "''")}', '{}'::text[])`).join(', ')
    await sql(`insert into supabase_migrations.schema_migrations (version, name, statements) values ${values} on conflict (version) do nothing;`)
  }
  const now = new Set((await sql('begin read only; select version from supabase_migrations.schema_migrations; commit;')).map((r) => r.version))
  for (const v of args) console.log(v, byVersion.get(v), now.has(v) ? (todo.includes(v) ? 'recorded' : 'already there') : 'NOT RECORDED')
  process.exitCode = args.every((v) => now.has(v)) ? 0 : 1
}
