/**
 * B-026: turn a voucher's redemption rows into what the Owner reads: newest first, a name for each
 * customer, used versus held, and the discount actually given. A redemption with no `consumed_at` is
 * only held on an open ticket; it has not cost anything yet, so it stays out of the total.
 * @param {{id: string, customer_id?: string|null, discount_minor?: number, consumed_at?: string|null, created_at?: string}[]} redemptions
 * @param {Map<string, string>} [namesById]
 */
export function summariseVoucherRedemptions(redemptions, namesById = new Map()) {
  const rows = (Array.isArray(redemptions) ? redemptions : [])
    .map((r) => ({
      id: r.id,
      customer: r.customer_id ? namesById.get(r.customer_id) || 'Customer' : 'Walk-in',
      state: r.consumed_at ? 'used' : 'held',
      discountMinor: Number(r.discount_minor) || 0,
      at: r.consumed_at || r.created_at || null,
      sortKey: r.created_at || r.consumed_at || '',
    }))
    .sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0))
  const used = rows.filter((r) => r.state === 'used')
  return {
    rows,
    usedCount: used.length,
    heldCount: rows.length - used.length,
    discountGivenPesos: used.reduce((sum, r) => sum + r.discountMinor, 0) / 100,
  }
}
