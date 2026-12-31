// Pure parts of scripts/prove-customer-reads.mjs (tests/customerReadsProof.test.js).
//
// Owner decision 31 Dec 2026 (D-125): customers are shared across branches, because a customer may visit any branch.
// So the people who take a car in or follow a customer up (Team Lead, Branch Admin, Marketing, Customer Rep, Ops Lead, the
// Owner) read the whole customer list and every booking contact; nobody else reads any, and a customer reads only
// their own record. This proof keeps that true: it measures each role on production in a rolled-back transaction.

/** role -> what it must see: 'all' (every row), 'none' (0 rows) or 'own' (only their own: for this role the runner
 *  counts OTHER customers' rows, which must be 0). */
export const CUSTOMER_READS_EXPECT = {
  owner: 'all',
  team_lead: 'all',
  admin: 'all',
  marketing: 'all',
  sales: 'all',
  operations_lead: 'all',
  crew: 'none',
  detailer: 'none',
  investor: 'none',
  video_editor: 'none',
  customer: 'own',
}

function fits(want, got, total) {
  if (want === 'all') return total > 0 && got === total
  if (want === 'none') return got === 0
  if (want === 'own') return got === 0
  return false
}

/**
 * out = { totals: { customers, booking_contacts }, seen: [[role, customers, booking_contacts], ...], missing: [role] }
 * Every expected role must have been measured; a role with no account to act as fails rather than passing quietly.
 */
export function customerReadsVerdict(out) {
  const checks = []
  const seen = new Map((out?.seen || []).map(([role, customers, contacts]) => [role, { customers, contacts }]))
  for (const [role, want] of Object.entries(CUSTOMER_READS_EXPECT)) {
    const got = seen.get(role)
    if (!got) {
      checks.push({ key: `${role}.measured`, want: 'an account to act as', got: 'none found', ok: false })
      continue
    }
    for (const table of ['customers', 'booking_contacts']) {
      const n = table === 'customers' ? got.customers : got.contacts
      const total = out.totals?.[table] ?? 0
      checks.push({ key: `${role}.${table}`, want: want === 'all' ? `all ${total}` : want, got: n, ok: fits(want, n, total) })
    }
  }
  const failed = checks.filter((c) => !c.ok)
  return { ok: failed.length === 0, checks, failed }
}
