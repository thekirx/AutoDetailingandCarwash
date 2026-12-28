// Pure helpers for `npm run probe:envs` (scripts/probe-environments.mjs). No network here, so they are unit-tested.
import { createHash, randomBytes } from 'node:crypto'

const TOKEN = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g

/** Is the QA key (the 43-character token whose SHA-256 is `gateHash`) readable in this JavaScript? */
export function findGateKey(text, gateHash) {
  const want = String(gateHash || '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(want)) return { found: false }
  for (const token of new Set(String(text || '').match(TOKEN) || [])) {
    if (createHash('sha256').update(token).digest('hex') === want) return { found: true, fingerprint: want.slice(0, 8), token }
  }
  return { found: false }
}

/** Distinct addresses on the shop's own domain that a site publishes in its JavaScript. */
export function staffEmailsIn(text, domain) {
  const safe = String(domain).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const found = String(text || '').match(new RegExp(`[A-Za-z0-9._-]+@${safe}`, 'g')) || []
  return [...new Set(found.map((e) => e.toLowerCase()))].sort()
}

/** Shop addresses that are public on purpose (site footer, contact page, a form placeholder). They are not a leak. */
const PUBLIC_CONTACT_EMAILS = new Set(['admin@hakumautocare.com', 'sales@hakumautocare.com', 'you@hakumautocare.com'])

/** The staff sign-in addresses among those a site publishes (D-082): everything except the public contact addresses. */
export function leakedStaffEmails(emails) {
  return emails.filter((e) => !PUBLIC_CONTACT_EMAILS.has(e))
}

/** `assets/<file>.js` names mentioned in index.html or inside a bundle (preloads, dynamic imports, Vite's dependency map). */
export function assetRefs(text) {
  const out = new Set()
  for (const m of String(text || '').matchAll(/assets\/([A-Za-z0-9._-]+\.js)/g)) out.add(`assets/${m[1]}`)
  for (const m of String(text || '').matchAll(/import\(["']\.\/([A-Za-z0-9._-]+\.js)["']\)/g)) out.add(`assets/${m[1]}`)
  return [...out].sort()
}

/**
 * What each address is allowed to do.
 *   main   (hakumautocare.com): demo sign-in must be closed, with or without the key.
 *   vercel (*.vercel.app):       demo sign-in may be open, but only to someone who was given the key:
 *                                a key anyone can read in the public JavaScript is not a key.
 */
export function verdictFor({ kind, demoLoginStatus, keyPublished, keyAccepted, oldKeyAccepted = false, staffEmailsLeaked = 0 }) {
  if (staffEmailsLeaked > 0) {
    return { pass: false, reason: `${staffEmailsLeaked} staff email address(es) are published in the site JavaScript (D-082): serve the demo account list from the server for a key holder only` }
  }
  if (kind === 'main') {
    return demoLoginStatus === 404 && !keyAccepted
      ? { pass: true, reason: 'demo sign-in is closed on the main domain' }
      : { pass: false, reason: 'demo sign-in answers on the main domain' }
  }
  if (oldKeyAccepted) {
    return { pass: false, reason: 'a retired QA key is still accepted: set a new DEMO_LOGIN_KEY_SHA256 on Vercel (npm run qa:newkey) and redeploy' }
  }
  if (keyPublished && keyAccepted) {
    return { pass: false, reason: 'the QA key is public (readable in the site JavaScript) and the server accepts it: anyone can sign in as any demo account, Super Admin included' }
  }
  return { pass: true, reason: keyAccepted ? 'demo sign-in is open to the key holder; the key is not published' : 'demo sign-in is closed to anyone without the key' }
}

/** A new private QA key (32 random bytes, 43 characters) and the SHA-256 that goes into DEMO_LOGIN_KEY_SHA256 on Vercel. */
export function makeQaKey() {
  const key = randomBytes(32).toString('base64url')
  return { key, hash: createHash('sha256').update(key).digest('hex') }
}
