import {
  ROLES,
  QUEUE_EDITOR_ROLES as PERM_QUEUE_EDITOR_ROLES,
  QUEUE_VIEWER_ROLES as PERM_QUEUE_VIEWER_ROLES,
  canEditQueueOperations as permCanEditQueue,
  canMarkFailedQa,
  canOverrideQueueStatus,
  canSeeAllBranches,
  canSeeForPaymentLane,
  canViewQueueOperations as permCanViewQueue,
  canViewRedoLane,
  getBranchScopeList,
} from '../auth/permissions.js'
import {
  formatQueueNumberForKind as formatQueueNumber,
  serviceKindFromPayCategory,
} from '../lib/serviceKinds.js'
import { DETAILING_BOARD_STATUSES, nextDetailingBoardStatus } from '../lib/detailingBoardStatuses.js'

export { formatQueueNumber }
export { getBranchScopeList }

export const ACTIVE_QUEUE_STATUSES = ['waiting', 'in_progress', 'final_checking']
/** Ops board includes redo (owner-visible QC fail lane). Public queue stays on ACTIVE only. */
export const OPS_BOARD_STATUSES = [...ACTIVE_QUEUE_STATUSES, 'redo']
export const WORKFLOW_STATUSES = [...ACTIVE_QUEUE_STATUSES, 'for_payment', 'redo']
export const REDO_FROM_STATUSES = ['in_progress', 'final_checking', 'for_payment']
// Branch slugs are validated against public.branches at runtime — no static list.
/** DB CHECK allowlist for bookings.vehicle_type. Prefer pricing slugs; legacy body styles still accepted. */
export const VALID_VEHICLE_TYPES = [
  'small',
  'medium',
  'large',
  'extra_large',
  'sedan',
  'suv',
  'pickup',
  'van',
  'motorcycle',
  'other',
]
export const BOSS_MICH_ROLE = ROLES.SUPER_ADMIN
export const QUEUE_EDITOR_ROLES = PERM_QUEUE_EDITOR_ROLES
export const QUEUE_VIEWER_ROLES = PERM_QUEUE_VIEWER_ROLES
export const QUEUE_PERMISSION_ERROR = 'You do not have permission to edit queue operations. Only the assigned Team Lead or BossMich can perform this action.'
export const MISSING_QUEUE_COLUMNS_ERROR = 'Queue database columns are not fully migrated. Ask Super Admin to apply the latest Supabase migration, then reload the app.'
export const MISSING_QUEUE_PROFILE_ERROR = 'Your user profile is missing. Ask Super Admin to create or sync your profile before sending to payment.'
export const MISSING_STAFF_ATTENDANCE_ERROR = 'Staff attendance is not fully migrated yet. Ask Super Admin to apply the staff attendance Supabase migration.'
export const DEFAULT_TIMING_WARNINGS = { enabled: true, min_seconds_in_progress: 120 }

/** Sentinel for fail-closed branch filters (matches applyBranchScope empty-list behavior). */
export const NO_BRANCH_SCOPE = '__none__'

export const STATUS_LABELS = {
  waiting: 'Waiting',
  in_progress: 'In Progress',
  final_checking: 'Final Checking',
  for_releasing: 'For Releasing',
  for_payment: 'For Payment',
  redo: 'Failed QA',
  completed: 'Completed',
  cancelled: 'Cancelled',
  pending: 'Pending',
  confirmed: 'Confirmed',
}

/** Compact lane / chip labels for dense one-screen boards. */
export const STATUS_SHORT_LABELS = {
  waiting: 'Waiting',
  in_progress: 'In progress',
  final_checking: 'Final check',
  for_releasing: 'Releasing',
  for_payment: 'Payment',
  redo: 'Failed QA',
  completed: 'Done',
  cancelled: 'Cancelled',
  pending: 'Pending',
  confirmed: 'Confirmed',
}

export function statusShortLabel(status) {
  const key = String(status || '')
  return STATUS_SHORT_LABELS[key] || STATUS_LABELS[key] || key
}

/** Customer-facing visit stepper labels (keep simple; ops board uses STATUS_LABELS). */
export const CUSTOMER_VISIT_LABELS = {
  waiting: 'Waiting',
  in_progress: 'In Progress',
  final_checking: 'Final Checking',
  for_payment: 'For Payment',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const DASHBOARD_DATE_PRESETS = [
  { key: 'today', label: 'Today', months: 0 },
  { key: 'week', label: 'This week', months: null },
  { key: 'month', label: 'This month', months: null },
  { key: '3mo', label: '3 months', months: 3 },
  { key: '6mo', label: '6 months', months: 6 },
  { key: 'custom', label: 'Custom', months: null },
]

/** Queue / Queue View date axis — daily default only on those surfaces (not Bookings). */
export const QUEUE_DATE_PRESETS = [
  { key: 'today', label: 'Today', dailyDefault: true },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'This week' },
  { key: 'all', label: 'All dates' },
  { key: 'custom', label: 'Custom' },
]

export const DURATION_FILTERS = [
  { key: 'all', label: 'Any duration' },
  { key: 'under_30', label: 'Under 30m', maxExclusive: 30 },
  { key: '30_60', label: '30-60m', minInclusive: 30, maxExclusive: 60 },
  { key: '60_120', label: '1-2h', minInclusive: 60, maxExclusive: 120 },
  { key: 'over_120', label: 'Over 2h', minInclusive: 120 },
]

/** Public/form appointment statuses — Bookings board for TL (no floor queueing). */
export const FORM_BOOKING_STATUSES = ['pending', 'confirmed']

export const CANCEL_REASON_PRESETS = [
  "Customer can't wait any longer",
  "Customer doesn't want the service anymore",
  'Customer needs to be somewhere',
  'Others',
]

export const CANCELABLE_STATUSES = [
  'pending',
  'confirmed',
  'waiting',
  'in_progress',
  'final_checking',
  'for_releasing',
  // D-067: a redo with nobody clocked in must not be stuck; the database allows redo -> cancelled.
  'redo',
]

export const VISIT_PROGRESS_STEPS = ['waiting', 'in_progress', 'final_checking', 'for_payment']

/** Same-day services / packages — bay wash pipeline. */
export const WASH_VISIT_STEPS = [
  { key: 'waiting', label: 'Queued' },
  { key: 'in_progress', label: 'Washing' },
  { key: 'final_checking', label: 'Checking' },
  { key: 'for_payment', label: 'Payment' },
]

/** Multi-day detailing — bookings board pipeline, not the wash bay. */
export const DETAILING_VISIT_STEPS = [
  { key: 'pending', label: 'Booked' },
  { key: 'waiting', label: 'Intake' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'final_checking', label: 'Checking' },
  { key: 'for_payment', label: 'Payment' },
]

function visitStepsForKind(kind) {
  return String(kind || '') === 'detailing' ? DETAILING_VISIT_STEPS : WASH_VISIT_STEPS
}

function visitStepIndex(status, steps) {
  const normalized = String(status || 'waiting').toLowerCase()
  if (normalized === 'completed') return steps.length
  if (normalized === 'cancelled') return 0
  if (normalized === 'confirmed') {
    const booked = steps.findIndex((s) => s.key === 'pending' || s.key === 'confirmed')
    return booked >= 0 ? booked : 0
  }
  const key = normalized === 'for_releasing' ? 'for_payment' : normalized
  const idx = steps.findIndex((s) => s.key === key)
  return idx >= 0 ? idx : 0
}

/**
 * Customer-facing visit stepper from bookings.status.
 * `kind` is `detailing` vs same-day service/package — the pipelines stay separate.
 */
export function buildVisitProgress(status, kind = 'service') {
  const normalized = String(status || 'waiting').toLowerCase()
  const steps = visitStepsForKind(kind)
  const currentIndex = visitStepIndex(normalized, steps)
  const current = steps[Math.min(currentIndex, steps.length - 1)]
  return {
    kind: String(kind || '') === 'detailing' ? 'detailing' : 'service',
    steps,
    currentIndex,
    label:
      normalized === 'completed'
        ? CUSTOMER_VISIT_LABELS.completed
        : current?.label || CUSTOMER_VISIT_LABELS[normalized] || STATUS_LABELS[normalized] || normalized,
    isComplete: normalized === 'completed',
  }
}

const ACTIVE_SET = new Set(ACTIVE_QUEUE_STATUSES)

export function isActiveQueueStatus(status) {
  return ACTIVE_SET.has(status)
}

/**
 * Staff ids busy right now: on an open ticket of today. A ticket left open on an earlier day (never closed) does
 * not keep its crew busy forever; one with no queue date still counts, since its day is unknown.
 * @param {{ staff_id: string, booking_status: string, queue_date?: string|null }[]} rows
 */
/**
 * The bookings update for a queue status move. In progress, for payment and completed get their time from the
 * database (trg_handle_queue_timestamps, server clock), never the device: a device clock ahead of the server made
 * the crew finish time earlier than its start and blocked Send to payment (D-064).
 */
export function queueStatusPatch(ticket, nextStatus, { now = new Date().toISOString(), profileId = null } = {}) {
  const patch = { status: nextStatus }
  if (nextStatus === 'waiting') patch.waiting_at = now
  if (nextStatus === 'final_checking') {
    patch.final_checking_at = now
    if (profileId) patch.final_checked_by = profileId
  }
  if (nextStatus === 'redo') {
    patch.redo_at = now
    if (profileId) patch.redo_by = profileId
  }
  return patch
}

/** Who an assignment row is about, for the crew history: a name, never a raw id (D-069). */
export function assignmentPersonLabel(assignment, staffById = new Map()) {
  return staffById.get(assignment?.staff_id)?.full_name || assignment?.staff_name || 'A crew member'
}

/** True unless the row's ticket is from another day (a missing queue date counts as today). */
export function isOnTodaysTicket(row, today = '') {
  return !row?.queue_date || String(row.queue_date).slice(0, 10) === today
}

export function busyStaffIdsToday(rows = [], today = '') {
  return new Set(
    (rows || [])
      .filter((row) => isActiveQueueStatus(row.booking_status) && isOnTodaysTicket(row, today))
      .map((row) => row.staff_id),
  )
}

export function isOpsBoardStatus(status) {
  return OPS_BOARD_STATUSES.includes(status)
}

/**
 * Board columns for this profile.
 * TL: active lanes only (never For Payment — legacy port rule).
 * Branch Admin / SA / ASA: + For Payment. SA / ASA: + Redo.
 * Detailing family also shows confirmed (Assigned to Branch from Bookings).
 */
export function getOpsBoardStatuses(profile, { family } = {}) {
  const lanes = [...ACTIVE_QUEUE_STATUSES]
  if (canSeeForPaymentLane(profile)) lanes.push('for_payment')
  if (canViewRedoLane(profile)) lanes.push('redo')
  if (String(family || '').toLowerCase() === 'detailing') {
    const detailing = ['confirmed', ...lanes.filter((s) => s !== 'confirmed')]
    return [...new Set(detailing)]
  }
  return lanes
}

/**
 * Allowed direct status updates via updateTicketStatus (not redo RPC / POS complete).
 * for_payment is Admin/POS via sendTicketToPayment — never a TL transition.
 */
export const QUEUE_STATUS_TRANSITIONS = {
  pending: ['confirmed', 'waiting', 'cancelled'],
  confirmed: ['waiting', 'cancelled'],
  waiting: ['in_progress', 'cancelled'],
  in_progress: ['final_checking', 'cancelled'],
  // Closing a ticket goes through payment; Mark Redo uses markTicketRedo.
  final_checking: ['cancelled'],
  // Retired lane: legacy rows can be cancelled or sent to POS via sendTicketToPayment.
  for_releasing: ['cancelled'],
  for_payment: [],
  redo: ['in_progress', 'final_checking', 'cancelled'],
  completed: [],
  cancelled: [],
}

export function canTransitionQueueStatus(fromStatus, toStatus) {
  const from = String(fromStatus || '')
  const to = String(toStatus || '')
  return (QUEUE_STATUS_TRANSITIONS[from] || []).includes(to)
}

export function canCancelQueueStatus(status) {
  return CANCELABLE_STATUSES.includes(String(status || ''))
}

export function isFormBookingStatus(status) {
  return FORM_BOOKING_STATUSES.includes(String(status || ''))
}

/** Sales / Marketing / SA / ASA / OL see full Detailing pipeline. Detailer & TL see assigned jobs (confirmed onward). */
export function getBookingBoardStatuses(profile) {
  const detailing = DETAILING_BOARD_STATUSES.map((s) => s.id)
  if (profile?.role === ROLES.SALES || profile?.role === ROLES.MARKETING) {
    return [...detailing, 'cancelled']
  }
  if (profile?.role === ROLES.DETAILER) {
    return [...detailing.filter((s) => s !== 'pending'), 'cancelled']
  }
  // TL uses Queue for status — defensive form/detailing list if called.
  if (profile?.role === ROLES.TEAM_LEAD) {
    return detailing.filter((s) => s !== 'pending')
  }
  return [...detailing, 'cancelled']
}

export function validateCancellationReason(reason) {
  const text = String(reason || '').trim()
  if (text.length < 3) return { ok: false, error: 'Cancel reason must be at least 3 characters.' }
  if (text.length > 500) return { ok: false, error: 'Cancel reason must be 500 characters or fewer.' }
  return { ok: true, reason: text }
}

export function matchesTicketSearch(ticket, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  if (!ticket) return false
  const hay = [
    ticket.vehicle_plate,
    ticket.vehicle_make,
    ticket.vehicle_model,
    ticket.service_name,
    ticket.customer_name,
    ticket.customer_phone,
    ticket.status,
    ticket.service_pay_category,
    ...(ticket.service_names || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return hay.includes(q)
}

export function ticketElapsedMinutes(ticket, nowMs = Date.now()) {
  if (!ticket?.created_at) return null
  const start = new Date(ticket.created_at).getTime()
  if (!Number.isFinite(start)) return null
  const endCandidates = [
    ticket.completed_at,
    ticket.cancelled_at,
    ticket.actual_end,
    ticket.final_checking_at,
  ]
    .map((iso) => (iso ? new Date(iso).getTime() : NaN))
    .filter(Number.isFinite)
  const end = endCandidates.length ? Math.min(...endCandidates) : nowMs
  if (end < start) return 0
  return Math.max(0, Math.round((end - start) / 60_000))
}

/** Minutes spent in a lane before leaving it (or still there). */
const STATUS_ENTERED_AT = {
  waiting: 'waiting_at',
  in_progress: 'in_progress_at',
  final_checking: 'final_checking_at',
  for_payment: 'for_payment_at',
}

const STATUS_LEFT_AT = {
  waiting: ['in_progress_at', 'final_checking_at', 'for_payment_at', 'completed_at', 'cancelled_at', 'redo_at'],
  in_progress: ['final_checking_at', 'for_payment_at', 'completed_at', 'cancelled_at', 'redo_at'],
  final_checking: ['for_payment_at', 'completed_at', 'cancelled_at', 'redo_at', 'in_progress_at'],
  for_payment: ['completed_at', 'cancelled_at', 'redo_at'],
}

export function statusDwellMinutes(ticket, status, nowMs = Date.now()) {
  const key = String(status || '')
  const enterField = STATUS_ENTERED_AT[key]
  if (!enterField || !ticket) return null
  const startIso = ticket[enterField] || (key === 'waiting' ? ticket.created_at : null)
  if (!startIso) return null
  const start = new Date(startIso).getTime()
  if (!Number.isFinite(start)) return null
  const leaveFields = STATUS_LEFT_AT[key] || []
  const ends = leaveFields
    .map((f) => (ticket[f] ? new Date(ticket[f]).getTime() : NaN))
    .filter((t) => Number.isFinite(t) && t >= start)
  const end = ends.length ? Math.min(...ends) : nowMs
  return Math.max(0, Math.round((end - start) / 60_000))
}

/** Average dwell minutes per lane across tickets (excludes completed-only lanes). */
export function averageDwellByStatus(tickets = [], nowMs = Date.now()) {
  const lanes = ['waiting', 'in_progress', 'final_checking', 'for_payment']
  const out = {}
  for (const lane of lanes) {
    const vals = (tickets || [])
      .map((t) => statusDwellMinutes(t, lane, nowMs))
      .filter((n) => n != null && Number.isFinite(n))
    out[lane] = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
  }
  return out
}

/** FIFO: oldest waiting_at (else created_at), then lower queue_number. */
export function sortTicketsFifo(tickets = []) {
  return [...(tickets || [])].sort((a, b) => {
    const aT = new Date(a.waiting_at || a.created_at || 0).getTime()
    const bT = new Date(b.waiting_at || b.created_at || 0).getTime()
    if (aT !== bT) return aT - bT
    const aQ = Number(a.queue_number) || 0
    const bQ = Number(b.queue_number) || 0
    return aQ - bQ
  })
}

/** Booking id of the next FIFO car in waiting (or first active lane). */
export function fifoNextTicketId(tickets = []) {
  const waiting = sortTicketsFifo((tickets || []).filter((t) => String(t.status) === 'waiting'))
  if (waiting[0]?.booking_id) return waiting[0].booking_id
  const active = sortTicketsFifo(
    (tickets || []).filter((t) => ['waiting', 'in_progress', 'final_checking'].includes(String(t.status))),
  )
  return active[0]?.booking_id || null
}

export function matchesDurationFilter(minutes, filterKey) {
  const key = String(filterKey || 'all')
  if (key === 'all' || minutes == null) return key === 'all' ? true : false
  const rule = DURATION_FILTERS.find((row) => row.key === key)
  if (!rule) return true
  if (rule.minInclusive != null && minutes < rule.minInclusive) return false
  if (rule.maxExclusive != null && minutes >= rule.maxExclusive) return false
  return true
}

/**
 * Admin override lane targets (mirrors admin_override_queue_status RPC):
 * any open ticket can be pulled back to waiting / in progress / final checking.
 * Leaving for_payment cancels its pending handoff server-side (never deleted).
 */
export const ADMIN_OVERRIDE_TARGET_STATUSES = ['waiting', 'in_progress', 'final_checking']
const ADMIN_OVERRIDE_FROM_STATUSES = new Set([...ACTIVE_QUEUE_STATUSES, 'for_payment', 'redo'])

export function getAdminOverrideTargets(status) {
  const s = String(status || '')
  if (!ADMIN_OVERRIDE_FROM_STATUSES.has(s)) return []
  // Only back to an earlier lane: moving a car forward is the Team Lead's job.
  const at = ADMIN_OVERRIDE_TARGET_STATUSES.indexOf(s)
  if (at === -1) return [...ADMIN_OVERRIDE_TARGET_STATUSES]
  return ADMIN_OVERRIDE_TARGET_STATUSES.slice(0, at)
}

/**
 * Which TL/editor ticket buttons are enabled for the current status.
 * @param {string} status
 * @param {{ canManageQueue?: boolean, canViewRedoLane?: boolean, canPushToPayment?: boolean, canFailQa?: boolean }} caps
 */
export function getQueueTicketActionFlags(
  status,
  {
    canManageQueue = false,
    canViewRedoLane: seeRedo = false,
    canPushToPayment = false,
    canFailQa = false,
    hasAssignedCrew = true,
  } = {},
) {
  const s = String(status || '')
  const edit = Boolean(canManageQueue)
  const crewReady = Boolean(hasAssignedCrew)
  return {
    canStart: edit && (s === 'waiting' || (seeRedo && s === 'redo')),
    canFinalCheck: edit && crewReady && (s === 'in_progress' || (seeRedo && s === 'redo')),
    /** Team Lead only: a car that passed final check goes on to payment (POS). */
    canSendToPayment: edit && crewReady && Boolean(canPushToPayment) && s === 'final_checking',
    canMarkRedo: edit && (seeRedo || Boolean(canFailQa)) && REDO_FROM_STATUSES.includes(s),
    /** TL + SA + ASA: send wash/pkg back from final_checking via redo path. */
    canMarkFailedQa: edit && Boolean(canFailQa) && s === 'final_checking',
    canCancel: edit && canCancelQueueStatus(s),
  }
}

/** On-site for crew assign: timed-in present or late (not absent). */
export function isAssignableAttendanceStatus(status) {
  return status === 'present' || status === 'late'
}

/** Categories that can start without crew. Mirrors public.queue_crew_exempt() in the database. */
export const CREW_EXEMPT_PAY_CATEGORIES = Object.freeze(['ppf', 'detailing'])

/** Mirrors the DB trigger rule: same-day wash, add-on, general, and package require present crew. */
export function queueTriggerRequiresPresentCrew(payCategory) {
  const clean = String(payCategory || '').trim().toLowerCase()
  return !CREW_EXEMPT_PAY_CATEGORIES.includes(clean)
}

/**
 * D-134: who counts as this ticket's crew. Crew who are still working, and crew who tapped
 * Mark done this round (the database then sets them to `released` with completed_at).
 * Crew swapped out before finishing do not count, and after a redo only crew added
 * since then count.
 */
export function ticketHasCrew({ assignments = [], ticket = {} } = {}) {
  const redoAt = ticket?.redo_at ? Date.parse(ticket.redo_at) : null
  return assignments.some((assignment) => {
    if (assignment.status === 'active') return true
    if (!assignment.completed_at) return false
    if (redoAt == null) return true
    const createdAt = Date.parse(assignment.created_at)
    return Number.isFinite(createdAt) && createdAt >= redoAt
  })
}

/** Crew gate used by every Start action. Detailing and PPF can start without crew. */
export function crewRequiredForPayCategory(payCategory) {
  return queueTriggerRequiresPresentCrew(payCategory)
}

/** One primary next step for mobile booking cards (avoids six outline buttons). */
export function getBookingPrimaryNextStatus(status, { canSeePayment = true, canCheckIn = true, detailingPipeline = false } = {}) {
  const s = String(status || '')
  if (detailingPipeline) {
    if (s === 'confirmed' && !canCheckIn) return null
    if (s === 'for_payment') return null // POS completes a paid ticket
    return nextDetailingBoardStatus(s)
  }
  if (s === 'pending') return 'confirmed'
  if (s === 'confirmed') return canCheckIn ? 'waiting' : null
  if (s === 'waiting' || s === 'redo') return 'in_progress'
  if (s === 'in_progress') return 'final_checking'
  if (s === 'final_checking' && canSeePayment) return 'for_payment'
  return null
}

export const BOOKING_PRIMARY_ACTION_LABELS = {
  confirmed: 'Assign to branch',
  waiting: 'Start intake',
  in_progress: 'Start work',
  final_checking: 'Mark final checking',
  completed: 'Mark completed',
  for_payment: 'Send to payment',
}

/** Valid ?lane= values for Floor → Queue deep links (board statuses only). */
export function parseQueueLaneParam(value) {
  const lane = String(value || '').trim().toLowerCase()
  if (OPS_BOARD_STATUSES.includes(lane) || lane === 'for_payment') return lane
  if (lane === 'all' || lane === 'total') return null
  return null
}

/** Build /operations/queue href with optional lane + branch filters. */
export function operationsQueueHref({ lane, branch } = {}) {
  const params = new URLSearchParams()
  const parsedLane = parseQueueLaneParam(lane)
  if (parsedLane) params.set('lane', parsedLane)
  const branchSlug = String(branch || '').trim()
  if (branchSlug && branchSlug !== 'all') params.set('branch', branchSlug)
  const qs = params.toString()
  return qs ? `/operations/queue?${qs}` : '/operations/queue'
}

export function getQueueCounts(rows = [], { includeRedo = true, statuses = null } = {}) {
  const counts = { waiting: 0, in_progress: 0, final_checking: 0, for_payment: 0, redo: 0, total: 0 }
  const allowed = statuses || (includeRedo ? OPS_BOARD_STATUSES : ACTIVE_QUEUE_STATUSES)

  for (const row of rows) {
    if (!allowed.includes(row.status)) continue
    if (counts[row.status] == null) counts[row.status] = 0
    counts[row.status] += 1
    counts.total += 1
  }

  return counts
}

/** Collapse multi-service visit_group into one board card. */
export function groupVisitTickets(rows = []) {
  const byKey = new Map()
  const groupByBookingId = new Map()
  for (const row of rows) {
    const bookingKey = row.booking_id == null ? null : String(row.booking_id)
    const key = (bookingKey && groupByBookingId.get(bookingKey)) || row.visit_group_id || bookingKey
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, {
        ...row,
        linked_booking_ids: [row.booking_id],
        service_names: [row.service_name].filter(Boolean),
        service_notes: [{ booking_id: row.booking_id, service_name: row.service_name, notes: row.notes ?? null }],
        final_price_minor: Number(row.final_price_minor || 0),
      })
      if (bookingKey) groupByBookingId.set(bookingKey, key)
      continue
    }
    const crewNames = new Set(
      [...String(existing.assigned_staff_name || '').split(','), ...String(row.assigned_staff_name || '').split(',')]
        .map((name) => name.trim())
        .filter(Boolean),
    )
    existing.assigned_staff_name = [...crewNames].join(', ')
    if (bookingKey && groupByBookingId.has(bookingKey)) continue

    if (bookingKey) groupByBookingId.set(bookingKey, key)
    existing.linked_booking_ids.push(row.booking_id)
    existing.service_notes.push({ booking_id: row.booking_id, service_name: row.service_name, notes: row.notes ?? null })
    if (row.service_name) existing.service_names.push(row.service_name)
    existing.final_price_minor += Number(row.final_price_minor || 0)
    existing.service_name = existing.service_names.join(' + ')
  }
  return [...byKey.values()]
}

export function resolveBranchFilter(profile, uiFilter = 'all') {
  const list = getBranchScopeList(profile)
  if (list === null) {
    if (!uiFilter || uiFilter === 'all') return null
    return uiFilter
  }
  // Fail-closed: scoped role with zero assignments must not widen to "all branches"
  if (!list.length) return NO_BRANCH_SCOPE
  if (uiFilter && uiFilter !== 'all' && list.includes(uiFilter)) return uiFilter
  if (list.length === 1) return list[0]
  return list
}

/** Branches the profile may pick in write forms (expense, booking, POS). */
export function filterBranchesForProfile(branches = [], profile) {
  const list = getBranchScopeList(profile)
  if (list === null) return branches || []
  if (!list.length) return []
  const allowed = new Set(list)
  return (branches || []).filter((b) => allowed.has(b.slug))
}

/**
 * Default branch for attendance / forms.
 * Never fall through to the first company-wide branch when the profile is scoped.
 */
export function pickDefaultBranchSlug(profile, branches = []) {
  const list = getBranchScopeList(profile)
  if (list === null) return branches[0]?.slug || profile?.branch_slug || ''
  if (list.length) return list[0]
  return profile?.branch_slug || ''
}

/** People directory: keep rows that touch the actor's branch scope (fail-closed when empty). */
export function filterPeopleForProfile(people = [], profile) {
  const list = getBranchScopeList(profile)
  if (list === null) return people || []
  if (!list.length) return []
  const allowed = new Set(list)
  return (people || []).filter((p) => {
    const slugs = Array.isArray(p.branch_slugs) && p.branch_slugs.length
      ? p.branch_slugs
      : p.branch_slug
        ? [p.branch_slug]
        : []
    return slugs.some((s) => allowed.has(s))
  })
}

/** Sum daily_sales_summary rows (already branch-scoped by the query). */
export function aggregateDailySalesSummary(rows = []) {
  let total_sales_minor = 0
  let cash_sales_minor = 0
  let online_sales_minor = 0
  let paid_count = 0
  for (const row of rows) {
    total_sales_minor += Number(row.total_sales_minor || 0)
    cash_sales_minor += Number(row.cash_sales_minor || 0)
    online_sales_minor += Number(row.online_sales_minor || 0)
    paid_count += Number(row.paid_count || 0)
  }
  return {
    total_sales_minor,
    cash_sales_minor,
    online_sales_minor,
    paid_count,
    average_ticket_minor: paid_count > 0 ? Math.round(total_sales_minor / paid_count) : 0,
  }
}

export function getDashboardDateRange(preset, customStart, customEnd, now = new Date()) {
  const parseLocalDay = (value, endOfDay = false) => {
    const [y, m, d] = String(value).split('-').map(Number)
    if (!y || !m || !d) return null
    return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d, 0, 0, 0, 0)
  }
  if (preset === 'all' || preset === 'any') {
    return { start: null, end: null }
  }
  if (preset === 'custom' && customStart && customEnd) {
    const start = parseLocalDay(customStart)
    const endCustom = parseLocalDay(customEnd, true)
    if (start && endCustom) return { start, end: endCustom }
  }
  if (preset === 'today' || preset === 'day') {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    const end = new Date(now)
    end.setHours(23, 59, 59, 999)
    return { start, end }
  }
  if (preset === 'upcoming') {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    const end = new Date(now)
    end.setMonth(end.getMonth() + 12)
    end.setHours(23, 59, 59, 999)
    return { start, end }
  }
  if (preset === 'week') {
    const start = new Date(now)
    const day = start.getDay()
    const mondayOffset = day === 0 ? -6 : 1 - day
    start.setDate(start.getDate() + mondayOffset)
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    end.setHours(23, 59, 59, 999)
    return { start, end }
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
    return { start, end }
  }
  if (preset === 'year') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0)
    const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999)
    return { start, end }
  }
  const months = preset === '6mo' ? 6 : 3
  const start = new Date(now)
  start.setMonth(start.getMonth() - months)
  start.setHours(0, 0, 0, 0)
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  return { start, end }
}

/**
 * Smart booking search — name, phone, plate, make/model, branch, status, service.
 */
export function matchesBookingSmartSearch(booking, query, branchNameBySlug = {}) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  const statusLabel = String(
    booking?.status_label ||
      booking?.status ||
      '',
  ).toLowerCase()
  const hay = [
    booking?.customer_name,
    booking?.customer_phone,
    booking?.vehicle_plate,
    booking?.vehicle_make,
    booking?.vehicle_model,
    booking?.branch,
    branchNameBySlug[booking?.branch],
    booking?.status,
    statusLabel,
    booking?.services?.name,
    booking?.service_name,
    booking?.notes,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return hay.includes(q)
}

export function isSuspiciousTiming(ticket, thresholds = DEFAULT_TIMING_WARNINGS) {
  if (!thresholds?.enabled) return false
  const minSec = Number(thresholds.min_seconds_in_progress)
  if (!Number.isFinite(minSec) || minSec <= 0) return false
  const start = ticket?.in_progress_at ? new Date(ticket.in_progress_at).getTime() : NaN
  const end = ticket?.final_checking_at ? new Date(ticket.final_checking_at).getTime() : NaN
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return false
  return (end - start) / 1000 < minSec
}

export function queueByBranchCounts(rows = []) {
  const out = {}
  for (const row of rows) {
    const key = row.branch || 'unknown'
    if (!out[key]) out[key] = { waiting: 0, in_progress: 0, final_checking: 0, for_payment: 0, redo: 0, total: 0 }
    if (out[key][row.status] != null) out[key][row.status] += 1
    if (isOpsBoardStatus(row.status)) out[key].total += 1
  }
  return out
}

export function validateCrewUsername(value) {
  const username = String(value || '').trim().toLowerCase()
  if (!username || username.length < 3) throw new Error('Username is required (min 3 characters).')
  if (!/^[a-z0-9._-]+$/.test(username)) throw new Error('Username may only use letters, numbers, dots, underscores, or hyphens.')
  return username
}

export function buildPublicQueueModel(rows = [], branch) {
  const safeRows = rows
    .filter((row) => (!branch || row.branch === branch) && isActiveQueueStatus(row.status))
    .map((row) => ({
      queueNumber: formatQueueNumber(row.queue_number, row.service_pay_category),
      status: row.status,
    }))

  const groups = Object.fromEntries(ACTIVE_QUEUE_STATUSES.map((status) => [status, []]))
  for (const row of safeRows) groups[row.status].push(row)

  return {
    counts: getQueueCounts(safeRows),
    groups,
  }
}

/** Shop TV kiosk model: plate + service kind/name (no phone / name). */
export function buildPublicFloorModel(rows = [], branch) {
  const safeRows = rows
    .filter((row) => (!branch || row.branch === branch) && isActiveQueueStatus(row.status))
    .map((row) => {
      const kind = serviceKindFromPayCategory(row.service_pay_category)
      return {
        queueNumber: formatQueueNumber(row.queue_number, row.service_pay_category),
        status: row.status,
        plate: String(row.vehicle_plate || '').trim().toUpperCase() || '-',
        serviceName: row.service_name || 'Service',
        kind,
        kindLabel: kind === 'detailing' ? 'Detailing' : kind === 'package' ? 'Package' : 'Service',
      }
    })

  const groups = Object.fromEntries(ACTIVE_QUEUE_STATUSES.map((status) => [status, []]))
  for (const row of safeRows) groups[row.status].push(row)

  return {
    counts: getQueueCounts(safeRows),
    groups,
    rows: safeRows,
  }
}

/** Customer-facing shop TV: three lanes. Wash QC and detailing release map into these. */
export const TV_BOARD_LANES = Object.freeze([
  { id: 'waiting', label: 'Waiting in queue', tone: 'wait' },
  { id: 'in_progress', label: 'In progress', tone: 'work' },
  { id: 'for_payment', label: 'Ready for payment', tone: 'pay' },
])

export function mapBookingStatusToTvLane(status) {
  const key = String(status || '')
  if (key === 'waiting') return 'waiting'
  if (key === 'in_progress' || key === 'final_checking') return 'in_progress'
  if (key === 'for_payment' || key === 'for_releasing') return 'for_payment'
  return null
}

export function tvBoardDensity(maxLaneCount) {
  const n = Number(maxLaneCount) || 0
  if (n <= 4) return 1
  if (n <= 7) return 2
  if (n <= 12) return 3
  if (n <= 18) return 4
  return 5
}

export function formatTvClock(date, timeZone = 'Asia/Manila') {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone }).format(d)
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone }).format(d)
  const time = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone,
  }).format(d)
  return `${weekday}, ${monthDay} | ${time}`
}

export function formatTvVehicleLine(row = {}) {
  const car = [row.vehicle_make, row.vehicle_model].filter(Boolean).join(' ').trim()
  const size = String(row.vehicle_type || '')
    .replaceAll('_', ' ')
    .trim()
  if (car && size) return `${car} · ${size}`
  return car || size || ''
}

export function tvCrewLabel(raw) {
  const parts = Array.isArray(raw)
    ? raw
    : String(raw || '')
        .split(',')
        .map((n) => n.trim())
  return parts.filter(Boolean).join('  ')
}

export function tvIsMotorcycle(row = {}) {
  const blob = `${row.vehicle_type || ''} ${row.vehicle_make || ''} ${row.vehicle_model || ''}`.toLowerCase()
  return blob.includes('motor') || blob.includes('bike') || blob.includes('scooter')
}

function tvKindLabel(kind) {
  if (kind === 'detailing') return 'Detailing'
  if (kind === 'package') return 'Package'
  return 'Service'
}

/** Shop TV board: grouped cars, blended wash/detailing statuses, no PII. */
export function buildPublicTvBoardModel(rows = [], branch) {
  const lanes = Object.fromEntries(TV_BOARD_LANES.map((lane) => [lane.id, []]))
  const grouped = new Map()

  for (const row of rows) {
    if (branch && row.branch && row.branch !== branch) continue
    const lane = mapBookingStatusToTvLane(row.status)
    if (!lane) continue
    const plate = String(row.vehicle_plate || '').trim().toUpperCase() || '—'
    const visit = row.visit_group_id || row.booking_id || `${plate}|${lane}|${row.queue_number || ''}`
    const key = `${lane}:${visit}`
    const kind = serviceKindFromPayCategory(row.service_pay_category)
    const serviceName = row.service_name || tvKindLabel(kind)
    const crew = tvCrewLabel(row.crew_names)
    const existing = grouped.get(key)
    const queueSort = Number(row.queue_number) || 0
    if (!existing) {
      grouped.set(key, {
        id: String(row.booking_id || key),
        lane,
        plate,
        vehicleLine: formatTvVehicleLine(row),
        isMotorcycle: tvIsMotorcycle(row),
        services: [serviceName],
        kind,
        kindLabel: tvKindLabel(kind),
        crew,
        queueNumber: formatQueueNumber(row.queue_number, row.service_pay_category),
        queueSort,
      })
      continue
    }
    if (serviceName && !existing.services.includes(serviceName)) existing.services.push(serviceName)
    if (crew) {
      const names = new Set([...existing.crew.split(/\s{2,}/), ...crew.split(/\s{2,}/)].filter(Boolean))
      existing.crew = [...names].join('  ')
    }
    if (tvIsMotorcycle(row)) existing.isMotorcycle = true
    if (queueSort && (!existing.queueSort || queueSort < existing.queueSort)) existing.queueSort = queueSort
  }

  for (const card of grouped.values()) lanes[card.lane].push(card)
  for (const lane of TV_BOARD_LANES) {
    lanes[lane.id].sort((a, b) => (a.queueSort || 0) - (b.queueSort || 0) || a.plate.localeCompare(b.plate))
  }

  const counts = {
    waiting: lanes.waiting.length,
    in_progress: lanes.in_progress.length,
    for_payment: lanes.for_payment.length,
  }
  counts.total = counts.waiting + counts.in_progress + counts.for_payment
  const density = tvBoardDensity(Math.max(counts.waiting, counts.in_progress, counts.for_payment))

  return { lanes, counts, density }
}

export function normalizeAssignmentStatus(status) {
  if (status === 'released' || status === 'cancelled') return status
  if (status === 'completed') return 'released'
  return 'active'
}

export function isStaffAssignmentBusy(assignment) {
  return normalizeAssignmentStatus(assignment?.status) === 'active' && isOpsBoardStatus(assignment?.booking_status)
}

export function normalizePlate(value = '') {
  // NFKC first: full-width letters and digits from some phone keyboards (ＤＢ４１３５) become DB4135 (D-009).
  return String(value ?? '').normalize('NFKC').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * The unfinished same-day ticket already holding this car at this branch, or null.
 * Lines of the same visit (matching visitGroupId) and detailing jobs do not count.
 */
export function findOpenTicketForPlate(rows, { plate, branch, visitGroupId = null } = {}) {
  const target = normalizePlate(plate || '')
  if (!target || !Array.isArray(rows)) return null
  return (
    rows.find((row) => {
      if (!row || row.is_archived) return false
      if (normalizePlate(row.vehicle_plate || '') !== target) return false
      if (branch && row.branch !== branch) return false
      if (!WORKFLOW_STATUSES.includes(row.status)) return false
      const category = String(row.services?.pay_category || '').toLowerCase()
      if (category === 'detailing') return false
      if (visitGroupId && row.visit_group_id === visitGroupId) return false
      return true
    }) || null
  )
}

export function duplicateOpenTicketMessage(ticket) {
  const plate = ticket?.vehicle_plate || 'This car'
  const status = STATUS_LABELS[ticket?.status] || 'In queue'
  const number = ticket?.queue_number != null ? `queue #${ticket.queue_number}, ${status}` : status
  return `${plate} already has an open ticket (${number}). Open it and use Add service instead of creating another one.`
}

export function normalizeVehicleType(value) {
  if (!value) return 'medium'
  const normalized = value.trim().toLowerCase().replace(/\s+/g, '_')
  if (normalized === 'pick-up') return 'pickup'
  if (normalized === 'motorbike') return 'motorcycle'
  if (normalized === 'xl' || normalized === 'extra-large') return 'extra_large'
  // Allow vehicle_sizes.slug values (small/medium/large/extra_large + legacy body styles)
  if (/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/.test(normalized)) return normalized.replace(/-/g, '_')
  return 'medium'
}

export function hasValidTeamLeadBranch(profile) {
  if (profile?.role !== 'team_lead' && profile?.role !== 'sales') return true
  const list = getBranchScopeList(profile)
  if (Array.isArray(list) && list.length > 0) return true
  return Boolean(profile.branch_slug)
}

export function requiresTeamLeadBranchSetup(profile) {
  return (
    profile?.role === 'team_lead' &&
    !hasValidTeamLeadBranch(profile)
  )
}

export function getBranchScope(profile) {
  // null = all branches. Single slug when one assigned; array when Admin multi-branch (callers use resolveBranchFilter).
  if (!profile || canSeeAllBranches(profile)) return null
  const list = getBranchScopeList(profile)
  if (Array.isArray(list) && list.length === 1) return list[0]
  if (Array.isArray(list) && list.length > 1) return list[0] // legacy single-slug callers
  if (Array.isArray(list) && list.length === 0) return NO_BRANCH_SCOPE
  return profile.branch_slug || NO_BRANCH_SCOPE
}

export function getBranchScopeFilter(profile) {
  if (!profile || canSeeAllBranches(profile)) return null
  const list = getBranchScopeList(profile)
  if (Array.isArray(list) && list.length) return list.length === 1 ? list[0] : list
  return profile.branch_slug || NO_BRANCH_SCOPE
}

export function canEditQueueOperations(profile) {
  return permCanEditQueue(profile)
}

export function canViewQueueOperations(profile) {
  return permCanViewQueue(profile)
}

export { canMarkFailedQa, canOverrideQueueStatus, canSeeForPaymentLane, canViewRedoLane }

export function canOverrideQueueBranches(profile) {
  return canSeeAllBranches(profile)
}

export function parsePesoInputToMinor(value) {
  const normalized = String(value ?? '').replace(/,/g, '').trim()
  if (!normalized) throw new Error('Price is required.')

  const amount = Number(normalized)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Price must be a positive number.')
  }

  return Math.round(amount * 100)
}

export function formatQueueActionError(error) {
  const message = error?.message || String(error || '')

  if (
    message.includes('staff_attendance')
    || message.includes('staff_profiles_id_fkey')
    || message.includes('bookings_assigned_staff_id_fkey')
    || (message.includes('is_archived') && message.includes('staff_profiles'))
    || (message.includes('row-level security') && message.includes('staff_profiles'))
    || message.includes('null value in column "id"')
    || (message.includes('schema cache') && message.includes('attendance'))
  ) {
    return new Error(MISSING_STAFF_ATTENDANCE_ERROR)
  }

  if (message.includes('schema cache') && message.includes('bookings')) {
    return new Error(MISSING_QUEUE_COLUMNS_ERROR)
  }

  if (message.includes('transactions_recorded_by_fkey') || message.includes('Your account profile is not fully set up')) {
    return new Error(MISSING_QUEUE_PROFILE_ERROR)
  }

  return error instanceof Error ? error : new Error(message || 'Queue action failed. Please try again.')
}

export function getCrewAttendanceModel({ staffPool = [], attendance = [], busyStaff = [] } = {}) {
  const activeStaff = staffPool
    .filter((member) => (member.role === 'staff' || member.role === 'detailer') && member.is_active !== false && member.is_archived !== true)
    .sort((left, right) => String(left.full_name || '').localeCompare(String(right.full_name || '')))
  const activeStaffIds = new Set(activeStaff.map((m) => m.id))
  const attendanceByStaffId = new Map(attendance.map((row) => [row.staff_id, row]))
  // On-site for bay work: timed-in present or late (matches assignable floor crew only).
  const onSiteIds = new Set(
    attendance
      .filter((row) => activeStaffIds.has(row.staff_id) && (row.status === 'present' || row.status === 'late'))
      .map((row) => row.staff_id),
  )
  const markedAbsentIds = new Set(
    attendance.filter((row) => activeStaffIds.has(row.staff_id) && row.status === 'absent').map((row) => row.staff_id),
  )
  const activeBusy = busyStaff.filter((row) => activeStaffIds.has(row.staff_id) && onSiteIds.has(row.staff_id) && isActiveQueueStatus(row.booking_status))
  const busyIds = new Set(activeBusy.map((row) => row.staff_id))
  const availableStaff = activeStaff
    .filter((member) => onSiteIds.has(member.id) && !busyIds.has(member.id))
    .map((member) => ({
      staff_id: member.id,
      full_name: member.full_name,
      role: member.role,
      branch_slug: member.branch_slug,
      phone: member.phone,
    }))
  const absentStaff = activeStaff
    .filter((member) => markedAbsentIds.has(member.id) || !onSiteIds.has(member.id))
    .map((member) => ({
      staff_id: member.id,
      full_name: member.full_name,
      role: member.role,
      branch_slug: member.branch_slug,
      phone: member.phone,
      attendance_status: attendanceByStaffId.get(member.id)?.status || 'not_checked_in',
    }))

  return {
    staffPool: activeStaff.map((member) => ({
      ...member,
      attendance: attendanceByStaffId.get(member.id) || null,
      is_present_today: onSiteIds.has(member.id),
      is_busy_today: busyIds.has(member.id),
    })),
    availableStaff,
    busyStaff: activeBusy,
    absentStaff,
    presentCount: onSiteIds.size,
    availableCount: availableStaff.length,
    absentCount: absentStaff.length,
    onBayCount: busyIds.size,
  }
}

export function getPlateLookupStatus(plateNumber, hasMatch) {
  if (!plateNumber?.trim()) return ''
  return hasMatch
    ? 'Existing customer found'
    : 'No record found. This will be added as a new customer/vehicle record.'
}

/** F3: Team Leader New Car intake omits Vehicle Year; other roles keep optional Year. */
export function showVehicleYearInQueueIntake(profile) {
  const effective = String(profile?.temp_role || profile?.role || '').trim()
  return effective !== 'team_lead'
}

/** Vehicle label for queue tickets: "Year Make Model", with the year hidden from Team Leads. */
export function formatQueueVehicleLabel(ticket, profile) {
  const year = showVehicleYearInQueueIntake(profile) ? ticket?.vehicle_year : null
  return [year, ticket?.vehicle_make, ticket?.vehicle_model].filter(Boolean).join(' ')
}

/** F4: Existing active queue tickets open in a guided 3-step wizard inside the modal. */
export function shouldUseQueueTicketWizard({ variant = 'page', finished = false } = {}) {
  return variant === 'modal' && !finished
}

export function getQueueTicketWizardSteps({ showEditActions = false, finished = false } = {}) {
  const steps = [
    { key: 'details', label: 'Details & Crew', title: 'Ticket details, services & crew' },
    { key: 'notes', label: 'Notes', title: 'Customer notes & voucher' },
  ]
  if (showEditActions && !finished) {
    steps.push({ key: 'actions', label: 'Actions', title: 'Status & next step' })
  }
  return steps
}

/** F7: Crew reassignment works across open floor statuses including returned final_checking and redo. */
export function canAssignCrewAtStatus(status) {
  return ['waiting', 'in_progress', 'final_checking', 'redo'].includes(String(status || ''))
}

/** Only waiting auto-promotes to in_progress on Save crew; final_checking & redo keep their lane. */
export function shouldAutoStartOnCrewAssign(status) {
  return String(status || '') === 'waiting'
}

/** Returned POS tickets in final_checking can be resent directly to POS without re-entering In Progress. */
export function canResendReturnedTicketDirectly(status, { canManageQueue = false, canPushToPayment = false } = {}) {
  return Boolean(canManageQueue && canPushToPayment && String(status || '') === 'final_checking')
}

/** Day-scoped temp role (e.g. crew → team_lead). Re-export for queue/clock callers. */
export { resolveEffectiveRole } from '../lib/ownerRevisionsPhase7.js'
