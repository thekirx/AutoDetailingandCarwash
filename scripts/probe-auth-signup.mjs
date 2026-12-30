/**
 * Is Supabase Auth open sign-up closed (D-007)? Reads the auth config with the Management token, and only when the
 * config says closed makes ONE anonymous sign-up attempt (which creates nothing when closed). Nothing is written.
 *   node scripts/probe-auth-signup.mjs
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { signupVerdict } from './qa/authSignupProbe.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
for (const line of readFileSync(join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=')
  if (!line || line.startsWith('#') || i < 0) continue
  if (!process.env[line.slice(0, i)]) process.env[line.slice(0, i)] = line.slice(i + 1)
}
const REF = 'lybxhpzzqqyqswvuwpxv'
const pat = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const config = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, { headers: { Authorization: `Bearer ${pat}` } }).then((r) => r.json())
let attempt = null
if (config?.disable_signup === true) {
  const r = await fetch(`https://${REF}.supabase.co/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `signup-probe-${Date.now()}@example.invalid`, password: 'Probe-' + Math.random().toString(36).slice(2, 12) + '!A1' }),
  })
  attempt = { status: r.status, body: await r.json().catch(() => null) }
}
const v = signupVerdict(config, attempt)
console.log(`${v.closed ? 'PASS' : 'FAIL'}  open sign-up is ${v.closed ? 'closed' : 'OPEN'}: ${v.reason}`)
process.exitCode = v.closed ? 0 : 1
