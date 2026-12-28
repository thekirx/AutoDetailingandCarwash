// Read-only: match every table the frontend writes to against its row-level security policies on production.
// Finds the classic frontend RLS traps before a user does:
//   1. a write the screen makes that no policy allows          → "new row violates row-level security policy"
//   2. an update/delete/upsert with no SELECT policy            → silently changes 0 rows, no error
//   3. insert/update ... .select() with no SELECT policy       → write succeeds but the read-back is refused
//   4. a table the screen writes to with RLS turned off         → anyone with the anon key can write
// Usage: node scripts/qa/frontend-write-policy-audit.mjs   (PAT from ~/.hakum-qa/supabase-pat.txt, never printed)
// Exit code 1 when any finding is not listed in KNOWN below.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'

const REF = 'lybxhpzzqqyqswvuwpxv'
const root = process.cwd()
const PUBLIC_SKIP = /src[\\/](pages[\\/]PublicLandingPage|components[\\/]public)/

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(jsx?|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(p)
  }
  return out
}

// Collect `.from('table')` chains followed (within the same statement) by a write call.
export function collectWrites(files) {
  const writes = new Map() // table -> { ops:Set, readBack:boolean, sites:[] }
  for (const file of files) {
    if (PUBLIC_SKIP.test(file)) continue
    const src = readFileSync(file, 'utf8')
    const re = /\.from\(\s*['"`]([a-z0-9_]+)['"`]\s*\)([\s\S]{0,400}?)(?:;|\n\s*\n|\)\s*\n\s*(?:if|const|let|return|await)\b)/g
    let m
    while ((m = re.exec(src))) {
      const [, table, tail] = m
      const op = tail.match(/^\s*\.(insert|update|upsert|delete)\s*\(/)
      if (!op) continue
      const entry = writes.get(table) || { ops: new Set(), readBack: false, sites: [] }
      entry.ops.add(op[1])
      if (/\.select\(/.test(tail)) entry.readBack = true
      const line = src.slice(0, m.index).split('\n').length
      entry.sites.push(`${relative(root, file).replace(/\\/g, '/')}:${line}`)
      writes.set(table, entry)
    }
  }
  return writes
}

// Every table/view the screens read (`.from('x')`, not storage buckets) and every database function they call.
export function collectNames(files) {
  const reads = new Map()
  const rpcs = new Map()
  const add = (map, name, site) => { const l = map.get(name) || []; l.push(site); map.set(name, l) }
  for (const file of files) {
    if (PUBLIC_SKIP.test(file)) continue
    const src = readFileSync(file, 'utf8')
    const at = (i) => `${relative(root, file).replace(/\\/g, '/')}:${src.slice(0, i).split('\n').length}`
    for (const m of src.matchAll(/(\.storage\s*)?\.from\(\s*['"`]([a-z0-9_]+)['"`]\s*\)/g)) if (!m[1]) add(reads, m[2], at(m.index))
    // `.rpc('x')` and thin wrappers that pass the name through: `rpc('x', …)` (dailySheetApi, paymentSync).
    for (const m of src.matchAll(/(?:\.|\b)rpc\(\s*['"`]([a-z0-9_]+)['"`]/g)) add(rpcs, m[1], at(m.index))
    // Tables handed to a read helper by name: `page('x', cols)` (Finance P&L) and `table: 'x'` (Inquiries tabs).
    for (const m of src.matchAll(/\b(?:page\(|table:\s*)['"`]([a-z][a-z0-9_]+)['"`]/g)) add(reads, m[1], at(m.index))
  }
  return { reads, rpcs }
}

async function sql(query) {
  const token = readFileSync(homedir() + '/.hakum-qa/supabase-pat.txt', 'utf8').trim()
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, read_only: true }),
  })
  const t = await r.text()
  if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`)
  return JSON.parse(t)
}

// Findings already understood and accepted, with the reason. Anything else fails the audit.
const KNOWN = {
  // Empty: D-094 (branches update) was fixed by 20261227120000_branch_attendance_settings_write.sql on 27 Dec.
}

export function auditTable(table, use, rel, policies) {
  const findings = []
  if (!rel) return [{ table, kind: 'not-a-table', note: 'the screen writes to a name that is not a table or view in public' }]
  // Table rights come before policies: without the grant Postgres refuses with "permission denied for table".
  for (const op of use.ops) {
    const cmds = op === 'upsert' ? ['insert', 'update'] : [op]
    for (const cmd of cmds) if (rel[`can_${cmd}`] === false) findings.push({ table, kind: `no-${cmd}-grant`, note: `signed-in users have no ${cmd.toUpperCase()} right on this table: the screen gets "permission denied"` })
  }
  if ((use.readBack || [...use.ops].some((o) => o !== 'insert')) && rel.can_select === false) findings.push({ table, kind: 'no-select-grant', note: 'signed-in users cannot read this table, so the write cannot find or return rows' })
  if (findings.length) return findings
  if (rel.kind === 'v') {
    if (!rel.updatable) findings.push({ table, kind: 'view-not-writable', note: 'writes go to a view that cannot be written' })
    return findings
  }
  if (!rel.rls) findings.push({ table, kind: 'rls-off', note: 'RLS is off on a table the screen writes to' })
  const forRole = policies.filter((p) => p.roles.some((r) => r === 'authenticated' || r === 'public'))
  const allows = (cmd) => forRole.some((p) => p.cmd === cmd || p.cmd === 'ALL')
  const hasSelect = allows('SELECT')
  for (const op of use.ops) {
    const cmds = op === 'upsert' ? ['INSERT', 'UPDATE'] : [op.toUpperCase()]
    for (const cmd of cmds) if (rel.rls && !allows(cmd)) findings.push({ table, kind: `no-${cmd.toLowerCase()}-policy`, note: `the screen runs ${op} but no ${cmd} policy exists for signed-in users` })
  }
  const needsSelect = [...use.ops].some((o) => o !== 'insert') || use.readBack
  if (rel.rls && needsSelect && !hasSelect) findings.push({ table, kind: 'no-select-policy', note: 'update/delete/upsert or a read-back with no SELECT policy changes or returns 0 rows silently' })
  return findings
}

if (process.argv[1] && process.argv[1].endsWith('frontend-write-policy-audit.mjs')) {
  const writes = collectWrites(walk(join(root, 'src')))
  const names = [...writes.keys()].sort()
  const list = names.map((n) => `'${n}'`).join(',')
  const rels = await sql(`select c.relname as name, c.relkind as kind, c.relrowsecurity as rls,
      (c.relkind = 'v' and pg_relation_is_updatable(c.oid::regclass, false) > 0) as updatable,
      has_any_column_privilege('authenticated', c.oid, 'SELECT') as can_select,
      has_any_column_privilege('authenticated', c.oid, 'INSERT') as can_insert,
      has_any_column_privilege('authenticated', c.oid, 'UPDATE') as can_update,
      has_table_privilege('authenticated', c.oid, 'DELETE') as can_delete
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in (${list})`)
  const pols = await sql(`select tablename as table, cmd, roles::text[] as roles from pg_policies where schemaname = 'public' and tablename in (${list})`)
  let unexpected = 0
  console.log(`tables the staff and customer screens write to: ${names.length}`)
  for (const table of names) {
    const use = writes.get(table)
    const rel = rels.find((r) => r.name === table)
    const findings = auditTable(table, use, rel, pols.filter((p) => p.table === table))
    const ops = [...use.ops].join('/') + (use.readBack ? '+read-back' : '')
    if (!findings.length) { console.log(`  ok    ${table} (${ops})`); continue }
    for (const f of findings) {
      const known = KNOWN[`${table}:${f.kind}`]
      if (!known) unexpected++
      console.log(`  ${known ? 'known' : 'FIND '} ${table} (${ops}) ${f.kind}: ${known || f.note}  [${use.sites.slice(0, 3).join(', ')}]`)
    }
  }

  // Reads and function calls: the name must exist and signed-in users must be allowed to use it.
  const { reads, rpcs } = collectNames(walk(join(root, 'src')))
  const readList = [...reads.keys()].map((n) => `'${n}'`).join(',')
  const readRels = await sql(`select c.relname as name, has_any_column_privilege('authenticated', c.oid, 'SELECT') as can_select
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in (${readList})`)
  let readFinds = 0
  for (const [name, sites] of [...reads].sort()) {
    const rel = readRels.find((r) => r.name === name)
    const kind = !rel ? 'missing-table' : rel.can_select ? '' : 'no-select-grant'
    if (!kind) continue
    const known = KNOWN[`${name}:${kind}`]
    if (!known) { unexpected++; readFinds++ }
    console.log(`  ${known ? 'known' : 'FIND '} read ${name} ${kind}: ${known || 'the screen reads it but signed-in users cannot'}  [${sites.slice(0, 3).join(', ')}]`)
  }
  console.log(`tables and views the screens read: ${reads.size} (${readFinds} unexpected)`)
  const rpcList = [...rpcs.keys()].map((n) => `'${n}'`).join(',')
  const fns = await sql(`select p.proname as name, bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE')) as can_run
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (${rpcList}) group by p.proname`)
  let rpcFinds = 0
  for (const [name, sites] of [...rpcs].sort()) {
    const fn = fns.find((r) => r.name === name)
    const kind = !fn ? 'missing-function' : fn.can_run ? '' : 'no-execute-grant'
    if (!kind) continue
    const known = KNOWN[`${name}:${kind}`]
    if (!known) { unexpected++; rpcFinds++ }
    console.log(`  ${known ? 'known' : 'FIND '} rpc ${name} ${kind}: ${known || (kind === 'missing-function' ? 'the screen calls a function that does not exist' : 'signed-in users may not run it')}  [${sites.slice(0, 3).join(', ')}]`)
  }
  console.log(`database functions the screens call: ${rpcs.size} (${rpcFinds} unexpected)`)
  console.log(unexpected ? `verdict: ${unexpected} unexpected finding(s)` : 'verdict: every frontend write, read and function call is allowed for signed-in users where it needs to be')
  process.exitCode = unexpected ? 1 : 0
}
