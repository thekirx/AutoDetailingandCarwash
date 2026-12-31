// Pure parts of scripts/prove-flow-contracts.mjs (tests/flowContractsProof.test.js).
// The flows here are screen saves that no unit, mocked or live test reached before 31 Dec 2026 (the mocked backend has
// no answer for them): each is run on production as the person the screen is for, inside one transaction that is
// always rolled back, and its effect on the rows is checked.

/** key -> what the proof must find. */
export const FLOW_EXPECT = {
  // A Team Lead assigns crew (jobs start active, so the crew's 'Mark in progress' never shows), crew mark the job done.
  tl_assign_active: 'active',
  crew_complete: 'released',
  // Branch Admin sets the ticket's customer at POS (PosTicketCustomer).
  admin_set_ticket_customer: true,
  // Owner: Branches screen, a branch from creation to reopening.
  owner_branch_created_coming_soon: true,
  owner_branch_renamed: true,
  owner_branch_review_link: true,
  owner_branch_archived: true,
  owner_branch_reopened: true,
  // Inventory: a Branch Admin asks for a restock, the Owner approves, the branch count goes up by exactly that.
  admin_restock_pending: true,
  owner_restock_adds_exactly: 2,
  // The Owner moves stock between two open branches: one down by 1, the other up by 1.
  owner_transfer_from_delta: -1,
  owner_transfer_to_delta: 1,
  // Finance: the Owner submits an expense report and approves it.
  owner_expense_report_submitted: true,
  owner_expense_report_approved: true,
  // POS: a refer-a-friend reward is used on the customer's paid detailing sale (D-126: only POS roles may).
  crew_claims_reward: 'refused',
  admin_claims_reward: 'claimed',
}

export function flowContractsVerdict(out) {
  const checks = Object.entries(FLOW_EXPECT).map(([key, want]) => {
    const got = out?.[key]
    return { key, want, got: got === undefined ? 'missing' : got, ok: got === want }
  })
  const failed = checks.filter((c) => !c.ok)
  return { ok: failed.length === 0 && !out?.error, checks, failed }
}
