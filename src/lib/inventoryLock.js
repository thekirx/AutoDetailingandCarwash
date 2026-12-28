/** Shop-wide inventory catalog + branch-stock CRUD lock (Michi C8). */
import { isOwnerLevel } from '../auth/permissions.js'

export const INVENTORY_CRUD_LOCK_KEY = 'inventory_crud_lock'

export function inventoryCrudLockedFromSetting(value) {
  if (!value || typeof value !== 'object') return false
  return value.locked === true
}

/** When locked, only the Owner or an assistant owner with services_merch may change catalog / restock / recon submit. */
export function canMutateInventoryCrud(profile, locked) {
  if (!locked) return true
  return isOwnerLevel(profile, 'services_merch')
}

export function stockRowsByProductId(rows = []) {
  const map = {}
  for (const row of rows || []) {
    const id = row?.product_id
    if (!id) continue
    if (!map[id]) map[id] = []
    map[id].push(row)
  }
  return map
}

/** Compact on-hand cell for the merch product table (includes size when size_key set). */
export function formatBranchOnHandSummary(rows = [], branchNames = {}) {
  if (!rows?.length) return 'Not at a branch'
  return rows
    .map((r) => {
      const branch = branchNames[r.branch_slug] || r.branch_slug
      const size = String(r.size_key || '').trim()
      const qty = Math.max(0, Number(r.qty) || 0)
      return size ? `${branch} ${size} ${qty}` : `${branch} ${qty}`
    })
    .join(' · ')
}
