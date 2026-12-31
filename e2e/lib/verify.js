// Read-only checks of what really happened in the database, for live journeys.
// Uses the service key from .env (git-ignored) ONLY for reads: the journeys themselves act through the UI with
// each role's own session, so RLS is exercised; these reads just confirm the result from the outside.
import process from 'node:process'

for (const f of ['.env', '.env.local']) { try { process.loadEnvFile(f) } catch { /* optional */ } }

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

async function rest(pathAndQuery) {
  if (!URL_ || !KEY) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in .env (needed for read-only verification)')
  const r = await fetch(`${URL_}/rest/v1/${pathAndQuery}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } })
  if (!r.ok) throw new Error(`verify read ${pathAndQuery.split('?')[0]} failed: ${r.status} ${(await r.text()).slice(0, 160)}`)
  return r.json()
}

const digits = (s) => String(s || '').replace(/\D/g, '')
/** Last 10 digits of a PH mobile, so 0962…, 63962…, +63 962… all compare equal. */
export const phoneKey = (s) => digits(s).slice(-10)

export async function customerByPhone(phone) {
  const rows = await rest(`customers?select=id,full_name,notify_sms,notify_push,is_archived,phone&is_archived=eq.false&phone=ilike.*${phoneKey(phone).slice(-7)}*`)
  return rows.filter((c) => phoneKey(c.phone) === phoneKey(phone))
}

export async function vehiclesByPlate(normalizedPlate) {
  return rest(`vehicles?select=id,customer_id,plate_number,normalized_plate_number,is_archived&normalized_plate_number=eq.${encodeURIComponent(normalizedPlate)}`)
}

export async function bookingsSince({ plate, branch, sinceIso }) {
  return rest(`bookings?select=id,status,branch,customer_id,customer_phone,vehicle_plate,queue_number,queue_date,final_price_minor,cancellation_reason,cancelled_at,created_at,created_by,team_lead_id&branch=eq.${branch}&created_at=gte.${encodeURIComponent(sinceIso)}&order=created_at.desc`)
    .then((rows) => rows.filter((b) => String(b.vehicle_plate || '').replace(/[\s-]/g, '').toUpperCase() === plate))
}

export async function booking(id) {
  const [b] = await rest(`bookings?select=*&id=eq.${id}`)
  return b
}

/** SMS log rows for a booking (one row per message attempt, with BusyBee's answer). */
export async function smsFor(bookingId) {
  return rest(`sms_events?select=id,event_type,status,phone,message,provider_response,created_at&booking_id=eq.${bookingId}&order=created_at.asc`)
}

/** In-app inbox rows for a customer (bell + push source). A customer's id is their login (auth user) id. */
export async function inboxFor(userId, sinceIso) {
  if (!userId) return []
  return rest(`user_notifications?select=*&user_id=eq.${userId}&created_at=gte.${encodeURIComponent(sinceIso)}&order=created_at.asc`)
}

export async function salesForBooking(bookingId) {
  return rest(`sales?select=id,status,total_minor&booking_id=eq.${bookingId}`)
}

/** True when the customer can sign in (their customer id is a login). Only then can in-app notices and push reach them. */
export async function hasLogin(customerId) {
  if (!URL_ || !KEY) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in .env')
  const r = await fetch(`${URL_}/auth/v1/admin/users/${customerId}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } })
  if (r.status === 404) return false
  if (!r.ok) throw new Error(`verify login lookup failed: ${r.status}`)
  return true
}

/** Active paint-maintenance schedules whose customer phone is this number (read-only). */
export async function maintenanceSchedulesForPhone(phone) {
  const rows = await rest(`vehicle_maintenance_schedules?select=id,plate_number,plate_normalized,status,next_due_at,last_notified_at,last_maintenance_at,branch_slug,customer_id,customer_phone,booking_id,updated_at&status=in.(scheduled,notified)`)
  return rows.filter((s) => phoneKey(s.customer_phone) === phoneKey(phone))
}

export async function maintenanceSchedule(id) {
  const [s] = await rest(`vehicle_maintenance_schedules?select=*&id=eq.${id}`)
  return s
}

export async function serviceById(id) {
  const [s] = await rest(`services?select=id,slug,name,is_active,is_archived&id=eq.${id}`)
  return s
}

/** One staff member's attendance row for a Manila date (or undefined). */
export async function attendanceFor(staffId, date) {
  const [row] = await rest(`staff_attendance?select=*&staff_id=eq.${staffId}&attendance_date=eq.${date}`)
  return row
}

/** Everyone with an attendance row at a branch on a date. */
export async function attendanceAt(branch, date) {
  return rest(`staff_attendance?select=staff_id,status,source&branch_slug=eq.${branch}&attendance_date=eq.${date}`)
}

/** Sales at a branch since a time, with the booking they belong to. */
export async function salesAtBranchSince(branch, sinceIso) {
  return rest(`sales?select=id,status,total_minor,booking_id,created_at&branch=eq.${branch}&created_at=gte.${encodeURIComponent(sinceIso)}&order=created_at.asc`)
}

export async function sale(id) {
  const [s] = await rest(`sales?select=*,sale_line_items(*)&id=eq.${id}`)
  return s
}

export async function dailySheetFor(branch, date) {
  const [s] = await rest(`daily_sheets?select=id,status&branch=eq.${branch}&business_date=eq.${date}`)
  return s
}

export async function customerStamps(customerId) {
  const [c] = await rest(`customers?select=loyalty_stamps&id=eq.${customerId}`)
  return c?.loyalty_stamps ?? null
}

export async function assignmentsFor(bookingId) {
  return rest(`queue_assignments?select=*&booking_id=eq.${bookingId}`)
}

export async function compensationSettings() {
  const [row] = await rest('compensation_settings?select=*&id=eq.1')
  return row
}

export async function smsAll(bookingId) {
  return rest(`sms_events?select=id,event_type,status,phone,message,provider,created_at&booking_id=eq.${bookingId}&order=created_at.asc`)
}

export async function handoffsFor(bookingId) {
  return rest(`pos_handoffs?select=status,amount_minor&booking_id=eq.${bookingId}`)
}

/** Queue tickets still open from before `today` (Manila date), with what a status change could reach. */
export async function openTicketsBefore(today) {
  const rows = await rest(`bookings?select=id,branch,status,queue_date,vehicle_plate,customer_id,visit_group_id,cancellation_reason&is_archived=eq.false&status=in.(waiting,in_progress,final_checking,for_payment,redo)&queue_date=lt.${today}&order=queue_date.asc`)
  for (const b of rows) {
    const [c] = b.customer_id ? await rest(`customers?select=notify_sms&id=eq.${b.customer_id}`) : []
    b.customer_sms_on = Boolean(c?.notify_sms)
    b.customer_has_login = b.customer_id ? await hasLogin(b.customer_id) : false
  }
  return rows
}

/** Audit log rows written since an ISO time, oldest first. */
export async function auditSince(since) {
  return rest(`audit_logs?select=*&created_at=gte.${encodeURIComponent(since)}&order=created_at.asc`)
}

/** Every inbox (bell + push source) row whose tag starts with `prefix`, e.g. `ops-booking-<id>-` (D-109 journey). */
export async function inboxByTagPrefix(prefix) {
  return rest(`user_notifications?select=id,user_id,kind,title,body,url,tag,created_at&tag=like.${encodeURIComponent(`${prefix}*`)}&order=created_at.asc`)
}

/** Active staff with their branch assignments: who the app should notify. */
export async function activeStaff() {
  const [rows, assigns] = await Promise.all([
    rest('staff_profiles?select=id,role,branch_slug,permission_grants,is_active,is_archived,full_name&is_active=eq.true'),
    rest('staff_branch_assignments?select=staff_id,branch_slug'),
  ])
  return rows.filter((p) => !p.is_archived).map((p) => ({ ...p, branch_slugs: assigns.filter((a) => a.staff_id === p.id).map((a) => a.branch_slug) }))
}

/** Sale void requests for one sale (D-036). */
export async function voidRequestsFor(saleId) {
  return rest(`sale_void_requests?select=*&sale_id=eq.${saleId}&order=requested_at.asc`)
}

/** A Daily Sheet with its lines (read-only). */
export async function sheetWithLines(branch, date) {
  const [s] = await rest(`daily_sheets?select=*&branch=eq.${branch}&business_date=eq.${date}`)
  if (!s) return undefined
  return { ...s, lines: await rest(`daily_sheet_lines?select=*&sheet_id=eq.${s.id}&order=sort.asc`) }
}

/** Expenses a sheet's lines posted to the books when it was approved; `void` ones are the reopened ones. */
export async function postedExpenses(lineIds) {
  if (!lineIds.length) return []
  return rest(`expenses?select=id,title,total_minor,status,branch,daily_sheet_line_id,created_at&daily_sheet_line_id=in.(${lineIds.join(',')})`)
}

/** The Finance roll-ups for one branch and day: sales summary and profit-and-loss rows. */
export async function financeDay(branch, date) {
  const [sales] = await rest(`daily_sales_summary?select=*&branch=eq.${branch}&sale_date=eq.${date}`)
  const pl = await rest(`finance_daily_pl?select=*&branch=eq.${branch}&period_date=eq.${date}`)
  return { sales, pl }
}

/** The map pin of a branch (the geofence centre) and its radius in metres. */
export async function branchPin(slug) {
  const [b] = await rest(`branches?select=latitude,longitude,geofence_radius_m,is_active&slug=eq.${slug}`)
  return b
}

/** The open POS hand-off of a booking (its id is what complete_pos_sale locks). */
export async function openHandoffId(bookingId) {
  const [h] = await rest(`pos_handoffs?select=id,status,amount_minor&booking_id=eq.${bookingId}&status=neq.cancelled&order=created_at.desc&limit=1`)
  return h
}
