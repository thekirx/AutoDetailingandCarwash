/** Bacoor-style daily close report fields (minor units). */

import { classifySaleBucket as classifyPosSaleBucket, posBucketToBacoor } from './posSellables.js'

export function emptyBacoorDailyReport(meta = {}) {
  return {
    branch: meta.branchDisplay || meta.branch || '',
    branch_slug: meta.branchSlug || meta.branch || '',
    date: meta.date || null,
    /** @deprecated storage key — UI label is Total sales (paid POS) */
    square_sales_minor: 0,
    total_sales_minor: 0,
    downpayments_minor: 0,
    ca_collected_minor: 0,
    total_gcash_minor: 0,
    credit_card_minor: 0,
    total_expenses_minor: 0,
    total_cash_left_minor: 0,
    queue_app_sales_minor: 0,
    car_wash_sales_minor: 0,
    ceramic_coating_sales_minor: 0,
    paint_maintenance_sales_minor: 0,
    detailing_sales_minor: 0,
    ppf_sales_minor: 0,
    ceramic_tint_sales_minor: 0,
    refreshment_sales_minor: 0,
    car_accessories_minor: 0,
    hakum_clothing_minor: 0,
    carwash_salary_minor: 0,
    detailer_salary_minor: 0,
    tinter_salary_minor: 0,
    approved_ca: [],
    /** Crew repaying advances into drawer — not counted as expenses. */
    ca_repayments: [],
    daily_expenses: [],
    expense_draft_count: 0,
    /** Cash from paid sales only — used to recompute cash left when CA repaid is typed. */
    cash_sales_minor: 0,
    wash_pool_pct: 0,
    salary_from_preview: false,
  }
}

/** Sale row → Bacoor sheet bucket (queue, carwash, detailing, ppf, …). */
export function classifySaleBucket(row) {
  const line = row?.sale_line_items?.[0]
  return posBucketToBacoor(
    classifyPosSaleBucket({
      serviceSlug: row?.service_slug || row?.services?.slug || line?.service_slug || line?.services?.slug,
      payCategory:
        row?.pay_category ||
        row?.services?.pay_category ||
        row?.bookings?.services?.pay_category ||
        line?.pay_category,
      itemType: row?.item_type || line?.item_type || line?.catalog_kind,
      serviceName: row?.service_name || row?.bucket || row?.name || line?.name,
      productTags: row?.product_tags || row?.products?.tags || line?.product_tags,
      productCategory: row?.product_category || row?.category || line?.product_category,
      productName: row?.product_name || line?.product_name,
    }),
  )
}

// D-029: buildBacoorDailyReport / formatBacoorReportText were removed (no page used them and they missed split sales).
// The Daily Sheet totals come from the database (daily_sheet_server_totals) and src/lib/dailySheet.js.

/** True when the branch had money activity worth closing. */
export function shiftCloseHasActivity({
  sales = [],
  expenses = [],
  cashAdvances = [],
  caRepayments = [],
} = {}) {
  if ((sales || []).some((r) => String(r.status || 'paid') === 'paid' && Number(r.total_minor) > 0)) {
    return true
  }
  if ((expenses || []).some((r) => Number(r.amount_minor ?? r.total_minor ?? 0) > 0)) return true
  if ((cashAdvances || []).some((r) => Number(r.amount_minor) > 0)) return true
  if ((caRepayments || []).some((r) => Number(r.amount_minor) > 0)) return true
  return false
}
