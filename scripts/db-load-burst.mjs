// Read-only burst: N parallel heavy reads per QA account; counts errors and slowest time (K11 / D-048).
import { createClient } from '@supabase/supabase-js'
const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_ANON_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
async function as(email) {
  const { data: link } = await createClient(url, service, opts).auth.admin.generateLink({ type: 'recovery', email })
  const c = createClient(url, anon, opts)
  const { data: session, error } = await c.auth.verifyOtp({ type: 'recovery', token_hash: link?.properties?.hashed_token })
  // A refused sign-in (for example a rate limit after many runs) would make every read run as nobody and look like a database error.
  if (error || !session?.session) throw new Error(`sign-in as ${email} failed: ${error?.message || 'no session'}; wait a few minutes and run again`)
  return c
}
const reads = [
  (c) => c.from('staff_profiles').select('*').limit(60),
  (c) => c.from('crew_kpi_summary').select('*').limit(200),
  (c) => c.from('queue_assignments').select('id, staff_id, status').range(0, 999),
  (c) => c.from('staff_attendance').select('id').range(0, 999),
  (c) => c.from('bookings').select('id, status, branch').range(0, 999),
]
const who = (process.env.WHO || 'teamlead@hakumautocare.com,investor@hakumautocare.com,tl.batangas@hakumautocare.com').split(',')
const clients = await Promise.all(who.map(as))
const N = Number(process.env.N || 6)
const jobs = []
for (const c of clients) for (let i = 0; i < N; i++) for (const r of reads) jobs.push((async () => { const t = Date.now(); const res = await r(c); return { ms: Date.now() - t, status: res.status, err: res.error?.message } })())
const out = await Promise.all(jobs)
const bad = out.filter((o) => o.err || o.status >= 400)
console.log('requests', out.length, 'errors', bad.length, 'slowest ms', Math.max(...out.map((o) => o.ms)), 'median ms', out.map((o) => o.ms).sort((a, b) => a - b)[out.length >> 1])
if (bad.length) console.log(bad.slice(0, 5))
