import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const base = process.env.QA_API_BASE_URL || 'http://127.0.0.1:5174'
const out = 'e2e-evidence/qa-2026-12-13/api-read-auth.json'
mkdirSync('e2e-evidence/qa-2026-12-13', { recursive: true })
const paths = [
  '/api/customer?operation=customer-portal',
  '/api/customer?operation=customer-history',
  '/api/staff?operation=smart-search&q=QA',
  '/api/finance?operation=owner-ops',
]
const rows = []
for (const path of paths) {
  for (const mode of ['anonymous', 'invalid-token']) {
    const response = await fetch(`${base}${path}`, {
      headers: mode === 'invalid-token' ? { Authorization: 'Bearer qa-invalid-token' } : {},
      signal: AbortSignal.timeout(15000),
    })
    const row = { path, mode, status: response.status, pass: [401, 403].includes(response.status) }
    rows.push(row)
    writeFileSync(out, JSON.stringify(rows, null, 2))
    console.log(`${row.pass ? 'Pass' : 'Fail'}: ${mode} ${path} ${row.status}`)
  }
}
assert.ok(rows.every(row => row.pass), 'Protected GET requests must refuse anonymous and invalid credentials')
const referral = await fetch(`${base}/api/customer?operation=referral`, { signal: AbortSignal.timeout(15000) })
assert.equal(referral.status, 200, 'Referral program settings are intentionally public')
assert.deepEqual(Object.keys(await referral.json()), ['settings'], 'Public response must only contain program settings')
rows.push({ path: '/api/customer?operation=referral', mode: 'public-settings', status: 200, pass: true })
writeFileSync(out, JSON.stringify(rows, null, 2))
console.log('Pass: public referral response contains only program settings')
