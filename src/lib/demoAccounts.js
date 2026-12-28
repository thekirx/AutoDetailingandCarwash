/**
 * Known demo / seed accounts for one-click testing and the QA scripts.
 * Passwords are never in source: the repo is public. Each account names a
 * VITE_DEMO_PASSWORD_* var that the SERVER reads from process.env at the moment
 * it signs in.
 *
 * WHY THIS FUNCTION MUST NEVER TOUCH `import.meta.env`:
 *
 * It used to read `import.meta.env ?? process.env` and index it dynamically
 * (`env[name]`). Vite cannot see through a computed key, so it replaces the whole
 * `import.meta.env` object with every VITE_-prefixed variable inlined as a
 * literal — which put all 15 staff passwords into dist/assets/demoAccounts-*.js
 * the moment the demo chunk was included. BUG-088's scrub cleaned the repo and
 * left the bundle intact; the two are separate problems and only one was closed.
 *
 * So: no `import.meta.env` anywhere in this module. Node scripts and the API
 * handler read process.env. The browser never needs the value at all — the demo
 * chips post an account id to /api/demo-login and the server does the sign-in.
 */
export function demoPassword(name) {
  const env = globalThis.process?.env ?? {}
  return env[name] || ''
}

const withEnvPassword = (account) =>
  Object.defineProperty(account, 'password', { enumerable: true, get: () => demoPassword(account.passwordEnv) })

export const OPS_DEMO_ACCOUNTS = [
  {
    id: 'boss',
    label: 'Super Admin',
    email: 'bossmich@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_BOSS',
    hint: 'All branches · Floor Board',
  },
  {
    id: 'asa',
    label: 'Assistant Super Admin (Lucy)',
    email: 'assistant@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_ASA',
    hint: 'Elevated · Blog, Events & all grants',
  },
  {
    id: 'robert',
    label: 'Assistant Super Admin (Robert)',
    email: 'robert@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_ASA',
    hint: 'Elevated · Blog, Events & all grants',
  },
  {
    id: 'admin',
    label: 'Admin',
    email: 'admin@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_ADMIN',
    hint: 'Multi-branch shop scoped (Bacoor & Batangas)',
  },
  {
    id: 'admin2',
    label: 'Admin (Batangas)',
    email: 'admin2@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_ADMIN',
    hint: 'Batangas shop scoped',
  },
  {
    id: 'opslead',
    label: 'Operations Lead',
    email: 'opslead@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_OPSLEAD',
    hint: 'All branches · Queue home · CRM view only · no clock',
  },
  {
    id: 'tl',
    label: 'Team Lead',
    email: 'teamlead@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_TL',
    hint: 'Floor lead · Bacoor branch',
  },
  {
    id: 'tl2',
    label: 'Team Lead (Batangas)',
    email: 'tl.batangas@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_TL',
    hint: 'Floor lead · Batangas branch',
  },
  {
    id: 'sales',
    label: 'Sales',
    email: 'sales@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_SALES',
    hint: 'Multi-branch form bookings',
  },
  {
    id: 'crew1',
    label: 'Crew 1',
    email: 'staff1@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_STAFF',
    hint: 'Assignable crew',
  },
  {
    id: 'crew2',
    label: 'Crew 2',
    email: 'staff2@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_STAFF',
    hint: 'Assignable crew',
  },
  {
    id: 'crew3',
    label: 'Crew 3',
    email: 'staff3@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_STAFF',
    hint: 'Assignable · may be 2nd branch',
  },
  {
    id: 'marketing',
    label: 'Marketing',
    email: 'marketing@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_MARKETING',
    hint: 'Blog & Events CMS + CRM + SMS',
  },
  {
    id: 'detailer',
    label: 'Detailer',
    email: 'detailer@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_DETAILER',
    hint: 'Detailing on Bookings · FloorApp',
  },
  {
    id: 'video',
    label: 'Video Editor',
    email: 'video@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_VIDEO',
    hint: 'Calendar + my tasks',
  },
  {
    id: 'investor',
    label: 'Investor',
    email: 'investor@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_INVESTOR',
    hint: 'Bacoor read-only: Floor, POS, Finance, Reports',
  },
  {
    id: 'investor2',
    label: 'Investor (Batangas)',
    email: 'investor2@hakumautocare.com',
    passwordEnv: 'VITE_DEMO_PASSWORD_INVESTOR',
    hint: 'Batangas read-only: Floor, POS, Finance, Reports',
  },
].map(withEnvPassword)

export const CUSTOMER_DEMO_ACCOUNT = withEnvPassword({
  id: 'customer',
  label: 'Demo customer',
  email: 'demo.customer@hakumautocare.com',
  passwordEnv: 'VITE_DEMO_PASSWORD_CUSTOMER',
  phone: '09180000001',
  hint: 'Ready password — no invite needed',
})

/**
 * QA staff accounts, one per branch-scoped role per branch, for the Playwright live runs
 * (e2e/lib/qaAccounts.js creates them through the Owner's Create employee account screen).
 * Only the QA sign-in route reads this list; they never appear as one-click chips.
 * The list is explicit (branch x role), never a wildcard: add a branch slug here when a branch opens.
 */
const QA_BRANCHES = ['bacoor', 'batangas', 'dasmarinas', 'imus']
const QA_ROLE_IDS = ['admin', 'tl', 'crew', 'crewb', 'detailer', 'investor']
export const QA_ACCOUNTS = Object.freeze(
  QA_BRANCHES.flatMap((branch) =>
    QA_ROLE_IDS.map((rid) => Object.freeze({ id: `qa-${rid}-${branch}`, email: `qa.${rid}.${branch}@hakumautocare.com` })),
  ),
)
