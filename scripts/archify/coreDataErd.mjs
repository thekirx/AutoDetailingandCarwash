// Writes docs/architecture/core-data.erd.json: how the core records link (31 Dec 2026).
// Columns and links were read from production (information_schema and pg_constraint, read-only). Only keys, money and
// status columns are drawn; every line is a declared foreign key. Full columns: docs/system/DATABASE.md.
//   node scripts/archify/coreDataErd.mjs <40-char revision>
import { writeFileSync } from 'node:fs'
import process from 'node:process'

const revision = process.argv[2]
if (!/^[0-9a-f]{40}$/.test(revision || '')) throw new Error('pass the 40-character git revision')

const M = 'supabase/migrations/'
const P1 = `${M}20260720130000_phase1_to_4_platform_schema.sql`
const pk = (name = 'id') => ({ name, type: 'uuid', key: 'pk' })
const fk = (name, ref, type = 'uuid') => ({ name, type, key: 'fk', references: ref })
const col = (name, type) => ({ name, type })
const src = (path, line, label) => [{ path, line, ...(label ? { label } : {}) }]

const entities = [
  // people
  { id: 'branches', label: 'branches', sublabel: 'one row per shop', tag: 'people', row: 0, col: 0,
    attributes: [pk(), { name: 'slug', type: 'text', key: 'uk' }, col('name', 'text'), col('code', 'text')], sources: src('server/bookingStatus.mjs', 283) },
  { id: 'staff_profiles', label: 'staff_profiles', sublabel: 'every staff sign-in and role', tag: 'people', row: 1, col: 0,
    attributes: [pk(), col('role', 'profile_role'), fk('branch_slug', 'branches.slug', 'text'), fk('reports_to', 'staff_profiles.id'), col('daily_rate_minor', 'integer')], sources: src('server/accessoryPoints.mjs', 28) },
  { id: 'staff_attendance', label: 'staff_attendance', sublabel: 'clock in and out', tag: 'people', row: 2, col: 0,
    attributes: [pk(), fk('staff_id', 'staff_profiles.id'), fk('branch_slug', 'branches.slug', 'text'), col('attendance_date', 'date'), col('status', 'text')], sources: src(`${M}20260707142650_staff_pool_daily_attendance.sql`, 119) },
  // customers
  { id: 'customers', label: 'customers', sublabel: 'shared by every branch (D-125)', tag: 'customers', row: 0, col: 1,
    attributes: [pk(), col('role', 'profile_role'), col('full_name', 'text'), col('phone', 'text')], sources: src('server/birthdayGreetings.mjs', 166) },
  { id: 'vehicles', label: 'vehicles', sublabel: 'a customer\'s cars by plate', tag: 'customers', row: 1, col: 1,
    attributes: [pk(), fk('customer_id', 'customers.id'), col('plate_number', 'text'), fk('last_branch', 'branches.slug', 'text')], sources: src('server/customerAdminApi.mjs', 212) },
  // visit
  { id: 'bookings', label: 'bookings', sublabel: 'one visit, booked or walk-in', tag: 'visit', row: 0, col: 2,
    attributes: [pk(), fk('customer_id', 'customers.id'), fk('vehicle_id', 'vehicles.id'), fk('service_id', 'services.id'), fk('branch', 'branches.slug', 'text'),
      fk('team_lead_id', 'staff_profiles.id'), fk('promo_voucher_id', 'promo_vouchers.id'), col('status', 'booking_status'), col('final_price_minor', 'integer')], sources: src('server/bookingRepo.mjs', 31) },
  { id: 'queue_assignments', label: 'queue_assignments', sublabel: 'crew on a car', tag: 'visit', row: 1, col: 2,
    attributes: [pk(), fk('booking_id', 'bookings.id'), fk('staff_id', 'staff_profiles.id'), col('status', 'text')], sources: src('server/notifyOpsEvent.mjs', 176) },
  { id: 'pos_handoffs', label: 'pos_handoffs', sublabel: 'car sent to the till', tag: 'visit', row: 2, col: 2,
    attributes: [pk(), fk('booking_id', 'bookings.id'), fk('customer_id', 'customers.id'), fk('branch', 'branches.slug', 'text'), col('amount_minor', 'integer'), col('status', 'text')], sources: src('server/posAnnounceApi.mjs', 351) },
  // money
  { id: 'sales', label: 'sales', sublabel: 'one charge at the till', tag: 'money', row: 0, col: 3,
    attributes: [pk(), fk('branch', 'branches.slug', 'text'), fk('customer_id', 'customers.id'), fk('booking_id', 'bookings.id'), fk('pos_handoff_id', 'pos_handoffs.id'),
      col('status', 'text'), col('total_minor', 'integer'), col('cash_minor', 'integer'), col('gcash_minor', 'integer')], sources: src(P1, 60) },
  { id: 'sale_line_items', label: 'sale_line_items', sublabel: 'what was sold', tag: 'money', row: 1, col: 3,
    attributes: [pk(), fk('sale_id', 'sales.id'), fk('service_id', 'services.id'), fk('product_id', 'products.id'), col('unit_price_minor', 'integer'), col('line_total_minor', 'integer')], sources: src(P1, 81) },
  { id: 'sale_void_requests', label: 'sale_void_requests', sublabel: 'ask, then Owner decides', tag: 'money', row: 2, col: 3,
    attributes: [pk(), fk('sale_id', 'sales.id'), col('branch', 'text'), col('status', 'text'), col('requested_by', 'uuid'), col('decided_by', 'uuid')], sources: src(`${M}20261228120000_sale_void_requests.sql`, 52) },
  { id: 'loyalty_ledger', label: 'loyalty_ledger', sublabel: 'points earned and spent', tag: 'money', row: 3, col: 3,
    attributes: [pk(), fk('customer_id', 'customers.id'), fk('sale_id', 'sales.id'), col('delta', 'integer')], sources: src(P1, 98) },
  { id: 'customer_referral_rewards', label: 'customer_referral_rewards', sublabel: 'refer-a-friend reward', tag: 'money', row: 4, col: 3,
    attributes: [pk(), fk('customer_id', 'customers.id'), fk('claimed_sale_id', 'sales.id'), col('status', 'text')], sources: src(`${M}20261018120000_refer_a_friend.sql`, 146) },
  // catalog
  { id: 'services', label: 'services', sublabel: 'washes and packages', tag: 'catalog', row: 0, col: 4,
    attributes: [pk(), col('slug', 'text'), col('price_minor', 'integer'), fk('parent_service_id', 'services.id')], sources: src('server/customerPortal.mjs', 875) },
  { id: 'products', label: 'products', sublabel: 'items sold or used', tag: 'catalog', row: 1, col: 4,
    attributes: [pk(), fk('branch_slug', 'branches.slug', 'text'), col('price_minor', 'integer'), col('points_price', 'integer')], sources: src(P1, 35) },
  { id: 'promo_vouchers', label: 'promo_vouchers', sublabel: 'discount codes', tag: 'catalog', row: 2, col: 4,
    attributes: [pk(), col('code', 'text'), fk('service_id', 'services.id'), col('discount_amount_minor', 'integer')], sources: src(`${M}20261019110000_promo_vouchers.sql`, 3) },
  // finance
  { id: 'daily_sheets', label: 'daily_sheets', sublabel: 'a branch\'s day, counted', tag: 'finance', row: 0, col: 5,
    attributes: [pk(), fk('branch', 'branches.slug', 'text'), col('business_date', 'date'), col('status', 'text'), col('counted_cash_minor', 'integer'), fk('reviewed_by', 'staff_profiles.id')], sources: src(`${M}20261001090000_daily_sheet.sql`, 61) },
  { id: 'expense_reports', label: 'expense_reports', sublabel: 'spending, then approval', tag: 'finance', row: 1, col: 5,
    attributes: [pk(), fk('branch', 'branches.slug', 'text'), col('status', 'text'), col('submitted_by', 'uuid'), col('reviewed_by', 'uuid')], sources: src(`${M}20260821050000_expense_reports.sql`, 3) },
]

// Grid: the visit-to-money path runs through neighbouring columns so its lines stay short.
const POS = {
  // Four columns, so the text stays readable at 1440px; the reader scrolls down instead.
  branches: [0, 0], staff_profiles: [1, 0], staff_attendance: [2, 0], daily_sheets: [3, 0], expense_reports: [4, 0],
  bookings: [0, 1], queue_assignments: [1, 1], pos_handoffs: [2, 1],
  customers: [1, 2], vehicles: [2, 2], services: [3, 2], products: [4, 2], promo_vouchers: [5, 2],
  sales: [0, 3], sale_line_items: [1, 3], sale_void_requests: [2, 3], loyalty_ledger: [3, 3], customer_referral_rewards: [4, 3],
}
for (const e of entities) [e.row, e.col] = POS[e.id]

const rel = (from, to, label, opts = {}) => ({ id: `${from}__${to}`, from, to, label, fromCardinality: 'many', toCardinality: 'one', ...(opts.optional ? { toOptional: true } : {}), ...(opts.side ? { fromSide: opts.side, toSide: opts.side } : {}), ...(opts.side === 'right' ? { labelDx: 30 } : {}), ...(opts.citations ? { citations: opts.citations } : {}) })
// Long links (to branches from money, catalog and finance; bookings to services and vouchers) and the two self-links
// stay fk columns without a line: drawn, they cross unrelated tables.
const relationships = [
  rel('staff_profiles', 'branches', 'works at', { optional: true }),
  rel('staff_attendance', 'staff_profiles', 'clocked by', { citations: src(`${M}20260707142650_staff_pool_daily_attendance.sql`, 121) }),
  rel('staff_attendance', 'branches', 'at', { side: 'left', citations: src(`${M}20260707142650_staff_pool_daily_attendance.sql`, 122) }),
  rel('vehicles', 'customers', 'owned by', { optional: true }),
  rel('bookings', 'customers', 'for', { optional: true }),
  rel('bookings', 'vehicles', 'car', { optional: true }),
  rel('bookings', 'branches', 'at'),
  rel('bookings', 'staff_profiles', 'team lead, crew, checker', { optional: true, citations: src(`${M}20260929140000_queue_works_for_every_queue_role.sql`, 24) }),
  rel('queue_assignments', 'bookings', 'on visit'),
  rel('queue_assignments', 'staff_profiles', 'crew member'),
  rel('pos_handoffs', 'bookings', 'from visit', { side: 'left', optional: true, citations: src(`${M}20260809200000_crew_attendance_gate_sellables_maint.sql`, 189) }),
  rel('pos_handoffs', 'customers', 'customer', { optional: true, citations: src(`${M}20260809200000_crew_attendance_gate_sellables_maint.sql`, 188) }),
  rel('pos_handoffs', 'branches', 'at'),
  rel('sales', 'customers', 'paid by', { optional: true, citations: src(P1, 63) }),
  rel('sales', 'bookings', 'closes visit', { optional: true, citations: src(P1, 64) }),
  rel('sales', 'pos_handoffs', 'from till handoff', { optional: true, citations: src(P1, 65) }),
  rel('sale_line_items', 'sales', 'line of', { citations: src(P1, 83) }),
  rel('sale_line_items', 'services', 'service', { optional: true, citations: src(P1, 85) }),
  rel('sale_line_items', 'products', 'product', { optional: true, citations: src(P1, 86) }),
  rel('sale_void_requests', 'sales', 'to void', { side: 'right' }),
  rel('loyalty_ledger', 'customers', 'points of', { citations: src(P1, 100) }),
  rel('loyalty_ledger', 'sales', 'earned on', { side: 'right', optional: true, citations: src(P1, 103) }),
  rel('customer_referral_rewards', 'customers', 'reward of'),
  rel('customer_referral_rewards', 'sales', 'used on', { side: 'right', optional: true }),
  rel('promo_vouchers', 'services', 'for service', { side: 'left', optional: true }),
]

const spec = {
  schema_version: 1,
  diagram_type: 'erd',
  meta: {
    title: 'Hakum core data: how the records link',
    locale: 'en',
    output: 'core-data.erd.html',
    quality_profile: 'standard',
    repository: { url: 'https://github.com/thekirx/AutoDetailingandCarwash', provider: 'github', link_mode: 'local-only', revision },
  },
  layout: { mode: 'grid' },
  entities,
  relationships,
  cards: [
    { dot: 'cyan', title: 'How to read it', items: ['Keys, money and status columns only, read from production on 31 Dec 2026. Every fk column is a declared link; lines show the visit-to-money path.', 'Branch, service, voucher, supervisor and package links are fk columns without lines, to keep it readable. Money is in centavos (_minor).'] },
    { dot: 'emerald', title: 'One visit, end to end', items: ['bookings → queue_assignments (crew) → pos_handoffs (till) → sales → sale_line_items, with points in loyalty_ledger.'] },
    { dot: 'amber', title: 'Who may read customers', items: ['customers is shared across branches by the owner\'s decision (D-125); crew, detailers, investors and the Video Editor read none.'] },
  ],
}

writeFileSync('docs/architecture/core-data.erd.json', `${JSON.stringify(spec, null, 2)}\n`)
console.log(`core-data.erd.json: ${entities.length} tables, ${relationships.length} links`)
