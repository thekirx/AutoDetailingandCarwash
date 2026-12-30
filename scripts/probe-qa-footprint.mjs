/**
 * READ-ONLY (F06): do the QA staff accounts appear in payroll, payslips, Daily Sheet pay lines, pay packages or crew KPI?
 *   node scripts/probe-qa-footprint.mjs      (token from ~/.hakum-qa/supabase-pat.txt; prints counts only)
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { QA_FOOTPRINT_SQL, qaFootprintVerdict } from './qa/qaFootprint.mjs'

const pat = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const res = await fetch('https://api.supabase.com/v1/projects/lybxhpzzqqyqswvuwpxv/database/query', {
  method: 'POST',
  headers: { Authorization: `Bearer ${pat}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: QA_FOOTPRINT_SQL, read_only: true }),
})
const rows = await res.json()
const v = qaFootprintVerdict(Array.isArray(rows) ? rows[0] : null)
console.log(JSON.stringify(rows?.[0] ?? rows))
console.log(`${v.ok ? 'PASS' : 'FAIL'}  QA accounts stay out of money and ranking`)
for (const p of v.problems) console.log('  problem:', p)
for (const n of v.notes) console.log('  note:', n)
process.exitCode = v.ok ? 0 : 1
