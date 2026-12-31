/**
 * Many people at the same moment, on the live database. Three proofs; everything it writes is its own and is removed:
 *  1. Queue numbers: 20 callers at once ask for a number on a made-up branch and a far-future date, so no real
 *     branch's counter moves. Each must get its own number, 1 to 20, and the counter must end at 20.
 *  2. Clock in: the QA Crew A Dasmariñas account taps Clock in 8 times at once (committed, as the signed-in role).
 *     The day must hold exactly one attendance row. That row is then deleted, so payroll never sees it.
 *  3. Reads: the existing burst (scripts/db-load-burst.mjs) from several signed-in staff at once; no error, slowest
 *     under the limit.
 *   node scripts/prove-concurrency.mjs [--skip-burst]       (token from ~/.hakum-qa/supabase-pat.txt, keys from .env)
 * Exit 1 on a failed check. A paid sale is not raced here: that is `e2e/live/full-visit.spec.js` and the one-sale lock.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { queueNumberVerdict, clockInRaceVerdict, burstVerdict } from './qa/concurrencyProof.mjs'

const ref = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const skipBurst = process.argv.includes('--skip-burst')
const TEST_BRANCH = 'zz-e2e-concurrency'
const TEST_DATE = '2099-01-01'
let failed = false

async function sql(query, readOnly = false) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, read_only: readOnly }),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok || (body && !Array.isArray(body) && body.message)) throw new Error(body?.message || `HTTP ${r.status}`)
  return body
}

function show(name, v, extra = '') {
  console.log(`${v.ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` · ${extra}` : ''}${v.ok ? '' : ` · failed: ${v.failed.join(', ')}`}`)
  if (!v.ok) failed = true
}

// 1. Queue numbers
{
  const asked = 20
  const errors = []
  const numbers = []
  await sql(`delete from public.queue_number_counters where branch = '${TEST_BRANCH}' and queue_date = '${TEST_DATE}'`)
  await Promise.all(
    Array.from({ length: asked }, async () => {
      try {
        const rows = await sql(`select public.assign_daily_queue_number('${TEST_BRANCH}', '${TEST_DATE}') as n`)
        numbers.push(Number(rows[0].n))
      } catch (e) {
        errors.push(e.message)
      }
    }),
  )
  const [{ last_value: counter } = {}] = await sql(`select last_value from public.queue_number_counters where branch = '${TEST_BRANCH}' and queue_date = '${TEST_DATE}'`, true)
  await sql(`delete from public.queue_number_counters where branch = '${TEST_BRANCH}' and queue_date = '${TEST_DATE}'`)
  show('queue numbers, 20 at once', queueNumberVerdict({ asked, numbers, counter: Number(counter), errors }), `got ${[...numbers].sort((a, b) => a - b).join(',')}`)
}

// 2. Clock in, 8 taps at once
{
  const taps = 8
  const errors = []
  let answered = 0
  const [crew] = await sql(`select id from public.staff_profiles where full_name like 'QA Crew A Dasmari%' and is_active and not coalesce(is_archived,false) limit 1`, true)
  if (!crew) throw new Error('no QA Crew A Dasmarinas account')
  const today = `(now() at time zone 'Asia/Manila')::date`
  const [{ n: before }] = await sql(`select count(*)::int n from public.staff_attendance where staff_id = '${crew.id}' and attendance_date = ${today}`, true)
  if (before !== 0) throw new Error(`the QA account already has ${before} attendance row(s) today; refusing to touch it`)
  try {
    await Promise.all(
      Array.from({ length: taps }, async (_, i) => {
        const lat = (14.3596951 + (i % 4) * 0.0000011).toFixed(7)
        const lng = (120.9814575 + (i % 3) * 0.0000013).toFixed(7)
        try {
          const rows = await sql(`begin;
select set_config('request.jwt.claims', json_build_object('sub','${crew.id}','role','authenticated')::text, true);
select set_config('request.jwt.claim.sub','${crew.id}',true);
set local role authenticated;
select public.geo_clock_in('dasmarinas', ${lat}, ${lng}, 12.0, '{}') as r;
commit;`)
          const r = rows?.[0]?.r
          if (r && r.ok === true) answered += 1
          else errors.push(JSON.stringify(rows).slice(0, 160))
        } catch (e) {
          errors.push(e.message)
        }
      }),
    )
  } finally {
    const [{ n: rows }] = await sql(`select count(*)::int n from public.staff_attendance where staff_id = '${crew.id}' and attendance_date = ${today}`, true)
    // Remove only this QA account's row for today (the account had none before this run).
    await sql(`delete from public.staff_attendance where staff_id = '${crew.id}' and attendance_date = ${today}`)
    const [{ n: left }] = await sql(`select count(*)::int n from public.staff_attendance where staff_id = '${crew.id}' and attendance_date = ${today}`, true)
    show('clock in, 8 taps at once', clockInRaceVerdict({ taps, answered, rows, errors }), `rows saved ${rows}, rows left after cleanup ${left}`)
    if (left !== 0) failed = true
  }
}

// 3. Reads from many signed-in people
if (!skipBurst) {
  const run = spawnSync(process.execPath, ['--env-file=.env', 'scripts/db-load-burst.mjs'], {
    encoding: 'utf8',
    env: { ...process.env, N: process.env.N || '6' },
  })
  const line = (run.stdout || '').match(/requests (\d+) errors (\d+) slowest ms (\d+) median ms (\d+)/)
  if (!line) {
    console.log('FAIL  read burst · no result:', (run.stdout || run.stderr || '').slice(0, 300))
    failed = true
  } else {
    const [, requests, errs, slowest, median] = line.map(Number)
    show('reads, many staff at once', burstVerdict({ requests, errors: errs, slowestMs: slowest }), `${requests} requests, slowest ${slowest} ms, median ${median} ms`)
  }
}

console.log(failed ? 'some check failed' : 'all checks passed; the test rows were removed')
process.exitCode = failed ? 1 : 0
