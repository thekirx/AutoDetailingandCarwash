// Live fixture: real sessions against the real backend (local dev server, *.vercel.app, hakumautocare.com).
//
// Sign-in never types a password:
//   local / vercel  POST /api/demo-login (no key on localhost; HAKUM_QA_KEY env var on *.vercel.app)
//   prod            a session you saved yourself with `npm run e2e:signin` (.auth/prod-<persona>.json)
// Sessions are cached in git-ignored .auth/ until 5 minutes before they expire.
//
// The same option names as the mocked fixture (profile, scenario, backend) so every matrix spec runs on
// both. `backend.profileRow` is the account's real profile from the database, so a test can check that the
// account really has the role and branch the persona claims.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { test as base, expect } from '@playwright/test'
import { liveAccountFor } from '../lib/liveAccounts.js'
import { saveJsonFile } from '../lib/saveJsonFile.js'

for (const f of ['.env', '.env.local']) { try { process.loadEnvFile(f) } catch { /* optional */ } }

const TARGET = process.env.E2E_TARGET
const SB_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
const ANON = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
const AUTH_DIR = path.resolve('.auth')
const storageKey = () => `sb-${new URL(SB_URL).hostname.split('.')[0]}-auth-token`

function readCache(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'))
    return s.expires_at - Math.floor(Date.now() / 1000) > 300 ? s : null
  } catch { return null }
}

async function fetchUser(accessToken) {
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${accessToken}` } })
  if (!r.ok) throw new Error(`could not read the signed-in user (${r.status})`)
  return r.json()
}

/** A Supabase session for one QA account, minted by the app's own QA sign-in route. */
export async function demoSession(baseURL, accountId) {
  fs.mkdirSync(AUTH_DIR, { recursive: true })
  const file = path.join(AUTH_DIR, `${TARGET}-${accountId}.json`)
  const cached = readCache(file)
  if (cached) return cached
  // Workers share sessions through .auth/. Each new QA link cancels the previous one, so only one worker
  // signs an account in at a time (a lock file); the others wait and reuse the session it saves.
  const lock = `${file}.lock`
  const deadline = Date.now() + 60_000
  for (;;) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break } catch { /* held by another worker */ }
    try { if (Date.now() - fs.statSync(lock).mtimeMs > 30_000) fs.rmSync(lock, { force: true }) } catch { /* gone */ }
    if (Date.now() > deadline) throw new Error(`timed out waiting for another worker to sign in ${accountId}`)
    await new Promise((r) => setTimeout(r, 250 + Math.random() * 250))
    const fresh = readCache(file)
    if (fresh) return fresh
  }
  try {
    const fresh = readCache(file)
    if (fresh) return fresh
    return await mintSession(baseURL, accountId, file)
  } finally {
    fs.rmSync(lock, { force: true })
  }
}

async function mintSession(baseURL, accountId, file) {
  const r = await fetch(new URL('/api/demo-login', baseURL), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: accountId, ...(process.env.HAKUM_QA_KEY ? { key: process.env.HAKUM_QA_KEY } : {}) }),
  })
  if (r.status === 404) throw new Error(`QA sign-in is not available on ${baseURL} (needs localhost, or *.vercel.app with HAKUM_QA_KEY)`)
  if (!r.ok) {
    const text = (await r.text()).slice(0, 160)
    const err = new Error(`QA sign-in for "${accountId}" failed: ${r.status} ${text}`)
    // The account is on the QA list but does not exist yet (create it with e2e/live/account-creation.spec.js).
    if (r.status === 409) err.code = 'NO_ACCOUNT'
    throw err
  }
  const s = await r.json()
  const session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, expires_in: s.expires_at - Math.floor(Date.now() / 1000), token_type: 'bearer' }
  session.user = await fetchUser(session.access_token)
  await saveJsonFile(file, session)
  return session
}

/** The signed-in staff member's own row (staff_profiles) plus branch assignments, read with their own session (RLS). */
async function profileRow(session) {
  const headers = { apikey: ANON, Authorization: `Bearer ${session.access_token}` }
  const r = await fetch(`${SB_URL}/rest/v1/staff_profiles?id=eq.${session.user.id}&select=id,role,branch_slug,is_active,is_archived,full_name,permission_grants,custom_role_key`, { headers })
  if (!r.ok) return { readError: `${r.status} ${(await r.text()).slice(0, 120)}` }
  const row = (await r.json())[0]
  if (!row) return null
  const a = await fetch(`${SB_URL}/rest/v1/staff_branch_assignments?staff_id=eq.${session.user.id}&select=branch_slug`, { headers })
  row.branch_slugs = a.ok ? (await a.json()).map((x) => x.branch_slug) : []
  return row
}

export const test = base.extend({
  // `profile` is the persona's fixture profile from e2e/lib/personas.js; on live targets only `persona` matters.
  profile: [null, { option: true }],
  persona: [null, { option: true }],
  scenario: [null, { option: true }],
  backend: async ({ page, persona, profile, baseURL }, use) => {
    if (!SB_URL || !ANON) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set (.env)')
    const anonymous = profile === 'anonymous' || persona?.id === 'guest'
    let session = null
    let row = null
    if (!anonymous) {
      if (TARGET === 'prod') {
        session = readCache(path.join(AUTH_DIR, `prod-${persona?.id}.json`))
        test.skip(!session, `no saved session for ${persona?.id} on hakumautocare.com — run: npm run e2e:signin -- ${persona?.id}`)
      } else {
        const account = persona ? liveAccountFor(persona) : null
        test.skip(!account, `${persona?.label ?? 'this persona'} has no live account yet (QA accounts for every branch: plan step 3)`)
        try {
          session = await demoSession(baseURL, account)
        } catch (e) {
          if (e.code === 'NO_ACCOUNT') test.skip(true, `${account} does not exist yet — create the branch QA accounts first (E2E_CREATE_ACCOUNTS=1)`)
          throw e
        }
      }
      if (persona?.role !== 'customer') row = await profileRow(session)
      // A QA account that exists in Auth but was never set up through the app (no staff row) would walk
      // screens as nobody. Only the accounts check (@live) reports it; every other spec skips with the reason.
      const qa = typeof liveAccountFor(persona) === 'string' && liveAccountFor(persona).startsWith('qa-')
      if (qa && !row && !test.info().tags.includes('@live')) test.skip(true, `${liveAccountFor(persona)} has no staff record yet — create it with E2E_CREATE_ACCOUNTS=1`)
    }
    await page.addInitScript(({ key, session }) => {
      if (session) localStorage.setItem(key, JSON.stringify(session))
      else localStorage.removeItem(key)
      localStorage.setItem('hakum-pwa-install-dismissed-v1', String(Date.now()))
      // The one-time "Enable alerts" question must not cover the screen under test.
      localStorage.setItem('hakum-push-prompt-v1', '1')
    }, { key: storageKey(), session })
    await use({ live: true, writeCalls: [], session, profileRow: row })
  },
})
export { expect }
