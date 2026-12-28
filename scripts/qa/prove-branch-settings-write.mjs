/**
 * D-094 live proof, reversible. Signs in QA accounts (no password, like /api/demo-login) and sends the same
 * update the Owner's "network geofence and shifts" save sends, limited to ONE branch and with the branch's
 * CURRENT radius and shift hours, so only updated_at moves. The Owner's write must change 1 row; then the
 * original updated_at is put back. Every other role must change 0 rows (RLS) or be refused.
 *   node --env-file=.env scripts/qa/prove-branch-settings-write.mjs [branch-slug=hq]
 * Exit 1 on any unexpected result.
 */
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const anon = process.env.VITE_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const slug = process.argv[2] || 'hq'
const COLS = 'slug, geofence_radius_m, shift_start, shift_end, updated_at'

async function sessionFor(email) {
  const { data, error } = await createClient(url, service, opts).auth.admin.generateLink({ type: 'recovery', email })
  if (error) throw error
  const c = createClient(url, anon, opts)
  const { error: e2 } = await c.auth.verifyOtp({ type: 'recovery', token_hash: data.properties.hashed_token })
  if (e2) throw e2
  return c
}

const admin = createClient(url, service, opts)
const read = async () => {
  const { data, error } = await admin.from('branches').select(COLS).eq('slug', slug).single()
  if (error) throw error
  return data
}

const before = await read()
const sameValues = (row) => ({ geofence_radius_m: row.geofence_radius_m, shift_start: row.shift_start, shift_end: row.shift_end })
let failed = 0
const check = (ok, line) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`) }

// Must be refused: the update changes 0 rows (or Postgres refuses outright).
for (const [label, email] of [
  ['Team Lead', 'teamlead@hakumautocare.com'],
  ['Crew', 'staff1@hakumautocare.com'],
  ['Investor', 'investor@hakumautocare.com'],
  ['Customer', 'demo.customer@hakumautocare.com'],
]) {
  const c = await sessionFor(email)
  const { data, error } = await c.from('branches')
    .update({ ...sameValues(before), updated_at: new Date().toISOString() }).eq('slug', slug).select('slug')
  check(error ? true : (data || []).length === 0, `${label}: ${error ? `refused (${error.code || error.message})` : `${(data || []).length} rows changed`}`)
}
check((await read()).updated_at === before.updated_at, 'no refused role moved updated_at')

// Must work: the Owner (Super Admin).
const boss = await sessionFor('bossmich@hakumautocare.com')
const stamp = new Date().toISOString()
const { data: saved, error: saveErr } = await boss.from('branches')
  .update({ ...sameValues(before), updated_at: stamp }).eq('slug', slug).select(COLS)
check(!saveErr && (saved || []).length === 1, `Owner: ${saveErr ? `error ${saveErr.code} ${saveErr.message}` : `${(saved || []).length} row changed`}`)
const mid = await read()
check(new Date(mid.updated_at).getTime() === new Date(stamp).getTime() && mid.geofence_radius_m === before.geofence_radius_m,
  'Owner: the database now holds the new updated_at and the same radius and hours')

// Reverse: put the original updated_at back (the Owner may write that column).
const { error: undoErr } = await boss.from('branches').update({ updated_at: before.updated_at }).eq('slug', slug).select('slug')
const after = await read()
check(!undoErr && JSON.stringify(after) === JSON.stringify(before), `reversed: ${slug} is exactly as before`)

console.log(failed ? `${failed} check(s) failed` : 'all checks passed')
process.exit(failed ? 1 : 0)
