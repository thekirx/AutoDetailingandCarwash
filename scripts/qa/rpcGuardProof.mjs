// Pure parts of scripts/prove-rpc-guards.mjs (tests/rpcGuardProof.test.js).
//
// Two checks, both run on production inside one transaction that always rolls back:
//  1. SWEEP: every security-definer function signed-in users may execute is called as a customer with empty
//     arguments. A function that answers a customer normally must be on CUSTOMER_MAY_CALL: yes/no helpers, public
//     reads, and the customer's own reads. A new one that is not on it is a function with no role check (D-124).
//  2. TARGETED: functions that change data, called with real inputs as the wrong role, must refuse; the Owner keeps
//     what the screen gives them (D-122, D-123).

/** Answer a customer normally, by design. Each is a yes/no helper, a public read, or the caller's own rows. */
export const CUSTOMER_MAY_CALL = new Set([
  'accessible_branch_slugs', 'asa_has_grant', 'assert_branch_admin_pos_cart', 'can_access_ops_roadmap', 'can_approve_sale_void',
  'can_manage_branch', 'can_manage_site_content', 'can_read_customer_contacts', 'can_read_queue_assignment', 'current_user_branch',
  'current_user_branch_slugs', 'current_user_role', 'daily_sheet_can_edit', 'daily_sheet_can_review', 'get_my_queue_work',
  'get_public_chatbot_settings', 'get_public_home_stats', 'get_public_ops_form', 'get_public_queue_counts', 'get_public_queue_floor',
  'get_public_queue_numbers', 'get_public_service_starting_prices', 'get_public_shop_catalog', 'is_inquiry_reader', 'is_investor',
  'is_operational_staff', 'is_staff', 'manageable_branch_slugs', 'my_active_assignment_booking_ids', 'queue_crew_options',
  'referral_program_settings', 'staff_display_names', 'staff_is_assigned_to_booking', 'staff_is_assigned_to_booking_vehicle',
  'user_has_branch_access', 'visit_has_present_crew',
])

/** who -> call -> 'refused' | 'allowed'. Calls are defined in the runner; every one is rolled back. */
export const TARGETED_EXPECT = {
  customer: { audit_write: 'refused', stock_group: 'refused', reopen_imus: 'refused', archive_batangas: 'refused', ask_void_bacoor_sale: 'refused', sheet_save_bacoor: 'refused' },
  crew: { audit_write: 'allowed', stock_group: 'refused', reopen_imus: 'refused', archive_batangas: 'refused', ask_void_bacoor_sale: 'refused', sheet_save_bacoor: 'refused' },
  investor: { stock_group: 'refused', reopen_imus: 'refused', archive_batangas: 'refused', ask_void_bacoor_sale: 'refused', sheet_save_bacoor: 'refused' },
  admin_dasmarinas: { audit_write: 'allowed', stock_group: 'refused', reopen_imus: 'refused', archive_batangas: 'refused', ask_void_bacoor_sale: 'refused', sheet_save_bacoor: 'refused' },
  owner: { reopen_imus: 'allowed', archive_batangas: 'allowed' },
}

const REFUSED = /^(42501|P0001)$/

/**
 * @param {{ sweep: [string, string, string, string][], targeted: [string, string, string, string][] }} out
 *   sweep rows: [who, function, sqlstate|'ok', message]; targeted rows: [who, call, sqlstate|'ok', message]
 */
export function rpcGuardVerdict(out) {
  const checks = []
  const sweep = out?.sweep || []
  const answered = [...new Set(sweep.filter(([who, , st]) => who === 'customer' && st === 'ok').map(([, fn]) => fn))]
  const unexpected = answered.filter((fn) => !CUSTOMER_MAY_CALL.has(fn)).sort()
  checks.push({ key: 'sweep_ran', ok: sweep.length > 0, got: sweep.length, want: '> 0' })
  checks.push({ key: 'no_unguarded_function_for_customers', ok: unexpected.length === 0, got: unexpected, want: [] })

  const got = new Map((out?.targeted || []).map(([who, call, st, msg]) => [`${who}|${call}`, { st, msg }]))
  for (const [who, calls] of Object.entries(TARGETED_EXPECT)) {
    for (const [call, want] of Object.entries(calls)) {
      const r = got.get(`${who}|${call}`)
      const actual = !r ? 'missing' : r.st === 'ok' ? 'allowed' : REFUSED.test(r.st) ? 'refused' : `error ${r.st}`
      checks.push({ key: `${who}.${call}`, ok: actual === want, got: actual === 'allowed' || actual === 'refused' ? actual : `${actual}: ${r?.msg ?? ''}`, want })
    }
  }
  const failed = checks.filter((c) => !c.ok)
  return { ok: failed.length === 0, checks, failed }
}
