// Judges the answer of scripts/prove-clock-in.mjs (E06). Pure: no network, so it is unit tested.
export const CLOCK_IN_EXPECT = {
  outside_refused: true, // 89 m from the pin: refused by the geofence
  other_branch_refused: true, // a Dasmariñas account cannot clock in at Bacoor
  typed_blocked: true, // hand-typed coordinates (5 decimals)
  pin_copy_blocked: true, // an exact copy of the branch pin
  automation_blocked: true, // the phone said it was an automated browser
  no_accuracy_blocked: true, // a fix with no GPS accuracy
  owner_told_of_tamper: true, // the Owner and Branch Admin get a bell for each blocked try
  inside_ok: true, // a real-looking fix 7 m from the pin is accepted
  inside_source: 'geo',
  one_row_after_two_taps: true, // tapping twice keeps one attendance row for the day
  rows_today: 1,
}

/** @returns {{ ok: boolean, failed: string[], checks: Array<{ key: string, want: unknown, got: unknown, ok: boolean }> }} */
export function clockInVerdict(out) {
  const a = out && typeof out === 'object' ? out : {}
  const checks = Object.entries(CLOCK_IN_EXPECT).map(([key, want]) => ({ key, want, got: a[key], ok: a[key] === want }))
  // Late or on time both count: the shift clock decides, not the rule under test.
  checks.push({ key: 'inside_status', want: 'present|late', got: a.inside_status, ok: ['present', 'late'].includes(a.inside_status) })
  const failed = checks.filter((c) => !c.ok).map((c) => c.key)
  return { ok: failed.length === 0, failed: sortLike(failed), checks }
}

function sortLike(keys) {
  const order = [...Object.keys(CLOCK_IN_EXPECT), 'inside_status']
  return [...keys].sort((x, y) => order.indexOf(x) - order.indexOf(y))
}
