/**
 * Read-only. For every QA account, records which rows it can see in the tables a policy change touches:
 * row count + an md5 of the sorted ids. Run before and after a policy migration and compare: any
 * difference means the change altered WHO sees WHAT. Sessions are minted like /api/demo-login (no password).
 *   node --env-file=.env scripts/rls-visibility-snapshot.mjs > before.json
 *   node --env-file=.env scripts/rls-visibility-snapshot.mjs --compare before.json
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT } from '../src/lib/demoAccounts.js'

const url = process.env.VITE_SUPABASE_URL
const anon = process.env.VITE_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
export const TABLES = { bookings: 'id', queue_assignments: 'id', staff_attendance: 'id', vehicles: 'id', crew_kpi_summary: 'staff_id' }

async function sessionFor(email) {
  const { data, error } = await createClient(url, service, opts).auth.admin.generateLink({ type: 'recovery', email })
  if (error) throw error
  const c = createClient(url, anon, opts)
  const { error: e2 } = await c.auth.verifyOtp({ type: 'recovery', token_hash: data.properties.hashed_token })
  if (e2) throw e2
  return c
}

async function visible(c, table, key) {
  const ids = []
  for (let from = 0; ; from += 1000) {
    const t = performance.now()
    const { data, error } = await c.from(table).select(key).order(key).range(from, from + 999)
    if (error) return { error: `${error.code} ${error.message}`.slice(0, 80) }
    ids.push(...data.map((r) => String(r[key])))
    if (data.length < 1000) return { rows: ids.length, md5: createHash('md5').update(ids.sort().join(',')).digest('hex'), ms: Math.round(performance.now() - t) }
  }
}

const accounts = [...OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT]
const out = {}
for (const a of accounts) {
  const c = await sessionFor(a.email)
  out[a.id] = {}
  for (const [table, key] of Object.entries(TABLES)) out[a.id][table] = await visible(c, table, key)
}

const cmp = process.argv.indexOf('--compare')
if (cmp > 0) {
  const before = JSON.parse(readFileSync(process.argv[cmp + 1], 'utf8'))
  let diffs = 0
  for (const [id, tables] of Object.entries(out)) for (const [t, now] of Object.entries(tables)) {
    const was = before[id]?.[t]
    const same = was && was.md5 === now.md5 && was.rows === now.rows
    if (!same) { diffs++; console.log(`DIFF ${id} ${t}: before ${JSON.stringify(was)} after ${JSON.stringify(now)}`) }
  }
  console.log(diffs ? `${diffs} difference(s)` : `identical: ${Object.keys(out).length} accounts x ${Object.keys(TABLES).length} tables`)
  process.exit(diffs ? 1 : 0)
} else console.log(JSON.stringify(out, null, 1))
