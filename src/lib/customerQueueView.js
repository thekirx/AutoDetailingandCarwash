/**
 * D-144: may the customer queue say "Bay is clear"? Only for a chosen branch whose own counts
 * have arrived and are really zero. A missing branch or missing counts is "not known yet".
 */
export function canClaimBayClear({ selectedSlug, countsBySlug = {}, loading = false } = {}) {
  if (loading || !selectedSlug) return false
  const row = countsBySlug[selectedSlug]
  if (!row) return false
  return Number(row.total) === 0
}
