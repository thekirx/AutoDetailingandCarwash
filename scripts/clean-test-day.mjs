/**
 * After a whole test day (e2e/live/full-day.spec.js): remove the QA crew's pay line and ranking rows it left, so the
 * F06 check (`npm run ready`) stays green. Guarded SQL in scripts/qa/cleanTestDay.mjs; prints the QA footprint after.
 *   node scripts/clean-test-day.mjs
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { CLEAN_TEST_DAY_SQL } from './qa/cleanTestDay.mjs'
import { QA_FOOTPRINT_SQL, qaFootprintVerdict } from './qa/qaFootprint.mjs'

const ref = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
async function sql(query, readOnly = false) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, read_only: readOnly }),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok || (body && !Array.isArray(body) && body.message)) throw new Error(body?.message || `HTTP ${r.status}`)
  return body
}
await sql(CLEAN_TEST_DAY_SQL)
const [row] = await sql(QA_FOOTPRINT_SQL, true)
const v = qaFootprintVerdict(row)
console.log(JSON.stringify(row))
console.log(v.ok ? 'PASS  QA accounts stay out of money and ranking' : `FAIL  ${v.problems.join('; ')}`)
process.exitCode = v.ok ? 0 : 1
