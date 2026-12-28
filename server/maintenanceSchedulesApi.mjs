/**
 * Ops API for detailing paint-maintenance schedules on Bookings → Maintenance.
 * GET list · PATCH reschedule/cancel · POST send reminder
 */
import { bearer, json, readJsonBody, setCors } from './httpUtil.mjs'
import {
  BOOKING_PROJECTIONS,
  findLatestBookingByPlates,
  findOpenBookingByPlates,
  insertBookingRecord,
} from './bookingRepo.mjs'
import { sendPaintMaintenanceReminder } from './paintMaintenanceNotify.mjs'
import { notifyBookingStatus } from './notifyBooking.mjs'
import { adminClient as admin } from './supabaseAdmin.mjs'
import { canViewMaintenanceSchedules } from '../src/auth/permissions.js'
import {
  DETAILING_SCHEDULE_TYPES,
  PAINT_MAINTENANCE_PROGRAM,
  MAINTENANCE_VISIT_SLUGS,
  addMonthsDateOnly,
  buildMaintenanceArrivalBooking,
  coatedAtDateOnly,
  normalizeMaintPlate,
  pickMaintenanceVisitService,
  sortMaintenanceSchedules,
} from '../src/lib/paintMaintenance.js'

const WRITE_ROLES = new Set(['BossMich', 'assistant_super_admin', 'sales', 'operations_lead', 'team_lead', 'admin'])
const TYPE_ROLES = new Set(['BossMich', 'assistant_super_admin'])
/** Floor roles that check a due car in at the shop (Sales books remotely via New booking). */
const ARRIVE_ROLES = new Set(['BossMich', 'assistant_super_admin', 'operations_lead', 'team_lead', 'admin'])

const SELECT_COLS =
  'id, vehicle_id, customer_id, booking_id, service_slug, plate_number, plate_normalized, program_key, customer_phone, customer_name, coated_at, last_maintenance_at, next_due_at, branch_slug, status, last_notified_at, notes, created_at, updated_at'

async function loadStaff(db, token) {
  const { data: userData, error: userErr } = await db.auth.getUser(token)
  if (userErr || !userData?.user) return null
  const { data: staff } = await db
    .from('staff_profiles')
    .select('id, role, is_active, branch_slug')
    .eq('id', userData.user.id)
    .eq('is_active', true)
    .eq('is_archived', false)
    .maybeSingle()
  if (!staff) return null

  let branch_slugs = staff.branch_slug ? [staff.branch_slug] : []
  if (staff.role === 'admin') {
    const { data: assigns } = await db
      .from('staff_branch_assignments')
      .select('branch_slug')
      .eq('staff_id', staff.id)
    if (assigns?.length) branch_slugs = assigns.map((a) => a.branch_slug).filter(Boolean)
  }
  return { ...staff, branch_slugs }
}

function canSeeAllBranches(role) {
  return role === 'BossMich' || role === 'assistant_super_admin' || role === 'sales' || role === 'marketing' || role === 'operations_lead'
}

/** TL / Branch Admin check in only at their own branch; SA / ASA / OL at any branch. */
export function canProcessMaintenanceArrival(staff, branch) {
  if (!staff?.role || !ARRIVE_ROLES.has(staff.role) || !branch) return false
  if (canSeeAllBranches(staff.role)) return true
  return (staff.branch_slugs || []).includes(branch)
}

/** Exported for tests; `notify` defaults to the real customer message. */
export async function processArrival(db, staff, row, body, notifyCustomer = notifyBookingStatus) {
  const branch = row.branch_slug || String(body.branch || '').trim() || (staff.branch_slugs?.length === 1 ? staff.branch_slugs[0] : '')
  if (!canProcessMaintenanceArrival(staff, branch)) {
    return { status: 403, body: { error: branch ? 'Outside your branch scope' : 'Pick a branch for this arrival.' } }
  }

  const plates = [...new Set([String(row.plate_number || '').trim().toUpperCase(), row.plate_normalized].filter(Boolean))]
  // Every maintenance-visit service, retired ones included: an open visit on any of them blocks a second.
  const { data: visitServices } = await db
    .from('services')
    .select('id, slug, price_minor, is_active, is_archived, service_size_prices(size_slug, price_minor)')
    .in('slug', MAINTENANCE_VISIT_SLUGS)
  const service = pickMaintenanceVisitService(visitServices)
  const visitServiceIds = (visitServices || []).map((x) => x.id)

  // ponytail: plate match is exact on stored vs normalized spelling; a third spelling ("NKA 9234") slips through.
  if (visitServiceIds.length && plates.length) {
    const { data: open } = await findOpenBookingByPlates(db, { serviceIds: visitServiceIds, plates })
    if (open?.[0]) return { status: 409, body: { error: 'This car is already on the Bookings board.', booking: open[0] } }
  }

  const [{ data: vehicle }, { data: customer }, { data: lastRows }] = await Promise.all([
    row.vehicle_id
      ? db.from('vehicles').select('id, customer_id, plate_number, vehicle_make, vehicle_model, vehicle_type').eq('id', row.vehicle_id).maybeSingle()
      : row.plate_normalized
        ? db.from('vehicles').select('id, customer_id, plate_number, vehicle_make, vehicle_model, vehicle_type').eq('normalized_plate_number', row.plate_normalized).maybeSingle()
        : Promise.resolve({ data: null }),
    row.customer_id
      ? db.from('customers').select('id, full_name, phone').eq('id', row.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    plates.length
      ? findLatestBookingByPlates(db, plates)
      : Promise.resolve({ data: [] }),
  ])

  const built = buildMaintenanceArrivalBooking({
    schedule: row,
    vehicle,
    customer,
    lastBooking: lastRows?.[0] || null,
    service,
    branch,
    staff,
  })
  if (built.error) return { status: 400, body: { error: built.error } }

  const { data: booking, error } = await insertBookingRecord(db, built.row, BOOKING_PROJECTIONS.notifyFull)
  if (error) return { status: 400, body: { error: error.message } }

  let notify = null
  try {
    notify = await notifyCustomer(booking, 'waiting')
  } catch (err) {
    notify = { error: String(err?.message || err) }
  }
  return { status: 200, body: { ok: true, booking: { id: booking.id, status: booking.status, branch: booking.branch }, notify } }
}

/**
 * GET  /api/maintenance-schedules?branch=&status=
 * PATCH body: { id, next_due_at? } | { id, status: 'cancelled'|'scheduled' } | { id, action: 'bump', months? }
 * POST body: { id, force? } — send reminder now
 * POST body: { id, action: 'arrive', branch? } — car is at the shop → Paint Maintenance booking at Vehicle intake
 * PUT body: { types: [{ slug, frequency_months, channel? }] } — SA/ASA type intervals
 */
export async function handleMaintenanceSchedulesRequest(req, res) {
  setCors(res, 'GET, POST, PUT, PATCH, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }

  try {
    const token = bearer(req)
    if (!token) return json(res, 401, { error: 'Unauthorized' })
    const db = admin()
    const staff = await loadStaff(db, token)
    if (!staff || !canViewMaintenanceSchedules(staff)) return json(res, 403, { error: 'Forbidden' })

    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://localhost')
      const branch = url.searchParams.get('branch')
      const status = url.searchParams.get('status')
      let query = db
        .from('vehicle_maintenance_schedules')
        .select(SELECT_COLS)
        .eq('program_key', PAINT_MAINTENANCE_PROGRAM)
        .order('next_due_at', { ascending: true })
        .limit(300)

      if (status === 'active') query = query.in('status', ['scheduled', 'notified'])
      else if (status) query = query.eq('status', status)
      else query = query.in('status', ['scheduled', 'notified'])

      if (branch && branch !== 'all') query = query.eq('branch_slug', branch)
      else if (!canSeeAllBranches(staff.role) && staff.branch_slugs?.length) {
        query = query.in('branch_slug', staff.branch_slugs)
      }

      const { data, error } = await query
      if (error) return json(res, 400, { error: error.message })

      const { data: services } = await db
        .from('services')
        .select('id, slug, name')
        .in(
          'slug',
          DETAILING_SCHEDULE_TYPES.map((t) => t.slug),
        )

      const { data: settings } = await db
        .from('notification_settings')
        .select('id, scope, service_id, branch_slug, channel, frequency_months, enabled, title, message')
        .eq('enabled', true)

      return json(res, 200, {
        schedules: sortMaintenanceSchedules(data || []),
        types: DETAILING_SCHEDULE_TYPES,
        services: services || [],
        settings: settings || [],
        canWrite: WRITE_ROLES.has(staff.role),
        canArrive: ARRIVE_ROLES.has(staff.role),
        canEditTypes: TYPE_ROLES.has(staff.role),
      })
    }

    if (req.method === 'PUT') {
      if (!TYPE_ROLES.has(staff.role)) return json(res, 403, { error: 'Only Super Admin can set type intervals' })
      const body = await readJsonBody(req)
      const types = Array.isArray(body.types) ? body.types : []
      if (!types.length) return json(res, 400, { error: 'types required' })

      const { data: services } = await db.from('services').select('id, slug')
      const bySlug = new Map((services || []).map((s) => [String(s.slug || '').toLowerCase(), s]))
      const rowsToSave = []
      const nowIso = new Date().toISOString()

      for (const row of types) {
        const slug = String(row.slug || '').toLowerCase()
        const meta = DETAILING_SCHEDULE_TYPES.find((t) => t.slug === slug)
        if (!meta) continue
        const svc = bySlug.get(slug)
        if (!svc?.id) continue
        const months = Math.min(24, Math.max(1, Number(row.frequency_months) || meta.defaultMonths))
        const channel = ['push', 'sms', 'both'].includes(row.channel) ? row.channel : 'both'
        rowsToSave.push({
          scope: 'per_service',
          service_id: svc.id,
          branch_slug: null,
          channel,
          frequency_months: months,
          enabled: true,
          title: row.title || null,
          message: row.message || null,
          updated_at: nowIso,
        })
      }

      if (!rowsToSave.length) return json(res, 200, { ok: true, saved: [] })
      const serviceIds = rowsToSave.map((r) => r.service_id)
      await db.from('notification_settings').delete().eq('scope', 'per_service').in('service_id', serviceIds)
      const { data: saved, error } = await db
        .from('notification_settings')
        .insert(rowsToSave)
        .select('id, scope, service_id, frequency_months, channel')
      if (error) return json(res, 400, { error: error.message })

      return json(res, 200, { ok: true, saved: saved || [] })
    }

    if (req.method === 'PATCH') {
      if (!WRITE_ROLES.has(staff.role)) return json(res, 403, { error: 'Forbidden' })
      const body = await readJsonBody(req)
      const id = body.id
      if (!id) return json(res, 400, { error: 'id required' })

      const { data: existing, error: loadErr } = await db
        .from('vehicle_maintenance_schedules')
        .select(SELECT_COLS)
        .eq('id', id)
        .maybeSingle()
      if (loadErr) return json(res, 400, { error: loadErr.message })
      if (!existing) return json(res, 404, { error: 'Schedule not found' })

      if (
        !canSeeAllBranches(staff.role) &&
        existing.branch_slug &&
        staff.branch_slugs?.length &&
        !staff.branch_slugs.includes(existing.branch_slug)
      ) {
        return json(res, 403, { error: 'Outside your branch scope' })
      }

      const patch = { updated_at: new Date().toISOString() }

      if (body.action === 'serviced') {
        const due = String(body.next_due_at || '').slice(0, 10)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return json(res, 400, { error: 'next_due_at must be YYYY-MM-DD' })
        patch.next_due_at = due
        patch.last_maintenance_at = coatedAtDateOnly(new Date())
        patch.status = 'scheduled'
      } else if (body.action === 'bump') {
        const months = Math.min(24, Math.max(1, Number(body.months) || 6))
        const from = coatedAtDateOnly(existing.last_maintenance_at || existing.coated_at || new Date())
        patch.next_due_at = addMonthsDateOnly(from, months)
        patch.status = 'scheduled'
      } else if (body.status === 'cancelled') {
        patch.status = 'cancelled'
        if (body.notes) patch.notes = String(body.notes).slice(0, 500)
      } else if (body.status === 'scheduled') {
        patch.status = 'scheduled'
      }

      if (body.next_due_at) {
        const due = String(body.next_due_at).slice(0, 10)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return json(res, 400, { error: 'next_due_at must be YYYY-MM-DD' })
        patch.next_due_at = due
        if (!body.status) patch.status = 'scheduled'
      }

      if (body.customer_phone != null) patch.customer_phone = String(body.customer_phone).trim() || null
      if (body.customer_name != null) patch.customer_name = String(body.customer_name).trim() || null
      if (body.plate_number != null) {
        patch.plate_number = String(body.plate_number).trim() || null
        patch.plate_normalized = normalizeMaintPlate(body.plate_number)
      }

      const { data: updated, error } = await db
        .from('vehicle_maintenance_schedules')
        .update(patch)
        .eq('id', id)
        .select(SELECT_COLS)
        .maybeSingle()
      if (error) return json(res, 400, { error: error.message })
      return json(res, 200, { ok: true, schedule: updated })
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req)
      const arriving = body.action === 'arrive'
      if (!(arriving ? ARRIVE_ROLES : WRITE_ROLES).has(staff.role)) return json(res, 403, { error: 'Forbidden' })
      const id = body.id
      if (!id) return json(res, 400, { error: 'id required' })

      const { data: row, error: loadErr } = await db
        .from('vehicle_maintenance_schedules')
        .select(SELECT_COLS)
        .eq('id', id)
        .maybeSingle()
      if (loadErr) return json(res, 400, { error: loadErr.message })
      if (!row) return json(res, 404, { error: 'Schedule not found' })

      if (arriving) {
        const out = await processArrival(db, staff, row, body)
        return json(res, out.status, out.body)
      }

      if (
        !canSeeAllBranches(staff.role) &&
        row.branch_slug &&
        staff.branch_slugs?.length &&
        !staff.branch_slugs.includes(row.branch_slug)
      ) {
        return json(res, 403, { error: 'Outside your branch scope' })
      }

      const result = await sendPaintMaintenanceReminder({
        db,
        row,
        force: Boolean(body.force),
        markNotified: true,
      })
      if (!result.ok) return json(res, 400, { error: result.error || 'Send failed', detail: result })
      if (!result.delivered) {
        const smsWhy = result.sms?.providerResponse
        const why = result.reason === 'sms_failed'
          ? `The text could not be sent (${smsWhy || 'SMS provider error'}). Check the phone number, or call the customer.`
          : smsWhy === 'sms_off'
            ? 'The app did not reach the customer, and shop SMS is turned off in Notifications settings.'
            : smsWhy === 'no_phone'
              ? 'The app did not reach the customer, and this car has no phone number. Add the number to send a text.'
              : result.reason === 'muted'
                ? 'The customer turned off app notices and texts. Call them instead.'
                : 'The reminder could not be delivered.'
        return json(res, 409, { error: `Not sent. ${why}`, notify: result })
      }
      return json(res, 200, { ok: true, notify: result })
    }

    return json(res, 405, { error: 'Method not allowed' })
  } catch (err) {
    console.error('[maintenance-schedules]', err)
    return json(res, 500, { error: String(err?.message || err) })
  }
}
