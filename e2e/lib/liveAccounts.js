// Which real account each persona signs in as on live targets.
// Today: the fixed QA sign-in accounts in src/lib/demoAccounts.js (password-free via /api/demo-login).
// Branches without an account yet (Dasmariñas, Imus) are skipped with a reason until their QA accounts
// are created through the app (e2e/live/account-creation.spec.js), then added here.
export const LIVE_ACCOUNT = {
  boss: 'boss',
  asa: 'asa',
  opslead: 'opslead',
  sales: 'sales',
  marketing: 'marketing',
  video: 'video',
  'admin-bacoor': 'admin',
  'admin-batangas': 'admin2',
  'tl-bacoor': 'tl',
  'tl-batangas': 'tl2',
  'crew-bacoor': 'crew1',
  'detailer-bacoor': 'detailer',
  'investor-bacoor': 'investor',
  'investor-batangas': 'investor2',
  customer: 'customer',
}

/**
 * The QA sign-in account id for a persona. Fixed demo accounts first; every other branch persona uses its
 * per-branch QA account (qa-<role>-<branch>, created by e2e/live/account-creation.spec.js).
 */
export function liveAccountFor(persona) {
  if (LIVE_ACCOUNT[persona.id]) return LIVE_ACCOUNT[persona.id]
  if (persona.branch) return `qa-${persona.id.replace(`-${persona.branch}`, '')}-${persona.branch}`
  return null
}
