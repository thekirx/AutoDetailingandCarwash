/**
 * Fail if the built bundle contains anything privileged.
 *   node scripts/check-bundle-secrets.mjs [dist]
 *
 * Allowed: the public Supabase anon key (a JWT whose role is "anon").
 * Refused:  service_role JWTs, any JWT we cannot decode, Supabase access tokens (sbp_...),
 *           and the service-role environment variable name.
 * The secret itself is never printed; only the file, the kind and a short fingerprint.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import process from 'node:process'
import { createHash } from 'node:crypto'

const root = resolve(process.argv[2] || 'dist')
const TEXT = /\.(js|mjs|html|json|css|map|txt|webmanifest)$/i
const JWT = /eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/g
const SBP = /sbp_[A-Za-z0-9]{20,}/g
const SERVICE_ENV = /SUPABASE_SERVICE_ROLE/g

const finding = []
const fingerprint = (s) => createHash('sha256').update(s).digest('hex').slice(0, 8)

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full)
    else if (TEXT.test(name)) scan(full)
  }
}

function scan(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(root, file)
  for (const token of text.match(JWT) || []) {
    let role = null
    try { role = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).role } catch { /* unreadable */ }
    if (role === 'anon') continue
    finding.push(`${rel}: JWT with role "${role ?? 'unreadable'}"${role === 'service_role' ? ' (service_role key)' : ''} [sha256:${fingerprint(token)}]`)
  }
  for (const token of text.match(SBP) || []) finding.push(`${rel}: Supabase access token (sbp_...) [sha256:${fingerprint(token)}]`)
  if (SERVICE_ENV.test(text)) finding.push(`${rel}: references SUPABASE_SERVICE_ROLE`)
  SERVICE_ENV.lastIndex = 0
}

walk(root)
if (finding.length) {
  for (const f of finding) console.error(`::error::${f}`)
  console.error(`Bundle secret scan FAILED: ${finding.length} finding(s).`)
  process.exit(1)
}
console.log('Bundle secret scan clean: no service_role key, unreadable JWT, sbp_ token or service-role env name.')
