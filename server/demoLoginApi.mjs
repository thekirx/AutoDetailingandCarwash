/**
 * One-click demo sign-in for QA on the deployed site, locked behind a QA key.
 *
 * The browser sends an account id plus the QA key. Without the right key this
 * route is a 404, so the public site has no "become Super Admin" door. With it,
 * the server mints a one-time sign-in link for that fixed demo account (service
 * role, no email sent), redeems it, and returns only the session. No password is
 * read or sent, so rotating the demo passwords never breaks the chips.
 *
 * The key is 32 random bytes. Neither it nor its hash is in the code: the hash comes only from the
 * DEMO_LOGIN_KEY_SHA256 setting on Vercel, and with no (or a malformed) setting the route is a 404 for
 * everyone (D-081: a key written in the public JavaScript made the gate a formality). Make a key with
 * `npm run qa:newkey`. DEMO_LOGIN_ENABLED=false turns the route off entirely.
 *
 * It also answers only on the Vercel test link (*.vercel.app): on hakumautocare.com
 * the route is a 404 even with the key, because both addresses share one project
 * and one set of settings. The address can only refuse, never stand in for the key.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { createClient as supabaseClient } from '@supabase/supabase-js'
import { json, readJsonBody, setCors } from './httpUtil.mjs'
import { OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT, QA_ACCOUNTS } from '../src/lib/demoAccounts.js'
import { isDemoSite } from '../src/lib/demoLogin.js'

function demoLoginEnabled() {
  return process.env.DEMO_LOGIN_ENABLED !== 'false'
}

function qaKeyMatches(key) {
  if (typeof key !== 'string' || !key) return false
  const configured = process.env.DEMO_LOGIN_KEY_SHA256 || ''
  if (!/^[0-9a-fA-F]{64}$/.test(configured)) return false // fail closed: no key hash, no door
  const expected = Buffer.from(configured, 'hex')
  const actual = createHash('sha256').update(key).digest()
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function emailsById() {
  const map = new Map()
  for (const a of [...OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT, ...QA_ACCOUNTS]) map.set(a.id, a.email)
  return map
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

/**
 * `localDev` is passed only by the `vite` dev server (vite.config.js), never by the
 * Vercel gateway. Even then the key is skipped only for requests from this machine,
 * because dev talks to the production Supabase and `--host` would expose it to the LAN.
 */
export async function handleDemoLoginRequest(req, res, { localDev = false, createClient = supabaseClient } = {}) {
  setCors(res, 'POST, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })

  // 404 rather than 403: if this is off, the route should not advertise itself.
  if (!demoLoginEnabled()) return json(res, 404, { error: 'Not found' })

  const body = await readJsonBody(req).catch(() => ({}))
  const trustedLocal = localDev && LOOPBACK.has(req.socket?.remoteAddress)
  const site = req.headers?.['x-forwarded-host'] || req.headers?.host
  if (!trustedLocal && !isDemoSite(site)) return json(res, 404, { error: 'Not found' })
  if (!trustedLocal && !qaKeyMatches(body?.key)) return json(res, 404, { error: 'Not found' })
  if (body?.check) return json(res, 200, { ok: true })
  // The address list is the one thing the cards need that must not be public (D-082): a key holder gets it here, everyone else a 404 above.
  if (body?.list) return json(res, 200, { accounts: [...OPS_DEMO_ACCOUNTS, CUSTOMER_DEMO_ACCOUNT].map(({ id, email }) => ({ id, email })) })

  const email = emailsById().get(String(body?.id || ''))
  if (!email) return json(res, 400, { error: 'Unknown demo account' })

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon || !service) return json(res, 503, { error: 'Supabase is not configured' })

  const opts = { auth: { autoRefreshToken: false, persistSession: false } }
  // A 'recovery' link, never 'magiclink': Supabase's generateLink({ type: 'magiclink' }) CREATES the Auth user
  // when the email is unknown, while 'recovery' refuses (404). So a QA account that was never created stays
  // uncreated. No email is sent either way; the token is verified here and the session handed back.
  const { data: link, error: linkError } = await createClient(url, service, opts).auth.admin.generateLink({ type: 'recovery', email })
  if (linkError?.status === 404) return json(res, 409, { error: 'Account not created yet' })
  if (linkError || !link?.properties?.hashed_token) return json(res, 502, { error: linkError?.message || 'Demo sign-in failed' })
  const { data, error } = await createClient(url, anon, opts).auth.verifyOtp({ type: 'recovery', token_hash: link.properties.hashed_token })
  if (error || !data?.session) return json(res, 401, { error: error?.message || 'Demo sign-in failed' })

  return json(res, 200, {
    email: data.user?.email || email,
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
  })
}