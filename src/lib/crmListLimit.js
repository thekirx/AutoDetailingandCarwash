// The CRM customer list shows one batch at a time (D-092): drawing all ~1,800 customers twice (phone cards and
// desktop table) made the page heavy. Search and filters still run over the whole list before this cut.
export const CRM_LIST_STEP = 50

export function limitRows(rows, limit) {
  const list = Array.isArray(rows) ? rows : []
  const n = Number(limit) > 0 ? Math.floor(Number(limit)) : CRM_LIST_STEP
  const shown = Math.min(n, list.length)
  return {
    rows: shown === list.length ? list : list.slice(0, shown),
    shown,
    total: list.length,
    hasMore: shown < list.length,
    next: Math.min(CRM_LIST_STEP, list.length - shown),
  }
}
