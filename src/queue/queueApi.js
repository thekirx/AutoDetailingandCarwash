import { isBirthdayToday } from '../lib/birthdayPerk'
import { attendanceRoleHeadcount } from '../lib/attendanceInsights'
import { supabase } from '../lib/supabase'
import { getAccessTokenFresh } from '../lib/authToken'
import { notifyOpsEvent } from '../lib/opsEventNotify'
import { syncPaymentHandoffIfNeeded } from './paymentSync'
import { averageWaitingStats } from './daylightPresentation'
import { filterTicketsByFamily, QUEUE_FAMILY_WASH } from '../lib/queueFamilies'
import {
  aggregateDailySalesSummary,
  canCancelQueueStatus,
  canTransitionQueueStatus,
  crewRequiredForPayCategory,
  DEFAULT_TIMING_WARNINGS,
  duplicateOpenTicketMessage,
  findOpenTicketForPlate,
  WORKFLOW_STATUSES,
  getAdminOverrideTargets,
  getOpsBoardStatuses,
  isActiveQueueStatus,
  REDO_FROM_STATUSES,
  STATUS_LABELS,
  formatQueueActionError,
  getBranchScope,
  getBranchScopeFilter,
  getCrewAttendanceModel,
  MISSING_QUEUE_PROFILE_ERROR,
  NO_BRANCH_SCOPE,
  normalizePlate,
  normalizeVehicleType,
  parsePesoInputToMinor,
  requiresTeamLeadBranchSetup,
  resolveBranchFilter,
  shouldAutoStartOnCrewAssign,
  validateCancellationReason,
  validateCrewUsername,
} from './queueLogic'
import { writeAudit } from '../lib/audit'
import { aggregateBestSellers, collectInChunks, collectPaged } from '../lib/crmInsights'
import { mergeTimelineFailedQa, splitFloorBoardLanes, sumFloorLaneCounts } from '../lib/floorBoardLanes'
import {
  aggregateCarSizePerSale,
  aggregateChemicalUsageByWeek,
  chemicalUsageNeedsStub,
  saleLinesFromBookingServices,
} from '../lib/ownerRevisionsPhase7'
import { resolveServicePriceMinor, splitVisitTotalMinor } from '../lib/servicePricing'
import { createTtlCache } from '../lib/coalesceReload'
import { getLocalCalendarDate } from '../lib/localCalendarDate'
import { isBookingBoardService, isSameDayQueueKind, isTicketOnTodayFloor } from '../lib/serviceKinds'
import { aggregateSalesFinancials, saleMoneySelect } from '../lib/paymentMethods'
import { buildAdminRoster } from '../lib/floorBoardRoster'
import {
  aggregateByService,
  averageCycleMinutes,
  failedQaCount,
  finishedForAverage,
  uniqueBookingsById,
} from '../lib/kpiPart8'
import {
  resolveQueueCustomerDisplayName,
  validateQueueTicketIdentity,
} from '../lib/queueCustomerName'
import { isValidCustomerPlate } from '../lib/customerAuth'
import { plateSuggestPrefix, PLATE_SUGGEST_LIMIT, rankPlateSuggestions } from '../lib/plateSuggest'
import { isFinishedTicket, ROLES } from '../auth/permissions'

const timingWarningsCache = createTtlCache(120_000)
const CREW_OBSERVER_STAFF_SELECT = 'id, full_name, role, branch_slug, is_active'

export const QUEUE_BOARD_SELECT = `
  booking_id,
  branch,
  queue_number,
  queue_date,
  status,
  customer_id,
  vehicle_id,
  customer_name,
  customer_phone,
  customer_email,
  vehicle_plate,
  vehicle_make,
  vehicle_model,
  vehicle_year,
  vehicle_type,
  service_id,
  service_name,
  service_duration_minutes,
  service_sla_minutes,
  base_price_minor,
  final_price_minor,
  assigned_staff_id,
  assigned_staff_name,
  scheduled_start,
  scheduled_end,
  estimated_start,
  estimated_end,
  actual_start,
  actual_end,
  created_at,
  notes,
  visit_group_id,
  waiting_at,
  in_progress_at,
  final_checking_at,
  for_payment_at,
  completed_at,
  cancelled_at,
  redo_at,
  redo_reason,
  service_pay_category
`

function getTodayDate() {
  return getLocalCalendarDate()
}

export function formatMoney(minor) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format((minor || 0) / 100)
}

function scopedQuery(query, branchScope) {
  if (!branchScope) return query
  if (Array.isArray(branchScope)) return query.in('branch', branchScope)
  return query.eq('branch', branchScope)
}

function scopedStaffQuery(query, branchScope) {
  if (!branchScope) return query
  if (Array.isArray(branchScope)) return query.in('branch_slug', branchScope)
  return query.eq('branch_slug', branchScope)
}

async function collectScoped(buildQuery, pageSize = 1000) {
  return collectPaged(async (from, to) => {
    const { data, error } = await buildQuery().range(from, to)
    if (error) throw error
    return data || []
  }, pageSize)
}

export async function getCurrentProfile({ required = true } = {}) {
  const { data: userResult, error: userError } = await supabase.auth.getUser()
  if (userError) throw formatQueueActionError(userError)

  const user = userResult?.user
  if (!user) {
    if (!required) return null
    throw new Error('You must be logged in to perform this queue action.')
  }

  // staff_profiles is source of truth for ops users (ponytail: do not require dual customers row)
  const { data: staffProfile, error: staffError } = await supabase
    .from('staff_profiles')
    .select('id, full_name, role, branch_slug, phone, is_active')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (staffError) {
    console.error('Unable to load staff profile', staffError)
    throw formatQueueActionError(staffError)
  }
  if (staffProfile) {
    return {
      id: staffProfile.id,
      full_name: staffProfile.full_name,
      email: user.email,
      phone: staffProfile.phone,
      role: staffProfile.role,
      branch_slug: staffProfile.branch_slug,
      source: 'staff_profiles',
    }
  }

  const { data, error } = await supabase
    .from('customers')
    .select('id, full_name, email, phone, role, is_archived')
    .eq('id', user.id)
    .eq('is_archived', false)
    .maybeSingle()

  if (error) {
    console.error('Unable to load current queue profile', error)
    throw formatQueueActionError(error)
  }
  if (!data && required) throw new Error(MISSING_QUEUE_PROFILE_ERROR)
  return data ? { ...data, branch_slug: null, source: 'customers' } : null
}

const WAIT_SELECT = 'booking_id, visit_group_id, status, waiting_at, created_at, in_progress_at, service_pay_category'

/**
 * Carwash rows for Average Waiting Time: every car waiting now, plus every car started
 * today, even if it's already finished. Queue and Floor Insight both read this.
 */
async function fetchWaitRows(branchScope) {
  const startOfToday = new Date(`${getTodayDate()}T00:00:00+08:00`).toISOString()
  const rows = await collectScoped(() =>
    scopedQuery(
      supabase
        .from('operations_queue_board')
        .select(WAIT_SELECT)
        .or(`status.eq.waiting,in_progress_at.gte."${startOfToday}"`)
        .order('booking_id'),
      branchScope,
    ),
  )
  return filterTicketsByFamily(rows, QUEUE_FAMILY_WASH)
}

/**
 * Roles that cannot read staff_profiles get no assigned_staff_name from the board view.
 * Fill it from staff_display_names, which returns names only. A failed lookup leaves the rows as they are.
 */
async function fillAssignedStaffNames(rows) {
  const missing = (rows || []).filter((row) => row.assigned_staff_id && !row.assigned_staff_name)
  if (!missing.length) return rows
  const { data, error } = await supabase.rpc('staff_display_names', {
    p_ids: [...new Set(missing.map((row) => row.assigned_staff_id))],
  })
  if (error) console.warn('Crew names unavailable', error)
  const nameById = new Map((data || []).map((person) => [person.id, person.full_name]))
  for (const row of missing) row.assigned_staff_name = nameById.get(row.assigned_staff_id) || row.assigned_staff_name
  return rows
}

export async function fetchOperationsSnapshot(profile, { branchFilter = 'all', family = 'wash' } = {}) {
  if (requiresTeamLeadBranchSetup(profile)) {
    return { queue: [], activeQueue: [], waitRows: [], staffPool: [], availableStaff: [], busyStaff: [], events: [], handoffs: [], timingWarnings: DEFAULT_TIMING_WARNINGS }
  }

  const branchScope = resolveBranchFilter(profile, branchFilter)
  const isCrewObserver = profile?.role === 'staff'
  // Active floor only — keeps TL/ASA snapshot payloads small under concurrent load.
  // Lanes are role-aware: TL never fetches for_payment; payment-capable viewers do.
  // Detailing family includes confirmed (Assigned to Branch from Bookings).
  const boardStatuses = getOpsBoardStatuses(profile, { family })
  const queueQuery = scopedQuery(
    supabase.from('operations_queue_board').select(QUEUE_BOARD_SELECT).in('status', boardStatuses),
    branchScope,
  )
  const staffPoolQuery = scopedStaffQuery(
    supabase
      .from('staff_profiles')
      .select(isCrewObserver ? CREW_OBSERVER_STAFF_SELECT : 'id, full_name, role, branch_slug, phone, is_active, username, login_email')
      .eq('role', 'staff')
      .eq('is_active', true),
    branchScope,
  )
  let attendanceQuery = supabase
    .from('staff_attendance')
    .select('id, staff_id, branch_slug, attendance_date, status, checked_in_at, checked_out_at')
    .eq('attendance_date', getTodayDate())
  attendanceQuery = scopedStaffQuery(attendanceQuery, branchScope)
  let busyQuery = supabase
    .from('busy_staff_view')
    .select('staff_id, full_name, branch_slug, booking_id, queue_number, booking_status, assigned_at')
  busyQuery = scopedStaffQuery(busyQuery, branchScope)
  const emptyResult = () => Promise.resolve({ data: [], error: null })
  const eventsQuery = isCrewObserver
    ? null
    : scopedQuery(supabase.from('queue_events').select('id, booking_id, branch, old_status, new_status, notes, created_at'), branchScope)
  const handoffsQuery = isCrewObserver
    ? null
    : scopedQuery(supabase.from('pos_handoffs').select('id, booking_id, branch, amount_minor, status, handed_off_at'), branchScope)

  const cachedTiming = timingWarningsCache.get()
  const settingsQuery = cachedTiming
    ? Promise.resolve({ data: { value: cachedTiming }, error: null })
    : supabase.from('app_settings').select('value').eq('key', 'queue_timing_warnings').maybeSingle()

  let allStaffHeadcountQuery = scopedStaffQuery(
    supabase
      .from('staff_profiles')
      .select('id, full_name, role, branch_slug, is_active')
      .in('role', ['staff', 'team_lead', 'admin'])
      .eq('is_active', true),
    branchScope,
  )

  const [queue, staffPool, attendance, busyStaff, events, handoffs, settings, allStaffRes, waitRows] = await Promise.all([
    queueQuery.order('created_at', { ascending: false }).limit(250),
    staffPoolQuery.order('full_name'),
    attendanceQuery,
    busyQuery.order('assigned_at', { ascending: false }).limit(200),
    eventsQuery ? eventsQuery.order('created_at', { ascending: false }).limit(40) : emptyResult(),
    handoffsQuery ? handoffsQuery.order('handed_off_at', { ascending: false }).limit(40) : emptyResult(),
    settingsQuery,
    allStaffHeadcountQuery.order('full_name'),
    fetchWaitRows(branchScope),
  ])

  const attendanceRows = attendance.error ? [] : attendance.data || []
  if (attendance.error) console.warn('Staff attendance unavailable; apply staff attendance migration to enable daily attendance.', attendance.error)
  const error = queue.error || staffPool.error || busyStaff.error || events.error || handoffs.error
  if (error) throw error
  const crewModel = getCrewAttendanceModel({
    staffPool: staffPool.data || [],
    attendance: attendanceRows,
    busyStaff: busyStaff.data || [],
  })

  const timingValue = settings.data?.value && typeof settings.data.value === 'object' ? settings.data.value : null
  if (timingValue && !cachedTiming) timingWarningsCache.set(timingValue)

  const timingWarnings = {
    ...DEFAULT_TIMING_WARNINGS,
    ...(timingValue || cachedTiming || {}),
  }

  const today = getTodayDate()
  const queueRows = await fillAssignedStaffNames(queue.data || [])
  const birthdayIds = [...new Set(queueRows.map((ticket) => ticket.customer_id).filter(Boolean))].slice(0, 200)
  if (birthdayIds.length) {
    const births = await supabase.from('customers').select('id, date_of_birth').in('id', birthdayIds)
    const todayIds = new Set(
      (births.data || []).filter((row) => isBirthdayToday(row.date_of_birth)).map((row) => row.id),
    )
    for (const ticket of queueRows) ticket.birthdayToday = todayIds.has(ticket.customer_id)
  }
  // Open jobs stay on the floor until POS completes — services, packages, detailing alike.
  const activeQueue = queueRows.filter(
    (ticket) => boardStatuses.includes(ticket.status) && isTicketOnTodayFloor(ticket, today),
  )

  const roleHeadcount = attendanceRoleHeadcount(
    allStaffRes?.data || staffPool.data || [],
    attendanceRows,
    today,
  )

  return {
    queue: queueRows,
    activeQueue,
    waitRows,
    staffPool: crewModel.staffPool,
    availableStaff: crewModel.availableStaff,
    busyStaff: crewModel.busyStaff,
    absentStaff: crewModel.absentStaff || [],
    presentCount: crewModel.presentCount || 0,
    availableCount: crewModel.availableCount ?? (crewModel.availableStaff?.length || 0),
    absentCount: crewModel.absentCount ?? 0,
    onBayCount: crewModel.onBayCount ?? (crewModel.busyStaff?.length || 0),
    roleHeadcount,
    events: events.data || [],
    handoffs: handoffs.data || [],
    timingWarnings,
  }
}

/**
 * Team Lead Queue Manager day board: active floor lanes + same-day completed/cancelled
 * for status tiles, peso totals, and plate history (legacy QueueList port, cars only).
 */
export async function fetchTeamLeadDayBoard(profile, { branchFilter = 'all', day = null, family = 'wash' } = {}) {
  const snapshot = await fetchOperationsSnapshot(profile, { branchFilter, family })
  const dayKey = day || getTodayDate()
  if (requiresTeamLeadBranchSetup(profile)) {
    return { ...snapshot, dayTickets: [], completedTotalMinor: 0 }
  }

  const branchScope = resolveBranchFilter(profile, branchFilter)
  let dayTickets = []
  try {
    dayTickets = await collectScoped(() =>
      scopedQuery(
        supabase
          .from('operations_queue_board')
          .select(QUEUE_BOARD_SELECT)
          .in('status', ['completed', 'cancelled'])
          .eq('queue_date', dayKey)
          .order('created_at', { ascending: false }),
        branchScope,
      ),
    )
    await fillAssignedStaffNames(dayTickets)
  } catch (error) {
    throw formatQueueActionError(error)
  }
  const completedTotalMinor = dayTickets
    .filter((row) => row.status === 'completed')
    .reduce((sum, row) => sum + Number(row.final_price_minor ?? row.base_price_minor ?? 0), 0)

  return {
    ...snapshot,
    dayTickets,
    completedTotalMinor,
  }
}

const EMPTY_SALES_SUMMARY = aggregateDailySalesSummary([])

/** Branch-scoped sales totals + recent paid rows for Floor board (TL/Admin viewers). */
export async function fetchBranchSalesBoard(profile, { branchFilter = 'all', startDate, endDate } = {}) {
  if (requiresTeamLeadBranchSetup(profile)) {
    return { summary: EMPTY_SALES_SUMMARY, daily: [], recentSales: [] }
  }

  const branchScope = resolveBranchFilter(profile, branchFilter)
  if (branchScope === NO_BRANCH_SCOPE) {
    return { summary: EMPTY_SALES_SUMMARY, daily: [], recentSales: [] }
  }

  const start = startDate || getLocalCalendarDate()
  const end = endDate || start
  const startIso = `${start}T00:00:00+08:00`
  const endIso = `${end}T23:59:59.999+08:00`

  let dailyQuery = supabase
    .from('daily_sales_summary')
    .select('branch, sale_date, paid_count, total_sales_minor, cash_sales_minor, online_sales_minor, average_ticket_minor')
    .gte('sale_date', start)
    .lte('sale_date', end)
  dailyQuery = scopedQuery(dailyQuery, branchScope)

  let recentQuery = supabase
    .from('sales')
    .select(
      saleMoneySelect('booking_id, notes, customers(full_name, phone), bookings(customer_name, vehicle_plate, queue_number, services(name))'),
    )
    .eq('status', 'paid')
    .gte('occurred_at', startIso)
    .lte('occurred_at', endIso)
    .order('occurred_at', { ascending: false })
    .limit(24)
  recentQuery = scopedQuery(recentQuery, branchScope)

  const [dailyRes, recentRes] = await Promise.all([dailyQuery, recentQuery])
  if (dailyRes.error) throw dailyRes.error
  if (recentRes.error) throw recentRes.error

  const daily = dailyRes.data || []
  return {
    summary: aggregateDailySalesSummary(daily),
    daily,
    recentSales: recentRes.data || [],
  }
}

const EMPTY_FINANCIALS = aggregateSalesFinancials([])

/** Super Admin / network floor: lanes + crew + financials + KPI for branch + date range. */
export async function fetchSuperAdminFloorBoard(profile, { branchFilter = 'all', startDate, endDate } = {}) {
  // Detailing family includes confirmed (Assigned to Branch); wash tickets still return and are split client-side.
  const snapshot = await fetchOperationsSnapshot(profile, { branchFilter, family: 'detailing' })
  const branchScope = resolveBranchFilter(profile, branchFilter)
  const start = startDate || getLocalCalendarDate()
  const end = endDate || start
  const startIso = `${start}T00:00:00+08:00`
  const endIso = `${end}T23:59:59.999+08:00`

  if (branchScope === NO_BRANCH_SCOPE) {
    const emptyByFamily = splitFloorBoardLanes({ activeQueue: [], periodJobs: [] })
    return {
      ...snapshot,
      laneCounts: sumFloorLaneCounts(emptyByFamily),
      laneCountsByFamily: emptyByFamily,
      periodJobs: [],
      financials: { ...EMPTY_FINANCIALS, cancel_loss_minor: 0, expense_minor: 0, net_minor: 0 },
      kpi: {
        avg_wait_minutes: null,
        wait_sample_n: 0,
        avg_service_minutes: null,
        cycle_sample_n: 0,
        failed_qa_count: 0,
        cancelled_count: 0,
      },
      recentSales: [],
      failedQaJobs: [],
      adminRoster: [],
      carSizeBySale: [],
      bestSellers: [],
      chemicalUsage: { stub: true, weeks: [] },
      roleHeadcount: [],
    }
  }

  const periodSelect =
    'id, branch, status, queue_number, customer_name, vehicle_plate, vehicle_make, vehicle_model, service_id, visit_group_id, final_price_minor, price_minor, waiting_at, in_progress_at, final_checking_at, for_payment_at, completed_at, cancelled_at, redo_at, created_at, notes, services(name, pay_category)'

  const salesSelect =
    saleMoneySelect('booking_id, notes, customers(full_name, phone), bookings(customer_name, vehicle_plate, vehicle_type, queue_number, services(name, pay_category))')

  let adminStaffQuery = supabase
    .from('staff_profiles')
    .select('id, full_name, role, branch_slug, is_active')
    .eq('is_active', true)
    .in('role', ['marketing', 'video_editor', 'admin', 'assistant_super_admin', 'team_lead'])
  adminStaffQuery = scopedStaffQuery(adminStaffQuery, branchScope)

  const [completedRows, cancelledRows, redoRows, startedRows, finishedRows, salesRaw, expenseRaw, adminStaffRes] = await Promise.all([
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('bookings')
          .select(periodSelect)
          .eq('is_archived', false)
          .eq('status', 'completed')
          .gte('completed_at', startIso)
          .lte('completed_at', endIso)
          .order('completed_at', { ascending: false }),
        branchScope,
      ),
    ),
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('bookings')
          .select(periodSelect)
          .eq('is_archived', false)
          .eq('status', 'cancelled')
          .gte('cancelled_at', startIso)
          .lte('cancelled_at', endIso)
          .order('cancelled_at', { ascending: false }),
        branchScope,
      ),
    ),
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('bookings')
          .select(periodSelect)
          .eq('is_archived', false)
          .not('redo_at', 'is', null)
          .gte('redo_at', startIso)
          .lte('redo_at', endIso)
          .order('redo_at', { ascending: false }),
        branchScope,
      ),
    ),
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('bookings')
          .select(periodSelect)
          .eq('is_archived', false)
          .not('in_progress_at', 'is', null)
          .gte('in_progress_at', startIso)
          .lte('in_progress_at', endIso)
          .order('in_progress_at', { ascending: false }),
        branchScope,
      ),
    ),
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('bookings')
          .select(periodSelect)
          .eq('is_archived', false)
          .not('in_progress_at', 'is', null)
          .or(`and(for_payment_at.gte."${startIso}",for_payment_at.lte."${endIso}"),and(completed_at.gte."${startIso}",completed_at.lte."${endIso}")`)
          .order('id', { ascending: true }),
        branchScope,
      ),
    ),
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('sales')
          .select(salesSelect)
          .eq('status', 'paid')
          .gte('occurred_at', startIso)
          .lte('occurred_at', endIso)
          .order('occurred_at', { ascending: false }),
        branchScope,
      ),
    ),
    collectScoped(() =>
      scopedQuery(
        supabase
          .from('expenses')
          .select('id, total_minor, status, branch, created_at')
          .in('status', ['paid', 'posted'])
          .gte('created_at', startIso)
          .lte('created_at', endIso)
          .order('created_at', { ascending: false }),
        branchScope,
      ),
    ),
    adminStaffQuery,
  ])
  if (adminStaffRes.error) console.warn('Admin roster unavailable', adminStaffRes.error)

  const toJob = (row) => ({
    booking_id: row.id,
    branch: row.branch,
    status: row.status,
    queue_number: row.queue_number,
    customer_name: row.customer_name,
    vehicle_plate: row.vehicle_plate,
    vehicle_make: row.vehicle_make,
    vehicle_model: row.vehicle_model,
    service_id: row.service_id,
    visit_group_id: row.visit_group_id || null,
    service_name: row.services?.name || null,
    service_pay_category: row.services?.pay_category || null,
    final_price_minor: row.final_price_minor ?? row.price_minor,
    waiting_at: row.waiting_at,
    in_progress_at: row.in_progress_at,
    final_checking_at: row.final_checking_at,
    for_payment_at: row.for_payment_at,
    completed_at: row.completed_at,
    cancelled_at: row.cancelled_at,
    redo_at: row.redo_at,
    created_at: row.created_at,
    notes: row.notes,
  })

  const completedJobs = (completedRows || []).map(toJob)
  const cancelledJobs = (cancelledRows || []).map(toJob)
  const liveRedoJobs = (snapshot.activeQueue || [])
    .filter((row) => row.status === 'redo' || row.redo_at)
    .map((row) => ({
      booking_id: row.booking_id || row.id,
      branch: row.branch,
      status: row.status,
      queue_number: row.queue_number,
      customer_name: row.customer_name,
      vehicle_plate: row.vehicle_plate,
      vehicle_make: row.vehicle_make,
      vehicle_model: row.vehicle_model,
      service_id: row.service_id,
      visit_group_id: row.visit_group_id || null,
      service_name: row.service_name || null,
      service_pay_category: row.service_pay_category || null,
      final_price_minor: row.final_price_minor ?? row.base_price_minor,
      waiting_at: row.waiting_at,
      in_progress_at: row.in_progress_at,
      final_checking_at: row.final_checking_at,
      for_payment_at: row.for_payment_at,
      completed_at: row.completed_at,
      cancelled_at: row.cancelled_at,
      redo_at: row.redo_at || row.updated_at || row.created_at,
      created_at: row.created_at,
      notes: row.redo_reason || row.notes,
    }))
  const redoJobs = uniqueBookingsById([...(redoRows || []).map(toJob), ...liveRedoJobs])
  const finishedJobs = uniqueBookingsById((finishedRows || []).map(toJob))
  const salesRows = (salesRaw || []).map((row) => ({
    ...row,
    vehicle_type: row.bookings?.vehicle_type || null,
    pay_category: row.bookings?.services?.pay_category || null,
    service_name: row.bookings?.services?.name || null,
  }))

  const expense_minor = (expenseRaw || []).reduce(
    (sum, row) => sum + (Number(row.total_minor) || 0),
    0,
  )
  const salesFinancials = aggregateSalesFinancials(salesRows)
  const financials = {
    ...salesFinancials,
    cancel_loss_minor: cancelledJobs.reduce(
      (sum, row) => sum + Number(row.final_price_minor || 0),
      0,
    ),
    expense_minor,
    net_minor: (Number(salesFinancials.total_sales_minor) || 0) - expense_minor,
  }

  const rangeStartMs = new Date(startIso).getTime()
  const rangeEndMs = new Date(endIso).getTime()
  const cycleSample = finishedForAverage(finishedJobs, rangeStartMs, rangeEndMs)
  const avg = averageCycleMinutes(cycleSample)
  // Current rows first, so a car sent back to Waiting keeps its live status.
  const washWaitPool = uniqueBookingsById([
    ...(snapshot.waitRows || []),
    ...filterTicketsByFamily((startedRows || []).map(toJob), QUEUE_FAMILY_WASH),
  ])
  const waitStats = averageWaitingStats(washWaitPool, Date.now(), { rangeStartMs, rangeEndMs })
  const avgWait = waitStats.minutes
  const waitSampleN = waitStats.sampleCount
  const cycleSampleN = cycleSample.length
  const serviceNames = Object.fromEntries(
    finishedJobs.filter((row) => row.service_id && row.service_name).map((row) => [row.service_id, row.service_name]),
  )
  const byService = aggregateByService(cycleSample, serviceNames)
  const kpi = {
    avg_wait_minutes: avgWait == null ? null : Math.round(avgWait),
    wait_sample_n: waitSampleN,
    avg_service_minutes: avg == null ? null : Math.round(avg),
    cycle_sample_n: cycleSampleN,
    avg_by_service: byService,
    failed_qa_count: failedQaCount(redoJobs),
    failed_qa_services: failedQaCount(redoJobs.filter((row) => row.service_pay_category !== 'detailing')),
    failed_qa_detailing: failedQaCount(redoJobs.filter((row) => row.service_pay_category === 'detailing')),
    cancelled_count: cancelledJobs.length,
  }

  const periodJobs = [...completedJobs.slice(0, 40), ...cancelledJobs.slice(0, 20)]
  const laneCountsByFamily = mergeTimelineFailedQa(
    splitFloorBoardLanes({
      activeQueue: snapshot.activeQueue || [],
      periodJobs: [...completedJobs, ...cancelledJobs],
    }),
    { activeQueue: snapshot.activeQueue || [], failedQaJobs: redoJobs },
  )

  // Phase 7: car size / best sellers / chemical usage (recon or stub)
  let bestSellers = []
  let chemicalUsage = { stub: true, weeks: [] }
  try {
    const saleIds = salesRows.map((r) => r.id).filter(Boolean).slice(0, 400)
    if (saleIds.length) {
      const lineRows = await collectInChunks(saleIds, async (chunk, from, to) => {
        const { data, error } = await supabase
          .from('sale_line_items')
          .select('name, item_type, line_total_minor, sale_id')
          .in('sale_id', chunk)
          .order('id', { ascending: true })
          .range(from, to)
        if (error) throw error
        return data || []
      })
      bestSellers = aggregateBestSellers(lineRows, 8)
    }
    if (!bestSellers.length && salesRows.length) {
      // Permanent: POS/queue sales without line rows still rank by booking service.
      bestSellers = aggregateBestSellers(saleLinesFromBookingServices(salesRows), 8)
    }
  } catch (err) {
    console.warn('Floor board best sellers unavailable', err?.message || err)
    if (salesRows.length) {
      bestSellers = aggregateBestSellers(saleLinesFromBookingServices(salesRows), 8)
    }
  }

  try {
    let reconQuery = supabase
      .from('inventory_recons')
      .select(
        'id, branch_slug, week_of, status, inventory_recon_lines(product_id, previous_qty, leftover_qty)',
      )
      .in('status', ['submitted', 'approved'])
      .gte('week_of', start)
      .lte('week_of', end)
      .order('week_of', { ascending: true })
      .limit(40)
    if (branchScope && branchScope !== 'all' && typeof branchScope === 'string') {
      reconQuery = reconQuery.eq('branch_slug', branchScope)
    }
    const { data: recons, error: reconErr } = await reconQuery
    if (reconErr) throw reconErr
    if (chemicalUsageNeedsStub(recons)) {
      chemicalUsage = { stub: true, weeks: [] }
    } else {
      const productIds = [
        ...new Set(
          (recons || []).flatMap((r) =>
            (r.inventory_recon_lines || []).map((l) => l.product_id).filter(Boolean),
          ),
        ),
      ]
      let productById = {}
      if (productIds.length) {
        const { data: products } = await supabase
          .from('products')
          .select('id, name, price_minor')
          .in('id', productIds)
        productById = Object.fromEntries((products || []).map((p) => [p.id, p]))
      }
      chemicalUsage = {
        stub: false,
        weeks: aggregateChemicalUsageByWeek(recons || [], productById),
      }
    }
  } catch (err) {
    console.warn('Floor board chemical usage unavailable', err?.message || err)
    chemicalUsage = { stub: true, weeks: [], error: String(err?.message || err) }
  }

  return {
    ...snapshot,
    laneCounts: sumFloorLaneCounts(laneCountsByFamily),
    laneCountsByFamily,
    periodJobs,
    financials,
    kpi,
    recentSales: salesRows.slice(0, 40),
    // Services Failed QA — jobs bounced back from final checking inside the timeline.
    failedQaJobs: redoJobs.slice(0, 24),
    adminRoster: buildAdminRoster(adminStaffRes.data || []),
    carSizeBySale: aggregateCarSizePerSale(salesRows),
    bestSellers,
    chemicalUsage,
  }
}

/**
 * Crew for the assignment picker. Operations Lead can't read staff profiles (they hold
 * pay and personal details), so the database sends that role names and branches only.
 */
async function fetchCrewForAssignment(profile, branchScope) {
  if (profile?.role === 'operations_lead') {
    const { data, error } = await supabase.rpc('queue_crew_options')
    if (error) return { staffResult: { data: null, error }, busyResult: { data: [], error: null } }
    const inScope = (row) =>
      !branchScope || (Array.isArray(branchScope) ? branchScope.includes(row.branch_slug) : row.branch_slug === branchScope)
    const rows = (data || []).filter(inScope)
    return {
      staffResult: {
        data: [...new Map(rows.map(({ id, full_name, role, branch_slug, is_active }) => [id, { id, full_name, role, branch_slug, is_active }])).values()],
        error: null,
      },
      busyResult: {
        data: rows.filter((row) => row.booking_id).map((row) => ({ staff_id: row.id, booking_id: row.booking_id, booking_status: row.booking_status })),
        error: null,
      },
    }
  }
  const staffQuery = supabase
    .from('staff_profiles')
    .select('id, full_name, role, branch_slug, is_active')
    .eq('role', 'staff')
    .eq('is_active', true)
  const busyQuery = supabase.from('busy_staff_view').select('staff_id, booking_id, booking_status')
  const [staffResult, busyResult] = await Promise.all([
    scopedStaffQuery(staffQuery, branchScope).order('full_name'),
    scopedStaffQuery(busyQuery, branchScope).limit(200),
  ])
  return { staffResult, busyResult }
}

export async function fetchTicket(bookingId, profile) {
  if (requiresTeamLeadBranchSetup(profile)) {
    return { ticket: null, assignments: [], staff: [] }
  }

  const branchScope = getBranchScopeFilter(profile)
  let ticketQuery = supabase.from('operations_queue_board').select(QUEUE_BOARD_SELECT).eq('booking_id', bookingId)
  ticketQuery = scopedQuery(ticketQuery, branchScope)
  let attendanceQuery = supabase
    .from('staff_attendance')
    .select('staff_id, branch_slug, attendance_date, status')
    .eq('attendance_date', getTodayDate())
    .in('status', ['present', 'late'])
  attendanceQuery = scopedStaffQuery(attendanceQuery, branchScope)
  const [ticketResult, assignmentsResult, { staffResult, busyResult }] = await Promise.all([
    ticketQuery.maybeSingle(),
    supabase
      .from('queue_assignments')
      .select('id, booking_id, staff_id, assigned_by, task_name, task_notes, started_at, completed_at, released_at, status, created_at')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: false }),
    fetchCrewForAssignment(profile, branchScope),
  ])

  const error = ticketResult.error || assignmentsResult.error || staffResult.error
  if (error) throw error
  const attendanceResult = await attendanceQuery
  if (attendanceResult.error) {
    console.warn('Staff attendance unavailable for ticket staff picker', attendanceResult.error)
    return { ticket: ticketResult.data, assignments: assignmentsResult.data || [], staff: [] }
  }
  const presentIds = new Set((attendanceResult.data || []).map((row) => row.staff_id))
  const busyIds = new Set(
    (busyResult.error ? [] : busyResult.data || [])
      .filter((row) => row.booking_id !== bookingId && isActiveQueueStatus(row.booking_status))
      .map((row) => row.staff_id),
  )
  return {
    ticket: ticketResult.data,
    assignments: assignmentsResult.data || [],
    staff: (staffResult.data || [])
      .filter((member) => presentIds.has(member.id))
      .map((member) => ({
        ...member,
        is_present_today: true,
        is_busy_today: busyIds.has(member.id),
      })),
  }
}

export async function fetchServices() {
  const services = await supabase
    .from('services')
    .select('id, name, slug, price_minor, duration_minutes, pay_category, parent_service_id, service_size_prices(size_slug, price_minor)')
    .eq('is_active', true)
    .eq('is_archived', false)
    .order('display_order')
  const error = services.error
  if (error) throw error
  return (services.data || []).map((row) => ({
    ...row,
    size_prices: Object.fromEntries((row.service_size_prices || []).map((p) => [p.size_slug, p.price_minor])),
  }))
}

export async function fetchBranches() {
  const { data, error } = await supabase.from('branches').select('slug, name').eq('is_active', true).order('name')
  if (error) throw error
  return data || []
}

export async function addStaffMember(form, profile) {
  const currentProfile = await getCurrentProfile({ required: true })
  const branchSlug =
    profile?.role === 'BossMich' || profile?.role === 'assistant_super_admin'
      ? form.branch_slug
      : getBranchScope(profile)
  if (!branchSlug || branchSlug === NO_BRANCH_SCOPE) {
    throw new Error('Your account has no assigned branch. Please contact BossMich.')
  }
  const username = validateCrewUsername(form.username)
  const name = String(form.full_name || '').trim()
  const email = String(form.email || '').trim().toLowerCase()
  if (!name) throw new Error('Staff name is required.')
  if (!email || !email.includes('@')) throw new Error('Valid email is required.')

  const { provisionStaff } = await import('../lib/adminApi.js')
  const provisioned = await provisionStaff({
    email,
    full_name: name,
    phone: form.phone?.trim() || null,
    username,
    temporary_password: form.password?.trim() || form.temporary_password?.trim() || undefined,
    role: 'staff',
    branch_slug: branchSlug,
    branch_slugs: [branchSlug],
  })

  const staffId = provisioned.user_id
  const { error: attendanceError } = await supabase
    .from('staff_attendance')
    .upsert({
      staff_id: staffId,
      branch_slug: branchSlug,
      attendance_date: getTodayDate(),
      status: form.present_today ? 'present' : 'absent',
      checked_in_at: form.present_today ? new Date().toISOString() : null,
      checked_out_at: form.present_today ? null : new Date().toISOString(),
      marked_by: currentProfile.id,
      source: 'admin',
    }, { onConflict: 'staff_id,attendance_date' })

  if (attendanceError) {
    console.error('Unable to mark new staff attendance', attendanceError)
    throw formatQueueActionError(attendanceError)
  }

  return { id: staffId }
}

export async function setStaffAttendance(member, status, profile) {
  const currentProfile = await getCurrentProfile({ required: true })
  const branchSlug = member.branch_slug || getBranchScope(profile)
  if (!branchSlug) throw new Error('Staff member has no assigned branch.')
  const present = status === 'present'

  const { error } = await supabase
    .from('staff_attendance')
    .upsert({
      staff_id: member.id || member.staff_id,
      branch_slug: branchSlug,
      attendance_date: getTodayDate(),
      status: present ? 'present' : 'absent',
      checked_in_at: present ? new Date().toISOString() : member.attendance?.checked_in_at || null,
      checked_out_at: present ? null : new Date().toISOString(),
      marked_by: currentProfile.id,
    }, { onConflict: 'staff_id,attendance_date' })

  if (error) {
    console.error('Unable to update staff attendance', error)
    throw formatQueueActionError(error)
  }
}

export async function updateCrewStaffMember(memberId, patch) {
  if (!memberId) throw new Error('Staff id is required.')
  const { updateStaffAccountFields } = await import('../lib/adminApi.js')
  const body = {
    id: memberId,
    full_name: patch.full_name,
    phone: patch.phone,
    username: patch.username,
  }
  if (patch.branch_slug) body.branch_slug = patch.branch_slug
  if (patch.email?.trim()) body.email = patch.email.trim()
  if (patch.password?.trim()) body.temporary_password = patch.password.trim()
  return updateStaffAccountFields(body)
}

export async function deactivateCrewStaffMember(memberId) {
  if (!memberId) throw new Error('Staff id is required.')
  const { data, error } = await supabase
    .from('staff_profiles')
    .update({
      is_active: false,
      is_archived: true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', memberId)
    .eq('role', 'staff')
    .select('id')
    .maybeSingle()
  if (error) throw formatQueueActionError(error)
  if (!data) throw new Error('Staff member not found or not editable.')
  return data
}

export async function lookupPlate(plateNumber, profile) {
  const normalizedPlate = normalizePlate(plateNumber || '')
  if (!isValidCustomerPlate(plateNumber)) return null
  if (requiresTeamLeadBranchSetup(profile)) return null
  const hits = await searchPlates(plateNumber, profile)
  const row = hits.find((item) => normalizePlate(item.normalized_plate_number || item.plate_number) === normalizedPlate)
  return row || null
}

/** Prefix typeahead after 3 characters. Queries vehicles (indexed), not the masterlist view. */
export async function searchPlates(prefix, profile) {
  const q = plateSuggestPrefix(prefix)
  if (!q) return []
  if (requiresTeamLeadBranchSetup(profile)) return []
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, customer_id, plate_number, normalized_plate_number, vehicle_make, vehicle_model, vehicle_type, vehicle_year, color, customers(full_name, phone)')
    .eq('is_archived', false)
    .ilike('normalized_plate_number', `${q}%`)
    .order('normalized_plate_number')
    .limit(PLATE_SUGGEST_LIMIT)
  if (error) throw error
  const rows = (data || []).map((row) => ({
    id: row.id,
    vehicle_id: row.id,
    customer_id: row.customer_id,
    plate_number: row.plate_number,
    normalized_plate_number: row.normalized_plate_number,
    customer_name: (Array.isArray(row.customers) ? row.customers[0] : row.customers)?.full_name || '',
    customer_phone: (Array.isArray(row.customers) ? row.customers[0] : row.customers)?.phone || '',
    vehicle_make: row.vehicle_make || '',
    vehicle_model: row.vehicle_model || '',
    vehicle_type: row.vehicle_type || '',
    vehicle_year: row.vehicle_year != null ? String(row.vehicle_year) : '',
    vehicle_color: row.color || '',
  }))
  return rankPlateSuggestions(rows, prefix)
}

/** POS loyalty attach — plate first, then name/phone. Limit 8 (ponytail: no trigram index yet). */
export async function searchPosCustomer(query, profile) {
  const raw = (query || '').trim()
  if (raw.length < 2) return []
  const safe = raw.replace(/[%_,]/g, ' ').replace(/\s+/g, ' ').trim()
  if (safe.length < 2) return []

  const results = []
  const plateHit = await lookupPlate(safe, profile).catch(() => null)
  if (plateHit?.customer_id) {
    results.push({
      id: plateHit.customer_id,
      full_name: plateHit.customer_name || 'Customer',
      phone: plateHit.customer_phone || '',
      plate: plateHit.plate_number || plateHit.normalized_plate_number || '',
      source: 'plate',
    })
  }

  const pattern = `%${safe}%`
  const { data, error } = await supabase
    .from('customers')
    .select('id, full_name, phone')
    .eq('role', 'customer')
    .eq('is_archived', false)
    .or(`full_name.ilike."${pattern}",phone.ilike."${pattern}"`)
    .limit(8)
  if (error) throw error

  for (const row of data || []) {
    if (results.some((r) => r.id === row.id)) continue
    results.push({
      id: row.id,
      full_name: row.full_name || 'Customer',
      phone: row.phone || '',
      plate: '',
      source: 'name',
    })
  }
  return results
}

async function ensureCustomer(form, displayName) {
  const phone = form.customer_phone?.trim()
  if (!phone) throw new Error('Phone number is required.')
  const first = form.customer_first_name?.trim() || ''
  const last = form.customer_last_name?.trim() || ''
  const fullName =
    displayName ||
    resolveQueueCustomerDisplayName({
      customer_name: form.customer_name,
      customer_first_name: first,
      customer_last_name: last,
      vehicle_plate: form.vehicle_plate,
      customer_phone: phone,
    })

  // Provision auth account (set-password invite) via server — creates customers row + notifies
  const accessToken = await getAccessTokenFresh()
  if (!accessToken) throw new Error('You must be signed in to create a queue ticket.')

  const response = await fetch('/api/provision-customer', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      customer_id: form.customer_id || null,
      customer_phone: phone,
      customer_first_name: first,
      customer_last_name: last,
      customer_name: fullName,
      customer_email: form.customer_email?.trim() || null,
      vehicle_plate: form.vehicle_plate || null,
      allow_walk_in_name: true,
      site_origin: window.location.origin,
    }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || 'Unable to create customer account.')
  return { customerId: payload.customer_id, displayName: payload.full_name || fullName }
}

/** The unfinished same-day ticket already holding this car at this branch, or null. */
async function fetchOpenTicketForCar({ branch, plate, vehicleId = null }) {
  let carId = vehicleId
  if (!carId) {
    const { data } = await supabase
      .from('vehicles')
      .select('id')
      .eq('normalized_plate_number', normalizePlate(plate || ''))
      .maybeSingle()
    carId = data?.id || null
  }
  if (!carId) return null
  const { data, error } = await supabase
    .from('bookings')
    .select('id, vehicle_plate, branch, status, queue_number, visit_group_id, is_archived, services(pay_category)')
    .eq('vehicle_id', carId)
    .eq('branch', branch)
    .eq('is_archived', false)
    .in('status', WORKFLOW_STATUSES)
  if (error) throw formatQueueActionError(error)
  return findOpenTicketForPlate(data, { plate, branch })
}

export async function createQueueTicket(form) {
  if (!form.branch) throw new Error('Your Team Lead account has no assigned branch. Please contact an admin.')
  const identityError = validateQueueTicketIdentity(form)
  if (identityError) throw new Error(identityError)

  // One open ticket per car: a second tap or a second Team Lead must add a service, not a duplicate.
  const openTicket = await fetchOpenTicketForCar({
    branch: form.branch,
    plate: form.vehicle_plate,
    vehicleId: form.vehicle_id,
  })
  if (openTicket) throw new Error(duplicateOpenTicketMessage(openTicket))

  const profile = await getCurrentProfile({ required: true })
  const displayName = resolveQueueCustomerDisplayName(form)
  // Team Leads don't collect contact: a known plate brings its customer, otherwise the ticket
  // stays customer-less (Walk-in · plate) until Branch Admin saves the customer at POS.
  const hasContact = String(form.customer_phone || '').replace(/\D/g, '').length >= 10
  const { customerId, displayName: resolvedName } = form.customer_id
    ? { customerId: form.customer_id, displayName: form.customer_name?.trim() || displayName }
    : hasContact
      ? await ensureCustomer(form, displayName)
      : { customerId: null, displayName }
  // Server may keep an existing CRM name when walk-in placeholder would overwrite it
  const customerName = resolvedName || displayName
  let vehicleId = form.vehicle_id || null
  const normalizedPlate = normalizePlate(form.vehicle_plate || '')
  const vehicleType = normalizeVehicleType(form.vehicle_type)

  if (vehicleId) {
    const { error: attachError } = await supabase
      .from('vehicles')
      .update({
        ...(customerId ? { customer_id: customerId } : {}),
        vehicle_make: form.vehicle_make?.trim() || '',
        vehicle_model: form.vehicle_model?.trim() || '',
        vehicle_year: form.vehicle_year ? Number(form.vehicle_year) : null,
        color: form.vehicle_color?.trim() || null,
        vehicle_type: vehicleType,
        last_branch: form.branch,
      })
      .eq('id', vehicleId)
    if (attachError) throw attachError
  }

  if (!vehicleId && normalizedPlate) {
    const { data: vehicle, error: vehicleError } = await supabase
      .from('vehicles')
      .upsert({
        // Never null out the owner of a plate that is already on file.
        ...(customerId ? { customer_id: customerId } : {}),
        plate_number: form.vehicle_plate.trim().toUpperCase(),
        normalized_plate_number: normalizedPlate,
        vehicle_make: form.vehicle_make?.trim() || '',
        vehicle_model: form.vehicle_model?.trim() || '',
        vehicle_year: form.vehicle_year ? Number(form.vehicle_year) : null,
        color: form.vehicle_color?.trim() || null,
        vehicle_type: vehicleType,
        last_branch: form.branch,
      }, { onConflict: 'normalized_plate_number' })
      .select('id')
      .single()

    if (vehicleError) throw vehicleError
    vehicleId = vehicle.id
  }

  if (!vehicleId) throw new Error('Plate number is required.')

  const serviceIds = Array.isArray(form.service_ids) && form.service_ids.length
    ? [...new Set(form.service_ids.filter(Boolean))]
    : form.service_id
      ? [form.service_id]
      : []
  if (!serviceIds.length) throw new Error('Select at least one service.')

  // Queue is same-day Services & Packages only — multi-day detailing belongs on Bookings.
  for (const id of serviceIds) {
    const svc = form.services?.find((item) => item.id === id)
    if (!svc) throw new Error('Selected service was not found. Refresh and try again.')
    if (!isSameDayQueueKind(svc.pay_category) || String(svc.pay_category || '').toLowerCase() === 'detailing') {
      throw new Error('Detailing services belong on Bookings, not the wash queue. Pick a service or package.')
    }
  }

  const visitGroupId = serviceIds.length > 1 ? crypto.randomUUID() : null
  const shared = {
    customer_id: customerId,
    vehicle_id: vehicleId,
    customer_name: customerName,
    customer_email: form.customer_email?.trim() || null,
    // bookings.customer_phone is NOT NULL — '' until Branch Admin saves the customer at POS.
    customer_phone: (form.customer_phone || '').trim(),
    vehicle_make: form.vehicle_make?.trim() || '',
    vehicle_model: form.vehicle_model?.trim() || '',
    vehicle_year: form.vehicle_year ? Number(form.vehicle_year) : null,
    vehicle_plate: form.vehicle_plate.trim().toUpperCase(),
    vehicle_type: vehicleType,
    scheduled_start: new Date().toISOString(),
    branch: form.branch,
    status: 'waiting',
    created_by: form.created_by,
    team_lead_id: profile.id,
    waiting_at: new Date().toISOString(),
    notes: form.notes?.trim() || null,
    visit_group_id: visitGroupId,
  }

  let primaryId = null
  let sharedQueueNumber = null

  // final_price is the whole visit's total, never the price of each service.
  const linePrices = splitVisitTotalMinor(
    serviceIds.map((id) => resolveServicePriceMinor(form.services.find((item) => item.id === id), vehicleType)),
    form.final_price ? parsePesoInputToMinor(form.final_price) : null,
  )

  for (let i = 0; i < serviceIds.length; i += 1) {
    const serviceId = serviceIds[i]
    const linePrice = linePrices[i]
    const row = {
      ...shared,
      service_id: serviceId,
      final_price_minor: linePrice,
      price_minor: linePrice,
    }
    if (sharedQueueNumber != null) row.queue_number = sharedQueueNumber

    const { data, error } = await supabase.from('bookings').insert(row).select('id, queue_number').single()
    if (error) {
      console.error('Unable to create queue ticket', error)
      throw formatQueueActionError(error)
    }
    if (i === 0) {
      primaryId = data.id
      sharedQueueNumber = data.queue_number
    }
  }

  try {
    await notifyBookingClient(primaryId, 'waiting')
  } catch {
    /* ignore */
  }
  let voucherError = ''
  if (primaryId && form.voucher_code && form.voucher_code.trim()) {
    try {
      const { data: vData, error: vErr } = await supabase.rpc('apply_booking_promo_voucher', {
        p_booking_id: primaryId,
        p_code: form.voucher_code.trim().toUpperCase(),
      })
      if (vErr || vData?.ok === false) {
        voucherError = vErr?.message || vData?.error || 'Voucher code could not be applied.'
      }
    } catch (err) {
      voucherError = err?.message || 'Voucher code could not be applied.'
    }
  }

  return { id: primaryId, visit_group_id: visitGroupId, voucher_error: voucherError }
}

async function notifyBookingClient(bookingId, status) {
  const token = await getAccessTokenFresh()
  if (!token || !bookingId) return null
  const res = await fetch('/api/notify-booking', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ booking_id: bookingId, status }),
  })
  return res.json().catch(() => ({}))
}

/** All open booking ids for the ticket's visit group (multi-service moves as one). */
async function getVisitLineIds(ticket) {
  if (Array.isArray(ticket?.linked_booking_ids) && ticket.linked_booking_ids.length) {
    return ticket.linked_booking_ids
  }
  if (!ticket?.visit_group_id) return [ticket.booking_id]
  const { data, error } = await supabase
    .from('bookings')
    .select('id')
    .eq('visit_group_id', ticket.visit_group_id)
    .eq('status', ticket.status)
    .eq('is_archived', false)
  if (error || !data?.length) return [ticket.booking_id]
  return data.map((row) => row.id)
}

export async function updateTicketStatus(ticket, nextStatus) {
  if (!canTransitionQueueStatus(ticket?.status, nextStatus)) {
    throw new Error(
      `Cannot move ticket from ${ticket?.status || 'unknown'} to ${nextStatus}. Refresh and try the next valid step.`,
    )
  }

  if (nextStatus === 'cancelled') {
    throw new Error('Use cancelQueueTicket with a cancellation reason.')
  }

  const profile = await getCurrentProfile({ required: false })
  const now = new Date().toISOString()
  const patch = { status: nextStatus }
  if (nextStatus === 'waiting') patch.waiting_at = now
  if (nextStatus === 'in_progress') {
    patch.in_progress_at = now
    if (!ticket.actual_start) patch.actual_start = now
    if (crewRequiredForPayCategory(ticket.service_pay_category || ticket.pay_category)) {
      const { data: activeCrew, error: crewError } = await supabase
        .from('queue_assignments')
        .select('id')
        .eq('booking_id', ticket.booking_id)
        .eq('status', 'active')
        .limit(1)
      if (crewError) throw formatQueueActionError(crewError)
      if (!activeCrew?.length) {
        throw new Error('Assign at least one present crew member before starting service.')
      }
    }
  }
  if (nextStatus === 'final_checking') {
    patch.final_checking_at = now
    if (profile?.id) patch.final_checked_by = profile.id
  }
  if (nextStatus === 'for_payment') patch.for_payment_at = now
  if (nextStatus === 'completed') patch.completed_at = now
  if (nextStatus === 'redo') {
    patch.redo_at = now
    if (profile?.id) patch.redo_by = profile.id
  }

  const lineIds = await getVisitLineIds(ticket)
  const { error } = await supabase.from('bookings').update(patch).in('id', lineIds)
  if (error) {
    console.error('Unable to update queue ticket status', error)
    throw formatQueueActionError(error)
  }
  try {
    await notifyBookingClient(ticket.booking_id, nextStatus)
  } catch {
    /* ignore */
  }
}

/** Cancel open ticket/booking with required reason (TL may cancel; never hard-delete). */
export async function cancelQueueTicket(ticket, reason) {
  if (!canCancelQueueStatus(ticket?.status)) {
    throw new Error(`Cannot cancel a ticket in ${ticket?.status || 'unknown'} status.`)
  }
  const checked = validateCancellationReason(reason)
  if (!checked.ok) throw new Error(checked.error)

  await getCurrentProfile({ required: true })
  const now = new Date().toISOString()
  const lineIds = await getVisitLineIds(ticket)
  const { error } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      cancelled_at: now,
      cancellation_reason: checked.reason,
    })
    .in('id', lineIds)
  if (error) {
    console.error('Unable to cancel queue ticket', error)
    throw formatQueueActionError(error)
  }
}

/**
 * Branch Admin / SA / ASA override: pull a ticket (whole visit) back to an
 * earlier lane. Server RPC cancels pending handoffs when leaving for_payment.
 */
export async function adminOverrideTicketStatus(ticket, nextStatus, reason = '') {
  if (!getAdminOverrideTargets(ticket?.status).includes(nextStatus)) {
    throw new Error(`Cannot override from ${STATUS_LABELS[ticket?.status] || ticket?.status} to ${STATUS_LABELS[nextStatus] || nextStatus}.`)
  }
  await getCurrentProfile({ required: true })
  const note = String(reason || '').trim()
  const { data, error } = await supabase.rpc('admin_override_queue_status', {
    input_booking_id: ticket.booking_id,
    input_next_status: nextStatus,
    input_reason: note || null,
  })
  if (error) {
    console.error('Unable to override queue ticket status', error)
    throw formatQueueActionError(error)
  }
  await writeAudit({
    action: 'override',
    entityType: 'booking',
    entityId: ticket.booking_id,
    summary: `Admin override ${ticket.status} → ${nextStatus} for ${ticket.queue_number || ticket.booking_id}`,
    meta: {
      from: ticket.status,
      to: nextStatus,
      branch: ticket.branch,
      reason: note || null,
      visit_group_id: ticket.visit_group_id || null,
    },
  })
  try {
    await notifyBookingClient(ticket.booking_id, nextStatus)
  } catch {
    /* ignore */
  }
  return data
}

/** Every service line in this ticket's visit (single ticket = one line). */
export async function fetchVisitLines(ticket) {
  if (!ticket?.visit_group_id) {
    return [{
      booking_id: ticket?.booking_id,
      service_id: ticket?.service_id,
      service_name: ticket?.service_name,
      notes: ticket?.notes ?? null,
      final_price_minor: ticket?.final_price_minor ?? ticket?.base_price_minor ?? 0,
      status: ticket?.status,
    }]
  }
  const { data, error } = await supabase
    .from('operations_queue_board')
    .select('booking_id, service_id, service_name, notes, final_price_minor, base_price_minor, status, created_at')
    .eq('visit_group_id', ticket.visit_group_id)
    .order('created_at')
  if (error) throw formatQueueActionError(error)
  return data || []
}

/**
 * TL upsell: add a service line to an open ticket (waiting / in progress).
 * The new line joins the visit group at the same lane + queue number; the
 * payment RPC auto-sums every line into one handoff at final check.
 */
export async function addServiceToVisit(ticket, service, { priceMinor = null } = {}) {
  if (!['waiting', 'in_progress'].includes(ticket?.status)) {
    throw new Error('Services can only be added while the ticket is waiting or in progress.')
  }
  if (!service?.id) throw new Error('Pick a service to add.')
  if (!isSameDayQueueKind(service.pay_category) || isBookingBoardService(service)) {
    throw new Error('Detailing services belong on Bookings. Add a wash service or package to this visit.')
  }

  const profile = await getCurrentProfile({ required: true })

  let visitGroupId = ticket.visit_group_id
  if (!visitGroupId) {
    visitGroupId = crypto.randomUUID()
    const { error: groupError } = await supabase
      .from('bookings')
      .update({ visit_group_id: visitGroupId })
      .eq('id', ticket.booking_id)
    if (groupError) throw formatQueueActionError(groupError)
  }

  const sizedPrice = resolveServicePriceMinor(service, ticket.vehicle_type)
  const linePrice = Number.isFinite(priceMinor) && priceMinor > 0 ? priceMinor : sizedPrice || service.price_minor || 0
  const now = new Date().toISOString()
  const row = {
    customer_id: ticket.customer_id,
    vehicle_id: ticket.vehicle_id,
    customer_name: ticket.customer_name,
    customer_email: ticket.customer_email || null,
    customer_phone: ticket.customer_phone || '',
    vehicle_make: ticket.vehicle_make || '',
    vehicle_model: ticket.vehicle_model || '',
    vehicle_year: ticket.vehicle_year || null,
    vehicle_plate: ticket.vehicle_plate,
    vehicle_type: ticket.vehicle_type,
    branch: ticket.branch,
    service_id: service.id,
    status: ticket.status,
    queue_number: ticket.queue_number,
    visit_group_id: visitGroupId,
    scheduled_start: now,
    waiting_at: now,
    in_progress_at: ticket.status === 'in_progress' ? now : null,
    actual_start: ticket.status === 'in_progress' ? now : null,
    final_price_minor: linePrice,
    price_minor: linePrice,
    team_lead_id: profile.id,
    created_by: profile.id,
  }

  const { data, error } = await supabase.from('bookings').insert(row).select('id').single()
  if (error) {
    console.error('Unable to add service to visit', error)
    throw formatQueueActionError(error)
  }
  await writeAudit({
    action: 'update',
    entityType: 'booking',
    entityId: ticket.booking_id,
    summary: `Added service ${service.name || service.id} to ticket ${ticket.queue_number || ticket.booking_id}`,
    meta: {
      added_booking_id: data.id,
      service_id: service.id,
      price_minor: linePrice,
      visit_group_id: visitGroupId,
      branch: ticket.branch,
    },
  })
  return { id: data.id, visit_group_id: visitGroupId }
}

export async function markTicketRedo(ticket, reason = '') {
  if (!REDO_FROM_STATUSES.includes(ticket.status)) {
    throw new Error('Redo is only available from in progress, final checking, or for payment.')
  }
  const profile = await getCurrentProfile({ required: true })
  const note = String(reason || '').trim()
  const now = new Date().toISOString()
  const lineIds = await getVisitLineIds(ticket)
  // Capture prior crew so Failed QA counts against them and restart keeps the same people.
  const { data: priorAssign } = await supabase
    .from('queue_assignments')
    .select('staff_id')
    .in('booking_id', lineIds)
    .is('released_at', null)
  const priorStaffIds = [...new Set((priorAssign || []).map((r) => r.staff_id).filter(Boolean))]
  const { error } = await supabase
    .from('bookings')
    .update({
      status: 'redo',
      redo_at: now,
      redo_by: profile.id,
      redo_reason: note || null,
      redo_staff_ids: priorStaffIds.length ? priorStaffIds : null,
    })
    .in('id', lineIds)
  if (error) {
    // Column may be missing pre-migration — retry without redo_staff_ids
    if (/redo_staff_ids/i.test(error.message || '')) {
      const retry = await supabase
        .from('bookings')
        .update({
          status: 'redo',
          redo_at: now,
          redo_by: profile.id,
          redo_reason: note || null,
        })
        .in('id', lineIds)
      if (retry.error) throw formatQueueActionError(retry.error)
    } else {
      throw formatQueueActionError(error)
    }
  }
  if (priorStaffIds.length) {
    try {
      await supabase.rpc('sync_queue_assignments', {
        input_booking_id: ticket.booking_id,
        input_staff_ids: priorStaffIds,
      })
    } catch {
      /* best-effort keep prior crew */
    }
  }
  await writeAudit({
    action: 'redo',
    entityType: 'booking',
    entityId: ticket.booking_id,
    summary: `Marked queue ticket ${ticket.queue_number || ticket.booking_id} as redo`,
    meta: {
      from: ticket.status,
      to: 'redo',
      branch: ticket.branch,
      reason: note || null,
      visit_group_id: ticket.visit_group_id || null,
      prior_staff_ids: priorStaffIds,
    },
  })
}

export async function updateTicketPrice(ticket, amountMinor, reason, userId) {
  await getCurrentProfile({ required: true })
  const { error } = await supabase
    .from('bookings')
    .update({
      final_price_minor: Number(amountMinor),
      price_minor: Number(amountMinor),
      price_edit_reason: reason?.trim() || null,
      price_edited_by: userId,
    })
    .eq('id', ticket.booking_id)
  if (error) {
    console.error('Unable to update queue ticket price', error)
    throw formatQueueActionError(error)
  }
  try {
    await syncPaymentHandoffIfNeeded({
      bookingId: ticket?.booking_id,
      status: ticket?.status,
      rpc: (fn, params) => supabase.rpc(fn, params),
    })
  } catch (syncError) {
    console.error('Unable to re-sync POS handoff after price update', syncError)
    throw formatQueueActionError(syncError)
  }
}

/** Modify or change the assigned service on a ticket (or a specific visit line). */
export async function updateTicketService(
  ticket,
  newServiceId,
  { lineBookingId = null, priceMinor = null, servicesCatalog = [] } = {},
) {
  const profile = await getCurrentProfile({ required: true })
  const targetBookingId = lineBookingId || ticket?.booking_id
  if (!targetBookingId) throw new Error('Booking ID is required.')
  if (!newServiceId) throw new Error('Select a service.')

  const svc = (servicesCatalog || []).find((row) => row.id === newServiceId)
  if (!svc) throw new Error('Selected service was not found in the catalog.')

  const type = normalizeVehicleType(ticket?.vehicle_type || 'medium')
  const sized = resolveServicePriceMinor(svc, type)
  const finalMinor =
    Number.isFinite(priceMinor) && priceMinor > 0
      ? Number(priceMinor)
      : sized || Number(svc.price_minor) || 0

  const patch = {
    service_id: svc.id,
    final_price_minor: finalMinor,
    price_minor: finalMinor,
    price_edited_by: profile.id,
    price_edit_reason: `Modified service to ${svc.name}`,
  }

  const { error } = await supabase.from('bookings').update(patch).eq('id', targetBookingId)
  if (error) {
    console.error('Unable to modify ticket service', error)
    throw formatQueueActionError(error)
  }

  if (ticket?.status === 'for_payment') {
    const { error: syncError } = await supabase.rpc('send_queue_ticket_to_payment', {
      input_booking_id: targetBookingId,
    })
    if (syncError) {
      console.error('Unable to re-sync POS handoff after service modification', syncError)
      throw formatQueueActionError(syncError)
    }
  }

  await writeAudit({
    action: 'update',
    entityType: 'booking',
    entityId: targetBookingId,
    summary: `Changed service on ticket ${ticket?.queue_number || targetBookingId} to ${svc.name}`,
    meta: {
      booking_id: targetBookingId,
      new_service_id: svc.id,
      new_service_name: svc.name,
      final_price_minor: finalMinor,
      branch: ticket?.branch,
    },
  })

  return { booking_id: targetBookingId, service_id: svc.id, final_price_minor: finalMinor }
}

/** Update car size (pricing tier) on the ticket + linked vehicle; recalc catalog price when not overridden. */
export async function updateTicketVehicleType(ticket, vehicleType, { servicesCatalog = [], reason = '' } = {}) {
  const profile = await getCurrentProfile({ required: true })
  if (isFinishedTicket(ticket?.status) && profile.role !== ROLES.SUPER_ADMIN) {
    throw new Error('Only Super Admin can adjust finished tickets.')
  }
  const trimmedReason = String(reason || '').trim()
  if (isFinishedTicket(ticket?.status) && !trimmedReason) {
    throw new Error('Enter a reason before changing car size on a finished ticket.')
  }
  const type = normalizeVehicleType(vehicleType)
  if (!type) throw new Error('Pick a car size.')

  const lineIds = await getVisitLineIds(ticket)
  const patch = { vehicle_type: type }
  const svc =
    (servicesCatalog || []).find((row) => row.id === ticket.service_id) ||
    (servicesCatalog || []).find((row) => row.id === ticket.services?.id)
  if (svc) {
    const sized = resolveServicePriceMinor(svc, type)
    const currentFinal = Number(ticket.final_price_minor ?? 0)
    const currentBase = Number(ticket.base_price_minor ?? 0)
    // Keep manual overrides; otherwise follow size pricing.
    if (!currentFinal || currentFinal === currentBase) {
      patch.final_price_minor = sized
      patch.price_minor = sized
      if (trimmedReason) {
        patch.price_edit_reason = trimmedReason
        patch.price_edited_by = profile.id
      }
    }
  }

  const { error } = await supabase.from('bookings').update(patch).in('id', lineIds)
  if (error) {
    console.error('Unable to update ticket vehicle type', error)
    throw formatQueueActionError(error)
  }

  if (ticket.vehicle_id) {
    const { error: vehicleErr } = await supabase
      .from('vehicles')
      .update({ vehicle_type: type })
      .eq('id', ticket.vehicle_id)
    if (vehicleErr) {
      console.error('Unable to sync vehicle size on masterlist', vehicleErr)
      // ponytail: booking size is source of truth for pricing; masterlist sync is best-effort
    }
  }

  try {
    await syncPaymentHandoffIfNeeded({
      bookingId: lineIds[0] || ticket?.booking_id,
      status: ticket?.status,
      rpc: (fn, params) => supabase.rpc(fn, params),
    })
  } catch (syncError) {
    console.error('Unable to re-sync POS handoff after car size update', syncError)
    throw formatQueueActionError(syncError)
  }
}

export async function assignStaff(ticket, staffIds) {
  await getCurrentProfile({ required: true })
  const ids = (staffIds || []).filter(Boolean)
  if (!ids.length && crewRequiredForPayCategory(ticket?.service_pay_category || ticket?.pay_category)) {
    throw new Error('Pick at least one present crew member.')
  }
  const { error } = await supabase.rpc('sync_queue_assignments', {
    input_booking_id: ticket.booking_id,
    input_staff_ids: ids,
  })
  if (error) {
    console.error('Unable to sync queue assignments', error)
    throw formatQueueActionError(error)
  }
  if (ids.length) notifyOpsEvent('crew_assigned', ticket.booking_id)
  // Legacy: assigning crew on waiting auto-promotes to in_progress.
  // Returned final_checking & redo tickets stay in their lane until TL explicitly starts or resends.
  if (ids.length && shouldAutoStartOnCrewAssign(ticket?.status)) {
    await updateTicketStatus(ticket, 'in_progress')
  }
}

/** Present (+ late) staff for a branch — used by booking Start · assign crew. */
export async function fetchPresentAssignableStaff(profile, branchSlug) {
  if (requiresTeamLeadBranchSetup(profile)) return []
  const branchScope = branchSlug && branchSlug !== 'all' ? branchSlug : getBranchScopeFilter(profile)
  let attendanceQuery = supabase
    .from('staff_attendance')
    .select('staff_id, status')
    .eq('attendance_date', getTodayDate())
    .in('status', ['present', 'late'])
  attendanceQuery = scopedStaffQuery(attendanceQuery, branchScope)
  const [attendanceResult, { staffResult, busyResult }] = await Promise.all([
    attendanceQuery,
    fetchCrewForAssignment(profile, branchScope),
  ])
  if (attendanceResult.error || staffResult.error) {
    throw attendanceResult.error || staffResult.error
  }
  const presentIds = new Set((attendanceResult.data || []).map((row) => row.staff_id))
  const busyIds = new Set(
    (busyResult.error ? [] : busyResult.data || [])
      .filter((row) => isActiveQueueStatus(row.booking_status))
      .map((row) => row.staff_id),
  )
  return (staffResult.data || [])
    .filter((member) => presentIds.has(member.id))
    .map((member) => ({
      ...member,
      is_busy_today: busyIds.has(member.id),
    }))
}

export async function sendTicketToPayment(bookingId) {
  await getCurrentProfile({ required: true })
  const { data, error } = await supabase.rpc('send_queue_ticket_to_payment', { input_booking_id: bookingId })
  if (error) {
    console.error('Unable to send queue ticket to payment', error)
    throw formatQueueActionError(error)
  }
  try {
    await notifyBookingClient(bookingId, 'for_payment')
  } catch {
    /* ignore */
  }
  return data
}

/** Staff My Tasks: acknowledge pending → active (RPC locks booking_id). */
export async function acknowledgeQueueAssignment(assignmentId) {
  const { data, error } = await supabase.rpc('acknowledge_queue_assignment', {
    p_assignment_id: assignmentId,
  })
  if (error) throw formatQueueActionError(error)
  return data
}

/** Staff My Tasks: complete active → released. */
export async function completeQueueAssignment(assignmentId) {
  const { data, error } = await supabase.rpc('complete_queue_assignment', {
    p_assignment_id: assignmentId,
  })
  if (error) throw formatQueueActionError(error)
  return data
}
