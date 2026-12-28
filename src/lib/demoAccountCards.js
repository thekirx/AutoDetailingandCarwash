/**
 * What the one-click demo cards show: a name and a hint, nothing else (D-082).
 *
 * The staff email addresses are NOT here. They live in demoAccounts.js, which only the server
 * (server/demoLoginApi.mjs) and Node scripts import, so they never reach the browser bundle. A tester who
 * holds the QA key gets the addresses from the server (`fetchDemoEmails` in demoSignIn.js).
 * tests/demoAccountsPrivate.test.js keeps this list identical to demoAccounts.js and fails if an address
 * or an import of demoAccounts.js appears under src/.
 */
export const OPS_DEMO_CARDS = [
  { id: 'boss', label: 'Super Admin', hint: 'All branches · Floor Board' },
  { id: 'asa', label: 'Assistant Super Admin (Lucy)', hint: 'Elevated · Blog, Events & all grants' },
  { id: 'robert', label: 'Assistant Super Admin (Robert)', hint: 'Elevated · Blog, Events & all grants' },
  { id: 'admin', label: 'Admin', hint: 'Multi-branch shop scoped (Bacoor & Batangas)' },
  { id: 'admin2', label: 'Admin (Batangas)', hint: 'Batangas shop scoped' },
  { id: 'opslead', label: 'Operations Lead', hint: 'All branches · Queue home · CRM view only · no clock' },
  { id: 'tl', label: 'Team Lead', hint: 'Floor lead · Bacoor branch' },
  { id: 'tl2', label: 'Team Lead (Batangas)', hint: 'Floor lead · Batangas branch' },
  { id: 'sales', label: 'Sales', hint: 'Multi-branch form bookings' },
  { id: 'crew1', label: 'Crew 1', hint: 'Assignable crew' },
  { id: 'crew2', label: 'Crew 2', hint: 'Assignable crew' },
  { id: 'crew3', label: 'Crew 3', hint: 'Assignable · may be 2nd branch' },
  { id: 'marketing', label: 'Marketing', hint: 'Blog & Events CMS + CRM + SMS' },
  { id: 'detailer', label: 'Detailer', hint: 'Detailing on Bookings · FloorApp' },
  { id: 'video', label: 'Video Editor', hint: 'Calendar + my tasks' },
  { id: 'investor', label: 'Investor', hint: 'Bacoor read-only: Floor, POS, Finance, Reports' },
  { id: 'investor2', label: 'Investor (Batangas)', hint: 'Batangas read-only: Floor, POS, Finance, Reports' },
]

export const CUSTOMER_DEMO_CARD = { id: 'customer', label: 'Demo customer', hint: 'Ready password — no invite needed' }
