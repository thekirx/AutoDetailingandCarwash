/**
 * Daily-ops events the client can't target itself: the server loads the record, checks the caller,
 * and derives recipients (assigned crew, payees, requester, SA/ASA finance) from the DB.
 */
import { canEditQueueOperations } from '../src/auth/permissions.js'
import { canEditDailySheet, canReviewDailySheet } from '../src/lib/dailySheet.js'
import { applyTemplateText } from '../src/lib/notificationTemplates.js'
import { NOTIFY_EVENTS, branchLabel } from '../src/lib/notifyRouting.js'
import { hydrateBookingForNotify } from './notifyBooking.mjs'
import { loadTemplateMap, templateEnabled } from './notificationTemplatesDb.mjs'
import { notifyRecipients, resolveStaffRecipients } from './webPush.mjs'

export const OPS_EVENTS = ['crew_assigned', 'sheet_submitted', 'sheet_reviewed', 'cash_advance_submitted', 'cash_advance_approved', 'attendance_location_alert', 'sale_void_requested', 'sale_void_decided']

/** Replayed calls for old records are ignored. */
const FRESH_MS = 10 * 60_000
const fresh = (iso) => Boolean(iso) && Date.now() - Date.parse(iso) < FRESH_MS
const pesos = (minor) => `₱${Math.round((Number(minor) || 0) / 100).toLocaleString('en-PH')}`

function opsTemplateKey(event) {
  return event === 'complaint' ? 'ops.complaint' : `ops.${event}`
}

function opsEventVars(c = {}) {
  return {
    name: c.name || c.submitter || c.employee || c.staff || 'Team',
    plate: c.plate || 'vehicle',
    service: c.service || 'service',
    branch: c.branchName || c.branch || 'Hakum',
    when: c.businessDate || 'Today',
    code: c.code || '',
  }
}

export function buildOpsEventCopy(event, c = {}, tpl = null) {
  let base = null
  switch (event) {
    case 'crew_assigned':
      base = {
        kind: 'crew_assigned',
        title: 'New car assigned',
        body: `${c.queueNumber ? `Q${c.queueNumber} · ` : ''}${c.plate || 'Vehicle'} · ${c.service || 'service'} @ ${c.branchName || 'Hakum'}`,
        tag: `crew-${c.bookingId}`,
      }
      break
    case 'sheet_submitted': {
      const off = Number(c.overShortMinor) || 0
      base = {
        kind: 'sheet_submitted',
        title: `Daily sheet to approve · ${c.branchName || 'branch'}`,
        body: `${c.submitter || 'Branch admin'} submitted ${c.businessDate || 'today'} · net ${pesos(c.netProfitMinor)}${off ? ` · drawer ${off > 0 ? 'over' : 'short'} ${pesos(Math.abs(off))}` : ''}. Approve or return in Finance.`,
        tag: `sheet-submitted-${c.sheetId}`,
      }
      break
    }
    case 'sheet_reviewed':
      base = {
        kind: 'sheet_reviewed',
        title: `Daily sheet ${c.approved ? 'approved' : 'returned'} · ${c.branchName || 'branch'}`,
        body: c.approved
          ? `${c.businessDate || 'Today'}: approved — release pay to the crew.`
          : `${c.businessDate || 'Today'}: ${c.note || 'please fix and submit again'}`,
        tag: `sheet-reviewed-${c.sheetId}`,
      }
      break
    case 'cash_advance_submitted':
      base = {
        kind: 'cash_advance_submitted',
        title: 'Cash advance request',
        body: `${c.employee || 'Employee'} · ${pesos(c.amountMinor)} @ ${c.branchName || 'branch'}. Waiting for approval before any cash leaves the drawer.`,
        tag: `ca-req-${c.submissionId}`,
      }
      break
    case 'cash_advance_approved':
      base = {
        kind: 'cash_advance_approved',
        title: 'Cash advance approved',
        body: `${c.employee || 'Employee'} · ${pesos(c.amountMinor)} @ ${c.branchName || 'branch'}. Code ${c.code}. Type it on the Daily Sheet to give the cash.`,
        tag: `ca-ok-${c.submissionId}`,
      }
      break
    case 'attendance_location_alert':
      base = {
        kind: 'attendance_location_alert',
        title: `Time-in blocked · ${c.branchName || 'branch'}`,
        body: `${c.staff || 'A team member'} tried to time in with a faked or tampered location. Review it on Attendance.`,
        tag: `geo-alert-${c.alertId}`,
      }
      break
    // Same words and tag as the bell request_sale_void / decide_sale_void wrote, so the phone and the bell match.
    case 'sale_void_requested':
      base = {
        kind: 'system',
        title: 'A Branch Admin asked to void a sale',
        body: [c.branchName || 'branch', pesos(c.amountMinor), c.reason].filter(Boolean).join(' · '),
        tag: `sale-void-${c.requestId}`,
      }
      break
    case 'sale_void_decided':
      base = {
        kind: 'system',
        title: c.approved ? 'Void approved' : 'Void rejected',
        body: String(c.note || '').trim() || c.reason || '',
        tag: `sale-void-${c.requestId}`,
      }
      break
    case 'inquiry':
      base = {
        kind: 'inquiry',
        title: c.kind === 'tint_finder' ? 'New tint booking request' : c.kind === 'complaint' ? 'New customer complaint' : 'New partnership inquiry',
        body: c.kind === 'tint_finder'
          ? `${c.name || 'Customer'} @ ${c.branch || 'Hakum'} · Review in Settings → Tint Finder`
          : c.kind === 'complaint'
          ? `${c.name || 'Customer'} · ${c.category || 'complaint'}${c.branch ? ` @ ${c.branch}` : ''}`
          : `${c.name || 'Someone'} · ${c.city || 'site'}`,
        tag: `inquiry-${c.id}`,
      }
      break
    case 'booking_reschedule':
      base = {
        kind: 'booking_reschedule',
        title: 'Customer wants a new date',
        body: `${c.name || 'A customer'} · ${c.plate || 'vehicle'} asked to reschedule. Call them to confirm a new time.`,
        tag: `reschedule-${c.bookingId}`,
      }
      break
    case 'review': {
      const note = String(c.comment || '').trim()
      base = {
        kind: 'review',
        title: `New review · ${c.rating}★`,
        body: `${c.name || 'Customer'} @ ${c.branchName || 'Hakum'}${note ? ` — "${note.length > 80 ? `${note.slice(0, 80)}…` : note}"` : ''}`,
        tag: `review-${c.id}`,
      }
      break
    }
    default:
      return null
  }
  if (!tpl?.has_override) return base
  const vars = opsEventVars(c)
  return {
    ...base,
    title: applyTemplateText(tpl.title, vars, base.title),
    body: applyTemplateText(tpl.body, vars, base.body),
  }
}

/** Server-side events (inquiry, review): rule from NOTIFY_EVENTS plus branch / ids / excludeId. */
export async function notifyStaffEvent(db, event, ctx, extra = {}) {
  const templates = await loadTemplateMap(db).catch(() => null)
  const tplKey = opsTemplateKey(event)
  if (templates && !templateEnabled(templates, tplKey)) return { skipped: true, reason: 'template_disabled' }
  const copy = buildOpsEventCopy(event, ctx, templates?.[tplKey] || null)
  const recipients = await resolveStaffRecipients(db, { ...NOTIFY_EVENTS[event], ...extra })
  return notifyRecipients(db, recipients, copy)
}

export async function branchName(db, slug) {
  if (!slug) return null
  const { data } = await db.from('branches').select('name').eq('slug', slug).maybeSingle()
  return branchLabel(data?.name, slug)
}

const deny = { status: 403, error: 'Forbidden' }
const gone = { status: 404, error: 'Not found' }

/** Each loader: caller check + DB-derived { rule, ctx }. */
const LOADERS = {
  async crew_assigned(db, id, actor) {
    if (!canEditQueueOperations(actor)) return deny
    const { data: row } = await db.from('bookings').select('id, branch, vehicle_plate, service_id, queue_number').eq('id', id).maybeSingle()
    if (!row) return gone
    const since = new Date(Date.now() - FRESH_MS).toISOString()
    const { data: rows, error } = await db
      .from('queue_assignments')
      .select('staff_id, created_at')
      .eq('booking_id', id)
      .eq('status', 'active')
      .eq('assigned_by', actor.id)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
    if (error) throw error
    const latest = (rows || []).filter((r) => r.created_at === rows[0].created_at)
    const b = await hydrateBookingForNotify(db, row)
    return {
      rule: { ...NOTIFY_EVENTS.crew_assigned, ids: latest.map((r) => r.staff_id), excludeId: actor.id },
      ctx: { bookingId: id, plate: b.vehicle_plate, service: b.service_name, branchName: b.branch_name, queueNumber: b.queue_number },
    }
  },

  async sheet_submitted(db, id, actor) {
    if (!canEditDailySheet(actor)) return deny
    const { data: sheet } = await db.from('daily_sheets').select('id, branch, business_date, status, totals, submitted_by, submitted_at').eq('id', id).maybeSingle()
    if (!sheet) return gone
    if (sheet.submitted_by !== actor.id || sheet.status !== 'submitted' || !fresh(sheet.submitted_at)) return deny
    return {
      rule: { ...NOTIFY_EVENTS.sheet_submitted, urls: [`/operations/finance?tab=sheets&sheet=${id}`], branch: sheet.branch, excludeId: actor.id },
      ctx: {
        sheetId: id,
        branchName: await branchName(db, sheet.branch),
        businessDate: sheet.business_date,
        submitter: actor.full_name,
        netProfitMinor: sheet.totals?.netProfitMinor,
        overShortMinor: sheet.totals?.overShortMinor,
      },
    }
  },

  async sheet_reviewed(db, id, actor) {
    if (!canReviewDailySheet(actor)) return deny
    const { data: sheet } = await db.from('daily_sheets').select('id, branch, business_date, status, review_note, submitted_by, reviewed_by, reviewed_at').eq('id', id).maybeSingle()
    if (!sheet) return gone
    if (!['approved', 'returned'].includes(sheet.status) || sheet.reviewed_by !== actor.id || !fresh(sheet.reviewed_at)) return deny
    return {
      rule: { ...NOTIFY_EVENTS.sheet_reviewed, urls: [`/operations/pos?tab=sheet&date=${sheet.business_date}`], ids: [sheet.submitted_by], excludeId: actor.id },
      ctx: { sheetId: id, approved: sheet.status === 'approved', note: sheet.review_note, branchName: await branchName(db, sheet.branch), businessDate: sheet.business_date },
    }
  },

  async cash_advance_submitted(db, id, actor) {
    const { data: sub } = await db.from('ops_form_submissions').select('id, payload, status, created_by, created_at, ops_forms!inner(kind)').eq('id', id).maybeSingle()
    if (!sub || sub.ops_forms?.kind !== 'cash_advance') return gone
    if (sub.created_by !== actor.id || sub.status !== 'new' || !fresh(sub.created_at)) return deny
    const p = sub.payload || {}
    const branch = String(p.branch || actor.branch_slug || '').toLowerCase() || null
    return {
      rule: { ...NOTIFY_EVENTS.cash_advance_submitted, branch, excludeId: actor.id },
      ctx: { submissionId: id, employee: p.employee_name || actor.full_name, amountMinor: Math.round(Number(p.amount || 0) * 100), branchName: await branchName(db, branch) },
    }
  },

  async cash_advance_approved(db, id, actor) {
    const { data: sub } = await db.from('ops_form_submissions').select('id, payload, status, ops_forms!inner(kind)').eq('id', id).maybeSingle()
    if (!sub || sub.ops_forms?.kind !== 'cash_advance') return gone
    const p = sub.payload || {}
    if (sub.status !== 'resolved' || p.approved_by !== actor.id || !fresh(p.approved_at)) return deny
    const branch = String(p.branch || '').toLowerCase() || null
    return {
      rule: { ...NOTIFY_EVENTS.cash_advance_approved, branch, excludeId: actor.id },
      ctx: {
        submissionId: id,
        employee: p.employee_name,
        amountMinor: Math.round(Number(p.amount || 0) * 100),
        code: p.approval_code,
        branchName: await branchName(db, branch),
      },
    }
  },

  async attendance_location_alert(db, id, actor) {
    const { data: alert } = await db.from('attendance_location_alerts').select('id, staff_id, branch_slug, created_at').eq('id', id).maybeSingle()
    if (!alert) return gone
    if (alert.staff_id !== actor.id || !fresh(alert.created_at)) return deny
    const { data: claimed } = await db
      .from('attendance_location_alerts')
      .update({ pushed_at: new Date().toISOString() })
      .eq('id', id)
      .is('pushed_at', null)
      .select('id')
    if (!claimed?.length) return deny
    return {
      rule: { ...NOTIFY_EVENTS.attendance_location_alert, branch: alert.branch_slug, excludeId: actor.id },
      ctx: { alertId: id, staff: actor.full_name, branchName: await branchName(db, alert.branch_slug) },
      // geo_clock_in already wrote the inbox rows, so this event only pushes.
      inbox: false,
    }
  },
}

/** A void request with its sale's total (D-036). */
async function voidRequest(db, id) {
  const { data } = await db
    .from('sale_void_requests')
    .select('id, sale_id, branch, reason, status, requested_by, requested_at, decided_by, decided_at, decision_note, sales(total_minor)')
    .eq('id', id)
    .maybeSingle()
  return data || null
}

LOADERS.sale_void_requested = async (db, id, actor) => {
  const r = await voidRequest(db, id)
  if (!r) return gone
  if (r.requested_by !== actor.id || r.status !== 'pending' || !fresh(r.requested_at)) return deny
  return {
    rule: { ...NOTIFY_EVENTS.sale_void_requested, excludeId: actor.id },
    ctx: { requestId: r.id, branchName: await branchName(db, r.branch), amountMinor: r.sales?.total_minor, reason: r.reason },
    inbox: false, // request_sale_void already wrote the bell rows
  }
}

LOADERS.sale_void_decided = async (db, id, actor) => {
  const r = await voidRequest(db, id)
  if (!r) return gone
  if (r.decided_by !== actor.id || !['approved', 'rejected'].includes(r.status) || !fresh(r.decided_at)) return deny
  return {
    rule: { ...NOTIFY_EVENTS.sale_void_decided, ids: [r.requested_by], excludeId: actor.id },
    ctx: { requestId: r.id, approved: r.status === 'approved', note: r.decision_note, reason: r.reason },
    inbox: false, // decide_sale_void already wrote the bell row
  }
}

export async function notifyOpsEvent(db, { event, id, actor }) {
  const load = LOADERS[event]
  if (!load) return { status: 400, error: 'Unknown event' }
  const found = await load(db, id, actor)
  if (found.error) return found
  const templates = await loadTemplateMap(db).catch(() => null)
  const tplKey = opsTemplateKey(event)
  if (templates && !templateEnabled(templates, tplKey)) {
    return { skipped: true, reason: 'template_disabled', targets: 0, inbox: { inserted: 0 }, push: { sent: 0 } }
  }
  const copy = buildOpsEventCopy(event, found.ctx, templates?.[tplKey] || null)
  const recipients = await resolveStaffRecipients(db, found.rule)
  return { ...(await notifyRecipients(db, recipients, copy, { inbox: found.inbox !== false })), copy }
}
