import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Calendar as BigCalendar, dateFnsLocalizer, Views } from 'react-big-calendar'
import { format, getDay, parse, startOfWeek } from 'date-fns'
import { enUS } from 'date-fns/locale'
import 'react-big-calendar/lib/css/react-big-calendar.css'
import { useAuth } from '@/auth/AuthProvider'
import {
  allowedBookingViews,
  canAccessBookingBoard,
  canAdvanceBookingStatus,
  canCheckInFormBooking,
  canConfirmBookingSchedule,
  canCreateBookings,
  canChangeTicketAtStatus,
  canEditBookings,
  isFinishedTicket,
  canPushFinalCheckToPayment,
  canEditQueueOperations,
  canModifyBookingServicePrice,
  canSeeAllBranches,
  getBranchScopeList,
  isBranchAdmin,
  isFormBookingsOnlyRole,
  isInvestor,
  ROLES,
} from '@/auth/permissions'
import ReferralSourceFields, { useReferralStaff } from '@/components/bookings/ReferralSourceFields'
import { friendCodeAccountError, normalizeReferral, referralRequiredError } from '@/lib/referralSource'
import {
  DETAILING_BOARD_STATUSES,
  bookingLaneDomId,
  detailingBoardStatusLabel,
  isOpenBookingStatus,
  scrollBookingLaneIntoView,
} from '@/lib/detailingBoardStatuses'
import {
  BOOKING_TABLE_DEFAULT_PAGE_SIZE,
  BOOKING_TABLE_PAGE_SIZES,
  bookingCarPlateLine,
  bookingDetailingTypeText,
  bookingPlateText,
  bookingServiceText,
  bookingVehicleText,
  filterBookingList,
  paginateBookingTableRows,
  sortBookingTableRows,
} from '@/lib/bookingTable'
import { listBranches } from '@/lib/adminApi'
import { getAccessTokenFresh } from '@/lib/authToken'
import { applyBranchScope, collectInChunks } from '@/lib/crmInsights'
import { supabase } from '@/lib/supabase'
import { plateValidationError, PLATE_FIELD_HINT } from '@/lib/customerAuth'
import {
  BOOKING_PRIMARY_ACTION_LABELS,
  getBookingBoardStatuses,
  getBookingPrimaryNextStatus,
  getDashboardDateRange,
  matchesBookingSmartSearch,
  requiresTeamLeadBranchSetup,
  resolveBranchFilter,
  filterBranchesForProfile,
  pickDefaultBranchSlug,
  STATUS_LABELS,
} from '@/queue/queueLogic'
import { assignStaff, fetchPresentAssignableStaff, fetchServices, formatMoney } from '@/queue/queueApi'
import { filterFloorDetailingServices, isBookingBoardRow } from '@/lib/serviceKinds'
import { formatCustomerContactDisplay } from '@/lib/bookingContacts'
import { bookedDetailingServiceId, packagesForService, splitBookedService } from '@/lib/detailingPackages'
import {
  COMPLETION_OUTCOMES,
  bookingCalendarEventPropGetter,
  bookingCalendarEventTitle,
  bookingUpdateObjectPath,
} from '@/lib/detailingCompletion'
import CancellationReasonDialog from '@/components/CancellationReasonDialog'
import ConfirmDialog from '@/components/ops/ConfirmDialog'
import OpsGuideCard from '@/components/ops/OpsGuideCard'
import OpsPageShell from '@/components/ops/OpsPageShell'
import OpsTabList from '@/components/ops/OpsTabBar'
import DetailingMaintenancePanel from '@/components/DetailingMaintenancePanel'
import BookingFloorBoard from '@/components/bookings/BookingFloorBoard'
import { BOOKING_WORKFLOW_STEPS } from '@/components/ops/opsGuideCopy'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { toast } from 'sonner'
import VehicleMakeModelFields from '@/components/VehicleMakeModelFields'
import { normalizePricingSize, PRICING_SIZES, resolveServicePriceMinor } from '@/lib/servicePricing'
import { createCoalescedReload } from '@/lib/coalesceReload'
import { bookingPhonePatch, withBookingContacts } from '@/lib/bookingContacts'
import { cn } from '@/lib/utils'
import { ArrowUpDown, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ClipboardList, Columns3, LayoutGrid, MapPin, Send, Sparkles, UserCheck, Wrench } from 'lucide-react'

const BOOKING_SHELL_TABS = Object.freeze([
  { id: 'board', label: 'Board' },
  { id: 'table', label: 'Table' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'maintenance', label: 'Maintenance' },
])
const COLUMNS = [
  ...DETAILING_BOARD_STATUSES.map((s) => ({
    id: s.id,
    label: s.label,
    shortLabel: s.shortLabel || s.label,
    tone: s.tone,
    hint: s.hint,
  })),
  { id: 'cancelled', label: 'Cancelled', shortLabel: 'Cancelled', tone: 'is-cancelled', hint: 'Cancelled with reason' },
]

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (date) => startOfWeek(date, { weekStartsOn: 1 }),
  getDay,
  locales: { 'en-US': enUS },
})

const emptyBooking = {
  customer_name: '',
  customer_phone: '',
  customer_id: null,
  branch: '',
  scheduled_start: '',
  service_id: '',
  package_id: '',
  vehicle_plate: '',
  vehicle_make: '',
  vehicle_model: '',
  vehicle_type: 'medium',
  notes: '',
  referral_source: '',
  referred_by_name: '',
  referred_by_staff_id: '',
  status: 'confirmed',
  assigned_staff_id: '',
  price_pesos: '',
}

function todayISO() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
}

function bookingTableWhen(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return '—'
  }
}

function BookingPager({ slice, pageSize, onPageSize, onPage }) {
  return (
    <div className="bk-table-pager">
      <label className="bk-table-page-size">
        Rows per page
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          aria-label="Rows per page"
        >
          {BOOKING_TABLE_PAGE_SIZES.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </label>
      <p className="bk-table-page-range tabular-nums">
        {slice.from}-{slice.to} of {slice.total}
      </p>
      <div className="bk-table-page-nav">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 cursor-pointer px-0"
          disabled={slice.page <= 1}
          aria-label="First page"
          onClick={() => onPage(1)}
        >
          <ChevronsLeft size={16} strokeWidth={2} />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 cursor-pointer px-0"
          disabled={slice.page <= 1}
          aria-label="Previous page"
          onClick={() => onPage(Math.max(1, slice.page - 1))}
        >
          <ChevronLeft size={16} strokeWidth={2} />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 cursor-pointer px-0"
          disabled={slice.page >= slice.totalPages}
          aria-label="Next page"
          onClick={() => onPage(slice.page + 1)}
        >
          <ChevronRight size={16} strokeWidth={2} />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 cursor-pointer px-0"
          disabled={slice.page >= slice.totalPages}
          aria-label="Last page"
          onClick={() => onPage(slice.totalPages)}
        >
          <ChevronsRight size={16} strokeWidth={2} />
        </Button>
      </div>
    </div>
  )
}

function BookingTableSortButton({ label, column, sort, onSort }) {
  const active = sort.key === column
  return (
    <button
      type="button"
      className="bk-th-sort"
      aria-sort={active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none'}
      onClick={() => onSort(column)}
    >
      <span>{label}</span>
      <ArrowUpDown size={14} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

function formatScheduleChip(iso) {
  if (!iso) return 'Schedule TBD'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Schedule TBD'
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function BookingStageTicket({
  booking,
  tone,
  variant,
  canOpen,
  onOpen,
  branchName,
  staffName,
  visitGroupCount = 1,
  showPrice = true,
}) {
  const isList = variant === 'list'
  const service = bookingDetailingTypeText(booking) || 'Detailing'
  const carPlate = bookingCarPlateLine(booking) || 'Vehicle TBD'
  const plate = bookingPlateText(booking)
  const notes = String(booking?.notes || '').trim()
  const branchLabel = branchName || booking?.branch || ''
  const scheduleLabel = formatScheduleChip(booking?.scheduled_start)
  const sizeLabel = booking?.vehicle_type ? normalizePricingSize(booking.vehicle_type) : ''
  const priceMinor = Number(booking?.final_price_minor ?? booking?.price_minor ?? 0)
  const needsCrewChip = ['confirmed', 'waiting', 'in_progress'].includes(booking?.status)
  const label = `${service}, ${carPlate}${branchLabel ? `, ${branchLabel}` : ''}${notes ? ` · Note: ${notes}` : ''}`
  const className = cn(
    isList ? 'bk-card bk-ticket-compact planner-ticket' : 'floor-ticket bk-ticket-compact planner-ticket',
    tone,
    canOpen && 'bk-ticket-openable',
  )

  const body = (
    <>
      <div className="bk-card-top">
        <span className={cn('bk-card-plate-tag', !plate && 'is-tbd')}>
          {plate || 'PLATE TBD'}
        </span>
        <div className="bk-card-badges">
          {booking?.queue_number != null ? (
            <span className="bk-card-chip tabular-nums">Q{booking.queue_number}</span>
          ) : null}
          {visitGroupCount > 1 ? (
            <span className="bk-card-chip tabular-nums" title="Part of a multi-service visit">
              Visit · {visitGroupCount} svc
            </span>
          ) : null}
          {branchLabel ? (
            <span className="bk-card-chip capitalize">
              <MapPin className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{branchLabel}</span>
            </span>
          ) : null}
          {booking?.reschedule_requested_at ? (
            <span className="bk-card-chip bk-card-chip-warn">Reschedule</span>
          ) : null}
        </div>
      </div>

      <div className="bk-ticket-header flex flex-col gap-0.5">
        <p className="bk-ticket-service">{service}</p>
        <p className="bk-ticket-car-plate">{carPlate}</p>
      </div>

      <div className="bk-card-meta-row">
        <span className="bk-card-meta-item tabular-nums">
          <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{scheduleLabel}</span>
        </span>
        {sizeLabel ? (
          <span className="bk-card-meta-item uppercase">{sizeLabel}</span>
        ) : null}
        {staffName ? (
          <span className="bk-card-meta-item">
            <UserCheck className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{staffName}</span>
          </span>
        ) : needsCrewChip ? (
          <span className="bk-card-meta-item">Unassigned</span>
        ) : null}
      </div>

      {isList ? (
        <p className="bk-ticket-status">
          {detailingBoardStatusLabel(booking?.status) || STATUS_LABELS[booking?.status] || booking?.status}
        </p>
      ) : null}

      {notes ? (
        <div className="bk-ticket-notes" title={notes}>
          <span className="bk-ticket-notes-tag">Note</span>
          <span className="bk-ticket-notes-text">{notes}</span>
        </div>
      ) : null}

      {(showPrice && priceMinor > 0) || canOpen ? (
        <div className="bk-card-foot">
          {showPrice && priceMinor > 0 ? (
            <span className="bk-card-price">{formatMoney(priceMinor)}</span>
          ) : (
            <span className="bk-ticket-notes-empty mt-0">No notes</span>
          )}
          {canOpen ? <span className="bk-card-open-cue">Open →</span> : null}
        </div>
      ) : !notes ? (
        <p className="bk-ticket-notes-empty">No notes</p>
      ) : null}
    </>
  )

  if (!canOpen) {
    return (
      <article className={className} aria-label={label}>
        {body}
      </article>
    )
  }

  return (
    <button
      type="button"
      className={className}
      aria-label={`Open booking · ${label}`}
      onClick={() => onOpen(booking)}
    >
      {body}
    </button>
  )
}

/** Prefer first active bookable shop — never invent a slug. */
function preferredBranchSlug(branches = []) {
  const active = (branches || []).filter((b) => b?.slug && !b.is_archived && b.is_active !== false && !b.coming_soon)
  return active[0]?.slug || branches[0]?.slug || ''
}

function bookableBranches(branches = [], profile) {
  return filterBranchesForProfile(branches, profile).filter(
    (b) => b && !b.is_archived && b.is_active !== false && !b.coming_soon,
  )
}

function selectItems(options = []) {
  return Object.fromEntries(options.map((o) => [o.value, o.label]))
}

const BOOKING_ROW_SELECT =
  'id, customer_id, customer_name, branch, status, scheduled_start, scheduled_end, completed_at, created_at, updated_at, assigned_staff_id, notes, reschedule_requested_at, referral_source, referred_by_name, referred_by_staff_id, vehicle_make, vehicle_model, vehicle_plate, vehicle_type, service_id, final_price_minor, price_minor, queue_number, promo_voucher_id, services(name, slug, pay_category)'

export default function BookingBoardPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const canEdit = canEditBookings(profile)
  const canCreate = canCreateBookings(profile)
  const canSchedule = canConfirmBookingSchedule(profile)
  const canEditServicePrice = canModifyBookingServicePrice(profile)
  const formTitleRef = useRef(null)
  const isMarketing = profile?.role === ROLES.MARKETING
  const bookingsReadOnly = isMarketing || isBranchAdmin(profile)
  const formBookingsOnly = isFormBookingsOnlyRole(profile)
  const canCheckIn = canCheckInFormBooking(profile) && !bookingsReadOnly
  const canAdvanceStatus = canAdvanceBookingStatus(profile) && !bookingsReadOnly
  const canCancelForm = canEdit && !bookingsReadOnly
  const canSeePayment = false // Bookings board ends at Successful Release — POS is separate
  const isTeamLead = profile?.role === ROLES.TEAM_LEAD
  // Floor roles get the Queue-style board (status cards + car cards + maintenance arrivals).
  const floorLayout = isTeamLead || isBranchAdmin(profile)
  const [searchParams, setSearchParams] = useSearchParams()
  const shellTabs = useMemo(() => allowedBookingViews(profile, BOOKING_SHELL_TABS), [profile])
  const tab = shellTabs.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab') : 'board'
  const floorStage = searchParams.get('stage')
  const [bookings, setBookings] = useState([])
  const referralStaff = useReferralStaff()
  const [branches, setBranches] = useState([])
  const [services, setServices] = useState([])
  const urlBranch = String(searchParams.get('branch') || '').trim()
  const urlStatus = String(searchParams.get('status') || '').trim()
  const scopeList = getBranchScopeList(profile)
  const [branchFilter, setBranchFilter] = useState(() => {
    if (urlBranch && (canSeeAllBranches(profile) || (scopeList && scopeList.includes(urlBranch)))) return urlBranch
    return canSeeAllBranches(profile) ? 'all' : (scopeList?.[0] || 'all')
  })
  const linkedDay = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('date') || '') ? searchParams.get('date') : ''
  const [datePreset, setDatePreset] = useState(linkedDay ? 'specific' : 'week')
  const [specificDate, setSpecificDate] = useState(linkedDay || todayISO())
  const [customStart, setCustomStart] = useState(linkedDay)
  const [customEnd, setCustomEnd] = useState(linkedDay)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState(() => urlStatus || 'all')
  const [tableSort, setTableSort] = useState({ key: 'start', dir: 'asc' })
  const [tablePage, setTablePage] = useState(1)
  // Controlled: react-big-calendar's uncontrolled wrapper drops navigation after a StrictMode remount.
  const [calDate, setCalDate] = useState(() => (linkedDay ? new Date(`${linkedDay}T00:00:00`) : new Date()))
  const [calView, setCalView] = useState(Views.WEEK)
  const [tablePageSize, setTablePageSize] = useState(BOOKING_TABLE_DEFAULT_PAGE_SIZE)
  const [formOpen, setFormOpen] = useState(false)
  const [detailers, setDetailers] = useState([])
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyBooking)
  const [voucherCode, setVoucherCode] = useState('')
  const [voucherBusy, setVoucherBusy] = useState(false)
  const canApplyVoucher = canEditQueueOperations(profile)
  useEffect(() => {
    if (!formOpen) return undefined
    let stop = false
    supabase
      .from('staff_profiles')
      .select('id, full_name, branch_slug')
      .eq('is_active', true)
      .eq('role', 'detailer')
      .then(({ data, error }) => {
        if (error) {
          toast.error(error.message)
          return
        }
        if (!stop) setDetailers(data || [])
      })
      .catch((err) => {
        if (!stop) toast.error(err?.message || 'Could not load detailers')
      })
    return () => {
      stop = true
    }
  }, [formOpen])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const saveBusyRef = useRef(false)
  const [boardFilter, setBoardFilter] = useState(() => urlStatus || 'all')
  const [archiveTarget, setArchiveTarget] = useState(null)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [boardLayout, setBoardLayout] = useState('grid')
  const [showEmptyLanes, setShowEmptyLanes] = useState(false)
  const [crewDialog, setCrewDialog] = useState(null)
  const [crewOptions, setCrewOptions] = useState([])
  const [crewSelected, setCrewSelected] = useState([])
  const [crewLoading, setCrewLoading] = useState(false)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelLoading, setCancelLoading] = useState(false)
  const [customerLookup, setCustomerLookup] = useState({ loading: false, error: '', match: null })
  const [assignBranchDialog, setAssignBranchDialog] = useState(null)
  const [assignBranchSlug, setAssignBranchSlug] = useState('')
  const [assignBranchSaving, setAssignBranchSaving] = useState(false)
  const [statusDialog, setStatusDialog] = useState(null)
  const [allVisitGroupCounts, setAllVisitGroupCounts] = useState({})
  const [statusOutcome, setStatusOutcome] = useState('')
  const [statusPhotoFiles, setStatusPhotoFiles] = useState([])
  const [statusSaving, setStatusSaving] = useState(false)
  const formServices = useMemo(() => filterFloorDetailingServices(services), [services])
  const boardStatuses = useMemo(() => getBookingBoardStatuses(profile), [profile])
  const visibleColumns = useMemo(
    () => COLUMNS.filter((c) => boardStatuses.includes(c.id)),
    [boardStatuses],
  )
  const focusedBoardStatus =
    boardFilter === 'all'
      ? 'all'
      : visibleColumns.some((c) => c.id === boardFilter)
        ? boardFilter
        : 'all'

  const range = useMemo(() => {
    if (datePreset === 'all' || datePreset === 'any') {
      return { start: null, end: null }
    }
    if (datePreset === 'today' || datePreset === 'day') {
      const d = todayISO()
      return { start: d, end: d }
    }
    if (datePreset === 'specific' || datePreset === 'date') {
      const d = specificDate || todayISO()
      return { start: d, end: d }
    }
    const r = getDashboardDateRange(datePreset, customStart, customEnd)
    if (!r.start || !r.end) return { start: null, end: null }
    return {
      start: r.start.toLocaleDateString('en-CA'),
      end: r.end.toLocaleDateString('en-CA'),
    }
  }, [datePreset, customStart, customEnd, specificDate])

  const branchScope = useMemo(() => resolveBranchFilter(profile, branchFilter), [profile, branchFilter])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const select = BOOKING_ROW_SELECT
      // Open pipeline stays on board/calendar until released/cancelled — date filter only gates terminal rows.
      const openStatuses = boardStatuses.filter((s) => isOpenBookingStatus(s))
      const closedStatuses = boardStatuses.filter((s) => !isOpenBookingStatus(s))

      let openQ = supabase
        .from('bookings')
        .select(select)
        .eq('is_archived', false)
        .in('status', openStatuses.length ? openStatuses : ['pending'])
        .order('scheduled_start', { ascending: true })
        .limit(500)
      openQ = applyBranchScope(openQ, branchScope)

      let closedQ = null
      if (closedStatuses.length) {
        closedQ = supabase
          .from('bookings')
          .select(select)
          .eq('is_archived', false)
          .in('status', closedStatuses)
          .order('scheduled_start', { ascending: true })
          .limit(datePreset === 'all' ? 400 : 200)
        if (range.start && range.end) {
          closedQ = closedQ
            .gte('scheduled_start', `${range.start}T00:00:00+08:00`)
            .lte('scheduled_start', `${range.end}T23:59:59.999+08:00`)
        }
        closedQ = applyBranchScope(closedQ, branchScope)
      }

      const [openRes, closedRes] = await Promise.all([
        openQ,
        closedQ || Promise.resolve({ data: [], error: null }),
      ])
      const err = openRes.error || closedRes.error
      if (err) {
        setLoadError(err.message || 'Unable to load bookings')
        toast.error(err.message || 'Unable to load bookings')
      }

      const byId = new Map()
      for (const row of [...(openRes.data || []), ...(closedRes.data || [])]) {
        if (!isBookingBoardRow(row)) continue
        byId.set(row.id, row)
      }
      const contacts = await withBookingContacts(supabase, [...byId.values()])
      if (contacts.error) toast.error(contacts.error.message || 'Unable to load customer contacts')
      const detailingRows = contacts.rows.sort(
        (a, b) => new Date(a.scheduled_start).getTime() - new Date(b.scheduled_start).getTime(),
      )
      setBookings(detailingRows)

      const groupIds = [...new Set(detailingRows.map((r) => r.visit_group_id).filter(Boolean))]
      if (groupIds.length) {
        const sibRows = await collectInChunks(groupIds, async (chunk, from, to) => {
          const { data, error: sibErr } = await supabase
            .from('bookings')
            .select('id, visit_group_id, status')
            .in('visit_group_id', chunk)
            .eq('is_archived', false)
            .range(from, to)
          if (sibErr) throw sibErr
          return data || []
        })
        const groupCounts = {}
        const seenSibs = new Set()
        for (const r of sibRows || []) {
          if (!r?.visit_group_id || !r?.id || seenSibs.has(r.id)) continue
          if (['cancelled', 'no_show'].includes(String(r.status || ''))) continue
          seenSibs.add(r.id)
          groupCounts[r.visit_group_id] = (groupCounts[r.visit_group_id] || 0) + 1
        }
        setAllVisitGroupCounts(groupCounts)
      } else {
        setAllVisitGroupCounts({})
      }
    } catch (err) {
      const msg = err?.message || 'Unable to load bookings'
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }, [branchScope, range.start, range.end, boardStatuses, datePreset])

  useEffect(() => {
    listBranches().then((rows) => {
      setBranches(rows || [])
      setForm((f) => {
        if (f.branch) return f
        const scoped = bookableBranches(rows || [], profile)
        return {
          ...f,
          branch: preferredBranchSlug(scoped) || pickDefaultBranchSlug(profile, scoped),
        }
      })
    }).catch(() => { })
    fetchServices()
      .then((rows) => setServices(rows || []))
      .catch(() => setServices([]))
  }, [profile])

  const formBranchOptions = useMemo(() => bookableBranches(branches, profile), [branches, profile])
  const staffNameById = useMemo(() => {
    const map = {}
    for (const s of [...(referralStaff || []), ...(detailers || [])]) {
      if (s?.id && s?.full_name) map[s.id] = s.full_name
    }
    return map
  }, [referralStaff, detailers])

  const branchNameBySlug = useMemo(
    () => Object.fromEntries((branches || []).map((b) => [b.slug, b.name || b.slug])),
    [branches],
  )
  const serviceSelectOptions = useMemo(() => {
    const seen = new Set()
    const base = []
    for (const s of formServices) {
      const key = String(s.name || s.slug || s.id).trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      base.push({ value: s.id, label: s.name })
    }
    // Keep the current service visible when editing a non-detailing historical row without duplicating by name.
    if (form.service_id && !base.some((s) => s.value === form.service_id)) {
      const orphan = services.find((s) => s.id === form.service_id)
      const orphanKey = String(orphan?.name || '').trim().toLowerCase()
      if (orphan && !seen.has(orphanKey)) {
        base.unshift({ value: orphan.id, label: orphan.name })
      }
    }
    return base
  }, [formServices, form.service_id, services])
  const branchSelectOptions = useMemo(
    () => formBranchOptions.map((b) => ({ value: b.slug, label: b.name || b.slug })),
    [formBranchOptions],
  )
  const canAssignBranch =
    profile?.role === ROLES.SALES ||
    profile?.role === ROLES.SUPER_ADMIN ||
    profile?.role === ROLES.ASSISTANT_SUPER_ADMIN ||
    profile?.role === ROLES.OPERATIONS_LEAD

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const loadRef = { current: load }
    loadRef.current = load
    const scheduleReload = createCoalescedReload(() => loadRef.current(), 450)
    const filter =
      typeof branchScope === 'string' && branchScope && branchScope !== 'all'
        ? `branch=eq.${branchScope}`
        : undefined
    const channel = supabase
      .channel(`booking-board-${JSON.stringify(branchScope)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings', ...(filter ? { filter } : {}) },
        scheduleReload,
      )
      .subscribe()
    return () => {
      scheduleReload.cancel()
      supabase.removeChannel(channel)
    }
  }, [load, branchScope])

  const grouped = useMemo(() => {
    const map = Object.fromEntries(COLUMNS.map((c) => [c.id, []]))
    const source = searchQuery.trim()
      ? bookings.filter((b) =>
        matchesBookingSmartSearch(
          {
            ...b,
            status_label: detailingBoardStatusLabel(b.status) || STATUS_LABELS[b.status],
          },
          searchQuery,
          branchNameBySlug,
        ),
      )
      : bookings
    for (const booking of source) {
      const key = map[booking.status] ? booking.status : 'pending'
      map[key].push(booking)
    }
    return map
  }, [bookings, searchQuery, branchNameBySlug])

  const calendarEvents = useMemo(
    () =>
      bookings.map((b) => {
        const start = new Date(b.scheduled_start)
        const end = b.scheduled_end ? new Date(b.scheduled_end) : new Date(start.getTime() + 60 * 60_000)
        return {
          id: b.id,
          title: bookingCalendarEventTitle(b),
          start,
          end,
          resource: b,
        }
      }),
    [bookings],
  )

  const filteredBookings = useMemo(() => {
    const searched = searchQuery.trim()
      ? bookings.filter((b) =>
        matchesBookingSmartSearch(
          {
            ...b,
            status_label: detailingBoardStatusLabel(b.status) || STATUS_LABELS[b.status],
          },
          searchQuery,
          branchNameBySlug,
        ),
      )
      : bookings
    return filterBookingList(searched, { status: statusFilter, kind: 'detailing' })
  }, [bookings, searchQuery, statusFilter, branchNameBySlug])

  const visitGroupCounts = useMemo(() => {
    const counts = {}
    for (const b of bookings) {
      if (!b.visit_group_id) continue
      counts[b.visit_group_id] = (counts[b.visit_group_id] || 0) + 1
    }
    for (const [gid, count] of Object.entries(allVisitGroupCounts)) {
      if (count > (counts[gid] || 0)) counts[gid] = count
    }
    return counts
  }, [bookings, allVisitGroupCounts])

  const sortedBookings = useMemo(
    () => sortBookingTableRows(filteredBookings, { ...tableSort, branchNames: branchNameBySlug }),
    [filteredBookings, tableSort, branchNameBySlug],
  )
  const tableSlice = useMemo(
    () => paginateBookingTableRows(sortedBookings, { page: tablePage, pageSize: tablePageSize }),
    [sortedBookings, tablePage, tablePageSize],
  )

  useEffect(() => {
    setTablePage(1)
  }, [searchQuery, statusFilter, tablePageSize, datePreset, branchFilter])

  useEffect(() => {
    if (tableSlice.page !== tablePage) setTablePage(tableSlice.page)
  }, [tableSlice.page, tablePage])

  function toggleTableSort(column) {
    setTableSort((prev) => (
      prev.key === column
        ? { key: column, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key: column, dir: 'asc' }
    ))
  }

  function floorNextAction(booking) {
    if (!canAdvanceStatus) return null
    const next = getBookingPrimaryNextStatus(booking.status, { canSeePayment, canCheckIn, detailingPipeline: true })
    if (next === 'confirmed' && !canAssignBranch) return null
    if (next === 'for_payment' && !canPushFinalCheckToPayment(profile)) return null
    return next
  }

  const setFloorStage = useCallback((stage) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('stage', stage)
      return next
    }, { replace: true })
  }, [setSearchParams])

  async function move(booking, status) {
    if (!canAdvanceStatus) return
    // Sales assigns a concrete branch when leaving Booking Placeholder.
    if (status === 'confirmed' && canAssignBranch) {
      setAssignBranchSlug(booking.branch || preferredBranchSlug(formBranchOptions) || '')
      setAssignBranchDialog(booking)
      return
    }
    // Crew assignment on start stays on Queue for TL/Admin; Sales advances status only.
    if (status === 'in_progress' && !formBookingsOnly) {
      setCrewLoading(true)
      setCrewDialog(booking)
      setCrewSelected([])
      try {
        const rows = await fetchPresentAssignableStaff(profile, booking.branch)
        setCrewOptions(rows)
      } catch (err) {
        toast.error(err.message || 'Unable to load present crew')
        setCrewDialog(null)
      } finally {
        setCrewLoading(false)
      }
      return
    }
    setStatusOutcome(booking?.completion_outcome || '')
    setStatusPhotoFiles([])
    setStatusDialog({ booking, status })
  }

  async function confirmStatusMove() {
    if (!statusDialog) return
    const { booking, status } = statusDialog
    const outcomeRequired = status === 'final_checking' || status === 'completed'
    if (outcomeRequired && !statusOutcome) {
      toast.error('Pick a completion outcome.')
      return
    }
    setStatusSaving(true)
    try {
      let notifyPhotos = false
      for (const file of statusPhotoFiles) {
        const path = bookingUpdateObjectPath(booking.id, file.name)
        if (!path) continue
        const { error: upErr } = await supabase.storage.from('booking-updates').upload(path, file, { upsert: false })
        if (upErr) {
          toast.error(upErr.message || 'Photo upload failed')
          return
        }
        notifyPhotos = true
      }
      const ok = await applyStatusMove(booking, status, {
        ...(statusOutcome ? { completion_outcome: statusOutcome } : {}),
        ...(notifyPhotos ? { notify_photos: true } : {}),
      })
      if (ok) setStatusDialog(null)
    } finally {
      setStatusSaving(false)
    }
  }

  async function confirmAssignBranch() {
    if (!assignBranchDialog) return
    if (!assignBranchSlug) {
      toast.error('Pick a branch.')
      return
    }
    setAssignBranchSaving(true)
    try {
      const ok = await applyStatusMove(assignBranchDialog, 'confirmed', { branch: assignBranchSlug })
      if (ok) setAssignBranchDialog(null)
    } finally {
      setAssignBranchSaving(false)
    }
  }

  async function applyStatusMove(booking, status, extra = {}) {
    const token = await getAccessTokenFresh()
    if (!token) {
      toast.error('Sign in required')
      return
    }
    const res = await fetch('/api/booking-status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ booking_id: booking.id, status, ...extra }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      toast.error(body.error || 'Unable to update booking')
      return false
    }
    const label = detailingBoardStatusLabel(status) || STATUS_LABELS[status] || status
    toast.success(
      status === 'cancelled'
        ? 'Booking cancelled'
        : `Moved to ${label}${body.notify?.sms?.ok ? ' · SMS sent' : ''}`,
    )
    // ponytail: Experience card create is best-effort — surface failure so ops don't hunt Planning
    if (body.experienceCard?.error) {
      toast.warning(`Experience ticket not created — ${String(body.experienceCard.error).slice(0, 120)}`)
    } else if (body.experienceCard?.id) {
      toast.message('Experience ticket opened on Planning → Experience')
    }
    load()
    return true
  }

  async function confirmCrewStart() {
    if (!crewDialog) return
    const freeIds = crewSelected.filter((id) => {
      const row = crewOptions.find((m) => m.id === id)
      return row && !row.is_busy_today
    })
    if (!freeIds.length) {
      toast.error('Select at least one present crew member who is not busy.')
      return
    }
    setCrewLoading(true)
    try {
      await assignStaff(
        {
          booking_id: crewDialog.id,
          status: crewDialog.status,
          service_pay_category: crewDialog.services?.pay_category || 'detailing',
        },
        freeIds,
      )
      if (crewDialog.status !== 'waiting') {
        await applyStatusMove(crewDialog, 'in_progress')
      } else {
        toast.success('Crew assigned · service started')
        load()
      }
      setCrewDialog(null)
    } catch (err) {
      toast.error(err.message || 'Unable to assign crew')
    } finally {
      setCrewLoading(false)
    }
  }

  function openCreate(prefill = {}) {
    const clean = prefill && !prefill.nativeEvent ? prefill : {}
    setEditing(null)
    const formBranches = formBranchOptions
    const defaultBranch =
      clean.branch ||
      (branchFilter !== 'all'
        ? branchFilter
        : preferredBranchSlug(formBranches) ||
        pickDefaultBranchSlug(profile, formBranches) ||
        formBranches[0]?.slug ||
        '')
    const slug = String(clean.serviceSlug || '').toLowerCase()
    const defaultService =
      (slug && formServices.find((s) => String(s.slug || '').toLowerCase() === slug)?.id) ||
      formServices[0]?.id ||
      ''
    const defaultSize = 'medium'
    const createPriceMinor = resolveServicePriceMinor(
      formServices.find((s) => s.id === defaultService),
      defaultSize,
    )
    setForm({
      ...emptyBooking,
      branch: defaultBranch,
      service_id: defaultService,
      vehicle_plate: clean.plate || '',
      customer_name: clean.customerName || '',
      customer_phone: clean.phone || '',
      vehicle_type: defaultSize,
      scheduled_start: `${todayISO()}T10:00`,
      price_pesos: createPriceMinor ? String(createPriceMinor / 100) : '',
    })
    setCustomerLookup({ loading: false, error: '', match: null })
    setFormOpen(true)
  }

  const bookedFromUrl = useRef(false)
  useEffect(() => {
    if (bookedFromUrl.current || !canCreate || !formServices.length) return
    const book = searchParams.get('book')
    const serviceSlug = searchParams.get('service')
    const plate = searchParams.get('plate')
    if (book !== '1' && !serviceSlug && !plate) return
    bookedFromUrl.current = true
    openCreate({
      serviceSlug: serviceSlug || 'paint-maintenance',
      plate: plate || '',
      customerName: searchParams.get('name') || '',
      phone: searchParams.get('phone') || '',
      branch: searchParams.get('branch') || '',
    })
    // ponytail: fire once from the URL; openCreate closes over current services.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canCreate, formServices, searchParams])

  // Queue deep link: /operations/bookings?open=<id>&from=queue opens the editor, closing returns to Queue.
  const openFromUrl = searchParams.get('open') || ''
  const openedFromUrl = useRef('')
  const returnToQueue = useRef(false)
  useEffect(() => {
    if (!openFromUrl || openedFromUrl.current === openFromUrl || (!canEdit && !canSchedule) || !services.length) return
    openedFromUrl.current = openFromUrl
    supabase
      .from('bookings')
      .select(BOOKING_ROW_SELECT)
      .eq('id', openFromUrl)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (error) return toast.error(error.message)
        if (!data || !isBookingBoardRow(data)) return toast.error('That ticket is not a detailing booking.')
        const contacts = await withBookingContacts(supabase, [data])
        if (contacts.error) toast.error(contacts.error.message || 'Unable to load customer contacts')
        returnToQueue.current = searchParams.get('from') === 'queue'
        openEdit(contacts.rows[0])
      })
    // ponytail: fire once per id; openEdit closes over current services.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFromUrl, canEdit, canSchedule, services])
  useEffect(() => {
    if (formOpen || !returnToQueue.current || statusDialog || assignBranchDialog || crewDialog) return
    returnToQueue.current = false
    navigate('/operations/queue')
  }, [formOpen, statusDialog, assignBranchDialog, crewDialog, navigate])

  async function lookupExistingCustomer(identifier) {
    const raw = String(identifier || '').trim()
    if (raw.length < 3) {
      setCustomerLookup({ loading: false, error: '', match: null })
      return
    }
    setCustomerLookup({ loading: true, error: '', match: null })
    try {
      const token = await getAccessTokenFresh()
      if (!token) {
        setCustomerLookup({ loading: false, error: 'Sign in required', match: null })
        return
      }
      const res = await fetch('/api/customer-auth-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ identifier, action: 'lookup', site_origin: window.location.origin }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setCustomerLookup({ loading: false, error: data.error || 'Lookup failed', match: null })
        return
      }
      const match = data.status === 'ready' || data.status === 'needs_password' ? data.customer || null : null
      setCustomerLookup({ loading: false, error: '', match })
      if (match) {
        setForm((f) => ({
          ...f,
          customer_id: match.id || null,
          customer_name: match.full_name || f.customer_name,
          customer_phone: match.phone || f.customer_phone,
        }))
      }
    } catch (err) {
      setCustomerLookup({ loading: false, error: String(err.message || err), match: null })
    }
  }

  function openEdit(booking) {
    setEditing(booking)
    setCustomerLookup({ loading: false, error: '', match: booking?.customer_id ? { id: booking.customer_id, full_name: booking.customer_name } : null })
    const split = splitBookedService(services, booking.service_id)
    setForm({
      customer_name: booking.customer_name || '',
      customer_phone: booking.customer_phone || '',
      customer_id: booking.customer_id || null,
      branch: booking.branch || '',
      scheduled_start: booking.scheduled_start ? booking.scheduled_start.slice(0, 16) : '',
      service_id: split.serviceId,
      package_id: split.packageId,
      vehicle_plate: booking.vehicle_plate || '',
      vehicle_make: booking.vehicle_make || '',
      vehicle_model: booking.vehicle_model || '',
      vehicle_type: normalizePricingSize(booking.vehicle_type),
      notes: booking.notes || '',
      referral_source: booking.referral_source || '',
      referred_by_name: booking.referred_by_name || '',
      referred_by_staff_id: booking.referred_by_staff_id || '',
      status: booking.status || 'pending',
      assigned_staff_id: booking.assigned_staff_id || '',
      price_pesos:
        booking.final_price_minor != null
          ? String(Number(booking.final_price_minor) / 100)
          : booking.price_minor != null
            ? String(Number(booking.price_minor) / 100)
            : '',
    })
    setFormOpen(true)
  }

  const formReadOnly =
    Boolean(editing) && !((canEdit || canSchedule) && canChangeTicketAtStatus(profile, editing.status))

  async function saveBooking(event) {
    event.preventDefault()
    if (saveBusyRef.current) return
    if (editing ? formReadOnly : !canCreate) return
    const make = form.vehicle_make.trim()
    const model = form.vehicle_model.trim()
    const parentId = form.service_id
    const packages = packagesForService(services, parentId)
    const serviceId = bookedDetailingServiceId(parentId, form.package_id, packages)
    if (!parentId || !formServices.some((s) => s.id === parentId)) {
      toast.error('Pick a detailing service: Ceramic, Paint Maintenance, Tint, or PPF.')
      return
    }
    if (!serviceId) {
      toast.error('Pick a package for this service.')
      return
    }
    if (!make || !model) {
      toast.error('Vehicle make and model are required.')
      return
    }
    const plateError = plateValidationError(form.vehicle_plate)
    if (plateError) {
      toast.error(plateError)
      return
    }
    if (!editing && formBookingsOnly && !['pending', 'confirmed'].includes(form.status)) {
      toast.error('New bookings start as Booking Placeholder or Assigned to Branch.')
      return
    }
    const referral = normalizeReferral({
      source: form.referral_source,
      name: form.referred_by_name,
      staff: referralStaff,
    })
    const referralError = referralRequiredError(referral) || friendCodeAccountError(referral, form.customer_id)
    if (referralError) {
      toast.error(referralError)
      return
    }
    saveBusyRef.current = true
    setSaving(true)
    const payload = {
      customer_name: form.customer_name.trim(),
      ...bookingPhonePatch(editing, form.customer_phone),
      customer_id: form.customer_id || null,
      branch: form.branch,
      scheduled_start: new Date(form.scheduled_start).toISOString(),
      service_id: serviceId,
      vehicle_plate: form.vehicle_plate.trim().toUpperCase() || null,
      vehicle_make: make,
      vehicle_model: model,
      vehicle_type: normalizePricingSize(form.vehicle_type),
      notes: form.notes.trim() || null,
      referral_source: referral.referral_source,
      referred_by_name: referral.referred_by_name,
      referred_by_staff_id: referral.referred_by_staff_id,
    }
    if (canEditServicePrice && form.price_pesos !== '') {
      const pesos = Number(String(form.price_pesos).replace(/,/g, ''))
      if (Number.isFinite(pesos) && pesos >= 0) {
        payload.final_price_minor = Math.round(pesos * 100)
        payload.price_minor = Math.round(pesos * 100)
      }
    }
    // Status changes write queue_events (can_manage_branch). Sales is not a queue manager —
    // create may set pending/confirmed; edits keep status and use board advance actions.
    payload.assigned_staff_id = form.assigned_staff_id || null
    const dateMoved =
      Boolean(editing) && String(editing.scheduled_start || '').slice(0, 16) !== String(form.scheduled_start || '')
    if (dateMoved && editing.reschedule_requested_at) payload.reschedule_requested_at = null
    if (!editing) payload.status = 'confirmed'
    else if (canSchedule && ['pending', 'confirmed'].includes(editing.status || form.status)) payload.status = 'confirmed'
    const scheduleChanged =
      !editing ||
      String(editing.scheduled_start || '').slice(0, 16) !== String(form.scheduled_start || '') ||
      String(editing.assigned_staff_id || '') !== String(form.assigned_staff_id || '')
    const { data: saved, error } = editing
      ? await supabase.from('bookings').update(payload).eq('id', editing.id).select('id').single()
      : await supabase.from('bookings').insert(payload).select('id').single()
    if (!error && scheduleChanged && saved?.id) {
      const token = await getAccessTokenFresh()
      if (token) {
        await fetch('/api/notify-booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ booking_id: saved.id, status: 'confirmed' }),
        }).catch(() => null)
      }
    }
    saveBusyRef.current = false
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(editing ? 'Final schedule saved. The customer is notified.' : 'Booking confirmed. The customer is notified.')
    setFormOpen(false)
    load()
  }

  function archiveBooking(booking) {
    if (formBookingsOnly) {
      toast.error('Cancel with a reason — archive is Admin only.')
      return
    }
    if (!canEdit) return
    setArchiveTarget(booking)
  }

  async function confirmArchiveBooking() {
    if (!archiveTarget || !canEdit) return
    setArchiveBusy(true)
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ is_archived: true })
        .eq('id', archiveTarget.id)
        .select('id')
        .single()
      if (error) {
        toast.error(error.message)
      } else {
        toast.success('Booking archived')
        setArchiveTarget(null)
        load()
      }
    } finally {
      setArchiveBusy(false)
    }
  }

  if (!canAccessBookingBoard(profile)) return <Navigate to="/operations/access-denied" replace />
  if (requiresTeamLeadBranchSetup(profile)) {
    return (
      <section className="rounded-2xl border border-amber-600/30 bg-amber-500/10 p-6 text-amber-950 dark:text-amber-100" role="alert">
        <h1 className="text-lg font-semibold">Branch setup required</h1>
        <p className="mt-1 text-sm">
          Ask Super Admin to assign your branch before viewing bookings.
        </p>
      </section>
    )
  }

  const branchOptions = canSeeAllBranches(profile)
    ? [{ slug: 'all', name: 'All branches' }, ...formBranchOptions]
    : (getBranchScopeList(profile) || []).map((slug) => ({
      slug,
      name: branches.find((b) => b.slug === slug)?.name || slug,
    }))

  const filterBranchItems = selectItems(branchOptions.map((b) => ({ value: b.slug, label: b.name })))
  const formBranchItems = selectItems(branchSelectOptions)
  const formServiceItems = selectItems(serviceSelectOptions)
  const formStatusItems = selectItems(visibleColumns.map((c) => ({ value: c.id, label: c.label })))
  const datePresetItems = selectItems([
    { value: 'all', label: 'All dates' },
    { value: 'today', label: 'Today' },
    { value: 'specific', label: 'Specific date' },
    { value: 'upcoming', label: 'Upcoming' },
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
    { value: 'year', label: 'This year' },
    { value: 'custom', label: 'Custom range' },
  ])
  const statusFilterItems = selectItems([
    { value: 'all', label: 'All statuses' },
    ...visibleColumns.map((c) => ({ value: c.id, label: c.label })),
  ])
  const editingNext = editing ? floorNextAction(editing) : null
  const rangeLabel =
    datePreset === 'all'
      ? 'All dates'
      : datePreset === 'upcoming'
        ? 'Upcoming'
        : !range.start || !range.end
          ? 'All dates'
          : range.start === range.end
            ? range.start
            : `${range.start} → ${range.end}`

  const bookingGuide = (
    <OpsGuideCard
      title="How bookings work"
      description="Multi-day detailing jobs stay visible until release or cancel. Wash and packages use Queue."
      steps={BOOKING_WORKFLOW_STEPS}
      stepIcons={{
        'detailing-only': Sparkles,
        'open-until-done': CalendarDays,
        advance: ClipboardList,
        'pos-handoff': Send,
        maintenance: Wrench,
      }}
    />
  )

  return (
    <OpsPageShell
      className="hakum-bookings bk-page"
      eyebrow="Hakum Auto Care"
      title="Detailing Board"
      description={
        isBranchAdmin(profile)
          ? 'Detailing pipeline (view only) · check in paint-maintenance arrivals'
          : isMarketing
            ? 'Read-only detailing pipeline · ceramic · tint · PPF · paint maintenance'
            : formBookingsOnly
              ? 'Detailing pipeline · ceramic · tint · PPF · wash stays on Queue'
              : `${rangeLabel} · detailing only`
      }
      icon={CalendarDays}
      meta={floorLayout ? null : <span className="tabular-nums">{rangeLabel}</span>}
      actions={
        <>
          <div className="bk-search-wrap w-full sm:w-64">
            <Label htmlFor="bk-smart-search" className="sr-only">Search bookings</Label>
            <Input
              id="bk-smart-search"
              type="search"
              className="bk-smart-search min-h-11 w-full"
              placeholder="Search name, phone, plate, branch…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoComplete="off"
            />
          </div>
          {(canSeeAllBranches(profile) || branchOptions.length > 1) && (
            <Select value={branchFilter} onValueChange={setBranchFilter} items={filterBranchItems}>
              <SelectTrigger className="min-h-11 w-full cursor-pointer sm:w-44" aria-label="Filter by branch">
                <SelectValue placeholder="Branch" />
              </SelectTrigger>
              <SelectContent>
                {branchOptions.map((b) => <SelectItem key={b.slug} value={b.slug}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Select value={datePreset} onValueChange={setDatePreset} items={datePresetItems}>
            <SelectTrigger className="min-h-11 w-full cursor-pointer sm:w-40" aria-label="Date range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All dates</SelectItem>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="specific">Specific date</SelectItem>
              <SelectItem value="upcoming">Upcoming</SelectItem>
              <SelectItem value="week">This week</SelectItem>
              <SelectItem value="month">This month</SelectItem>
              <SelectItem value="year">This year</SelectItem>
              <SelectItem value="custom">Custom range</SelectItem>
            </SelectContent>
          </Select>
          {datePreset === 'specific' && (
            <Input
              type="date"
              className="min-h-11 w-full sm:w-40 cursor-pointer"
              aria-label="Specific date"
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
            />
          )}
          {datePreset === 'custom' && (
            <>
              <Input type="date" className="min-h-11 w-full sm:w-36" aria-label="Start date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              <Input type="date" className="min-h-11 w-full sm:w-36" aria-label="End date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
            </>
          )}
          {canCreate && (
            <Button type="button" className="min-h-11 w-full cursor-pointer sm:w-auto" onClick={() => openCreate()}>
              New booking
            </Button>
          )}
        </>
      }
    >
      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>{loadError}</span>
          <Button type="button" variant="outline" size="sm" onClick={load} disabled={loading}>
            {loading ? 'Retrying…' : 'Retry'}
          </Button>
        </div>
      ) : null}

      {floorLayout ? null : bookingGuide}

      <Tabs
        value={tab}
        onValueChange={(next) => {
          setSearchParams(
            (prev) => {
              const p = new URLSearchParams(prev)
              if (next === 'board') p.delete('tab')
              else p.set('tab', next)
              return p
            },
            { replace: true },
          )
        }}
        className="min-w-0 flex flex-col gap-4"
      >
        <OpsTabList tabs={shellTabs} aria-label="Bookings views" />

        <TabsContent value="board" className="mt-4 min-w-0">
          {floorLayout ? (
            <BookingFloorBoard
              columns={visibleColumns}
              grouped={grouped}
              bookings={bookings}
              stage={floorStage}
              onStageChange={setFloorStage}
              searchQuery={searchQuery}
              branchFilter={branchFilter}
              branchNameBySlug={branchNameBySlug}
              nextActionFor={floorNextAction}
              onAdvance={move}
              onOpen={canEdit || canEditServicePrice || canSchedule || canAdvanceStatus ? openEdit : null}
              onArrived={load}
              readOnlyHint={isTeamLead ? 'Payment handoff happens at POS.' : 'View only — Team Lead moves stages.'}
            />
          ) : (
            <div className="bk-board">
              <div className="bk-board-toolbar">
                <p className="bk-board-hint">
                  {canEdit || canEditServicePrice || canSchedule || canAdvanceStatus
                    ? 'Tap a card to open it. Tap a stage chip to focus or jump.'
                    : 'View only. Tap a stage chip to focus or jump.'}
                </p>
                <div className="bk-board-controls">
                  <button
                    type="button"
                    className={cn('bk-status-chip', showEmptyLanes && 'bk-status-chip-active')}
                    aria-pressed={showEmptyLanes}
                    onClick={() => setShowEmptyLanes((v) => !v)}
                  >
                    <span>{showEmptyLanes ? 'Hide empty' : `Show empty (${visibleColumns.filter((c) => !grouped[c.id]?.length).length})`}</span>
                  </button>
                  <div className="bk-seg-group" role="group" aria-label="Board layout">
                    <button
                      type="button"
                      className={cn('bk-seg-btn', boardLayout === 'grid' && 'is-active')}
                      aria-pressed={boardLayout === 'grid'}
                      onClick={() => setBoardLayout('grid')}
                    >
                      <LayoutGrid className="size-3.5" aria-hidden="true" />
                      <span>Grid</span>
                    </button>
                    <button
                      type="button"
                      className={cn('bk-seg-btn', boardLayout === 'columns' && 'is-active')}
                      aria-pressed={boardLayout === 'columns'}
                      onClick={() => setBoardLayout('columns')}
                    >
                      <Columns3 className="size-3.5" aria-hidden="true" />
                      <span>Columns</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="bk-status-strip" role="toolbar" aria-label="Filter bookings by status">
                <button
                  type="button"
                  className={cn('bk-status-chip', focusedBoardStatus === 'all' && 'bk-status-chip-active')}
                  aria-pressed={focusedBoardStatus === 'all'}
                  onClick={() => setBoardFilter('all')}
                >
                  <span>All</span>
                  <span className="bk-status-chip-count">
                    {visibleColumns.reduce((sum, col) => sum + (grouped[col.id]?.length || 0), 0)}
                  </span>
                </button>
                {visibleColumns.map((col) => {
                  const active = focusedBoardStatus === col.id
                  const n = grouped[col.id]?.length || 0
                  return (
                    <button
                      key={col.id}
                      type="button"
                      className={cn('bk-status-chip', active && 'bk-status-chip-active')}
                      aria-pressed={active}
                      aria-controls={bookingLaneDomId(col.id)}
                      onClick={() => {
                        const next = active ? 'all' : col.id
                        setBoardFilter(next)
                        if (n === 0 && next !== 'all') setShowEmptyLanes(true)
                        if (next !== 'all') scrollBookingLaneIntoView(col.id)
                      }}
                    >
                      <span>{col.shortLabel || col.label}</span>
                      <span className="bk-status-chip-count">{n}</span>
                    </button>
                  )
                })}
              </div>

              {(() => {
                const anyPopulated = visibleColumns.some((c) => (grouped[c.id]?.length || 0) > 0)
                const columnsToRender = visibleColumns.filter((col) => {
                  const count = grouped[col.id]?.length || 0
                  if (focusedBoardStatus !== 'all') {
                    return boardLayout === 'columns' ? (showEmptyLanes || !anyPopulated || count > 0 || col.id === focusedBoardStatus) : col.id === focusedBoardStatus
                  }
                  return showEmptyLanes || !anyPopulated || count > 0
                })
                const canOpenCard = canEdit || canEditServicePrice || canSchedule || canAdvanceStatus
                const hideCardPrice = isInvestor(profile)
                return (
                  <div
                    className={cn('booking-lane-board', boardLayout === 'grid' && 'bk-board-grid')}
                    role="region"
                    aria-label="Booking columns"
                  >
                    {columnsToRender.map((col) => {
                      const laneFocused = focusedBoardStatus === 'all' || col.id === focusedBoardStatus
                      return (
                        <section
                          key={col.id}
                          id={bookingLaneDomId(col.id)}
                          className={cn('floor-lane', laneFocused ? 'bk-lane-focused' : 'bk-lane-dimmed')}
                          aria-label={`${col.label} column`}
                          aria-current={col.id === focusedBoardStatus ? 'true' : undefined}
                        >
                          <div className="mb-2 flex items-start justify-between gap-1">
                            <h2 className="floor-lane-title font-bold text-muted-foreground uppercase" title={col.label}>
                              {col.shortLabel || col.label}
                            </h2>
                            <Badge variant="secondary" className="shrink-0 tabular-nums text-[10px]">{grouped[col.id].length}</Badge>
                          </div>
                          <div className="floor-lane-body">
                            {grouped[col.id].map((booking) => (
                              <BookingStageTicket
                                key={booking.id}
                                booking={booking}
                                variant="lane"
                                tone={col.tone}
                                canOpen={canOpenCard}
                                onOpen={openEdit}
                                branchName={branchNameBySlug[booking.branch]}
                                staffName={booking.assigned_staff_id ? staffNameById[booking.assigned_staff_id] : ''}
                                visitGroupCount={booking.visit_group_id ? (visitGroupCounts[booking.visit_group_id] || 1) : 1}
                                showPrice={!hideCardPrice}
                              />
                            ))}
                            {!grouped[col.id].length && (
                              <p className="rounded-xl border border-dashed border-border bg-background/50 p-3 text-center text-sm text-muted-foreground">
                                Empty
                              </p>
                            )}
                          </div>
                        </section>
                      )
                    })}
                  </div>
                )
              })()}
            </div>
          )}
        </TabsContent>

        <TabsContent value="table" className="mt-4 min-w-0">
          <div className="bk-table">
            <div className="bk-table-toolbar">
              <div className="min-w-0">
                <p className="bk-table-count">
                  {tableSlice.total} booking{tableSlice.total === 1 ? '' : 's'}
                </p>
                <p className="bk-table-range">
                  {rangeLabel}
                  {searchQuery.trim() ? ` · “${searchQuery.trim()}”` : ''}
                </p>
              </div>
              <div className="bk-table-toolbar-filters">
                <Label htmlFor="bk-status-filter" className="sr-only">Status filter</Label>
                <Select value={statusFilter} onValueChange={setStatusFilter} items={statusFilterItems}>
                  <SelectTrigger id="bk-status-filter" className="min-h-11 w-full cursor-pointer sm:w-48" aria-label="Filter by status">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    {visibleColumns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="inline-flex min-h-11 items-center rounded-md border border-border bg-muted/40 px-3 text-xs font-medium text-muted-foreground">
                  Detailing (ceramic · tint · PPF)
                </span>
              </div>
            </div>

            <Table className="bk-data-grid" aria-label="Bookings ledger">
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <BookingTableSortButton label="Customer" column="customer" sort={tableSort} onSort={toggleTableSort} />
                  </TableHead>
                  <TableHead>
                    <BookingTableSortButton label="Vehicle" column="vehicle" sort={tableSort} onSort={toggleTableSort} />
                  </TableHead>
                  <TableHead>
                    <BookingTableSortButton label="Service" column="service" sort={tableSort} onSort={toggleTableSort} />
                  </TableHead>
                  <TableHead>
                    <BookingTableSortButton label="Branch" column="branch" sort={tableSort} onSort={toggleTableSort} />
                  </TableHead>
                  <TableHead>
                    <BookingTableSortButton label="Start" column="start" sort={tableSort} onSort={toggleTableSort} />
                  </TableHead>
                  <TableHead>
                    <BookingTableSortButton label="Status" column="status" sort={tableSort} onSort={toggleTableSort} />
                  </TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tableSlice.rows.map((b) => {
                  const next = floorNextAction(b)
                  const tone = visibleColumns.find((c) => c.id === b.status)?.tone
                  return (
                    <TableRow key={b.id}>
                      <TableCell>
                        <div className="font-semibold text-foreground">{b.customer_name}</div>
                        <div className="text-xs text-muted-foreground">{formatCustomerContactDisplay(b.customer_phone, profile)}</div>
                      </TableCell>
                      <TableCell className="text-foreground">{bookingVehicleText(b)}</TableCell>
                      <TableCell className="font-medium text-primary">
                        <div>{bookingServiceText(b) || '—'}</div>
                        {b.visit_group_id && (visitGroupCounts[b.visit_group_id] || 1) > 1 ? (
                          <div className="mt-0.5 text-[11px] font-medium text-muted-foreground" title="Part of a multi-service visit">
                            Visit · {visitGroupCounts[b.visit_group_id]} svc
                          </div>
                        ) : null}
                        {b.notes?.trim() ? (
                          <div className="mt-1 flex items-start gap-1 text-xs font-normal text-amber-800 dark:text-amber-300" title={b.notes}>
                            <span className="shrink-0 rounded bg-amber-500/15 px-1 py-0.5 text-[10px] font-bold uppercase text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">Note</span>
                            <span className="line-clamp-1 break-words">{b.notes}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] font-normal text-muted-foreground/60">No notes</div>
                        )}
                      </TableCell>
                      <TableCell className="capitalize text-foreground">{branchNameBySlug[b.branch] || b.branch}</TableCell>
                      <TableCell className="tabular-nums text-foreground">{bookingTableWhen(b.scheduled_start)}</TableCell>
                      <TableCell>
                        <span className={cn('bk-status-pill', tone)}>
                          {detailingBoardStatusLabel(b.status) || STATUS_LABELS[b.status] || b.status}
                        </span>
                        {b.reschedule_requested_at ? (
                          <div className="mt-1 text-xs text-foreground">Call to reschedule</div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="bk-table-actions">
                          {canAdvanceStatus && next ? (
                            <Button type="button" className="min-h-11 cursor-pointer" onClick={() => move(b, next)}>
                              {BOOKING_PRIMARY_ACTION_LABELS[next] || next}
                            </Button>
                          ) : null}
                          {canEditServicePrice ? (
                            <Button type="button" variant="outline" className="min-h-11 cursor-pointer" onClick={() => openEdit(b)}>
                              {(canEdit || canSchedule) && canChangeTicketAtStatus(profile, b.status) ? 'Edit' : 'View'}
                            </Button>
                          ) : null}
                          {canEdit && !formBookingsOnly ? (
                            <Button type="button" variant="ghost" className="min-h-11 cursor-pointer" onClick={() => archiveBooking(b)}>
                              Archive
                            </Button>
                          ) : null}
                          {canCancelForm && b.status !== 'cancelled' && b.status !== 'completed' ? (
                            <Button type="button" variant="ghost" className="min-h-11 cursor-pointer text-destructive" onClick={() => setCancelTarget(b)}>
                              Cancel
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {!tableSlice.total ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                      No bookings match this search and date range.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>

            <BookingPager
              slice={tableSlice}
              pageSize={tablePageSize}
              onPageSize={setTablePageSize}
              onPage={setTablePage}
            />
          </div>
        </TabsContent>

        <TabsContent value="calendar" className="mt-4">
          <Card className="overflow-hidden">
            <CardContent className="p-3 sm:p-4">
              <div className="booking-calendar planning-calendar min-h-[28rem] text-foreground [&_.rbc-toolbar]:mb-3 [&_.rbc-toolbar_button]:min-h-10 [&_.rbc-toolbar_button]:cursor-pointer [&_.rbc-toolbar_button]:rounded-md [&_.rbc-toolbar_button]:border [&_.rbc-toolbar_button]:border-border [&_.rbc-toolbar_button]:bg-background [&_.rbc-toolbar_button]:px-3 [&_.rbc-toolbar_button]:text-foreground [&_.rbc-month-view]:rounded-xl [&_.rbc-month-view]:border [&_.rbc-month-view]:border-border [&_.rbc-time-header]:min-h-12 [&_.rbc-time-header-content_.rbc-header]:min-h-11 [&_.rbc-time-header-content_.rbc-header]:flex [&_.rbc-time-header-content_.rbc-header]:items-center [&_.rbc-time-header-content_.rbc-header]:justify-center [&_.rbc-header]:border-border [&_.rbc-header]:bg-muted/50 [&_.rbc-header]:py-2 [&_.rbc-header]:text-xs [&_.rbc-header]:font-semibold [&_.rbc-header]:text-foreground [&_.rbc-off-range-bg]:bg-muted/30 [&_.rbc-today]:bg-primary/5 [&_.rbc-event]:border-0 [&_.rbc-time-content]:border-border [&_.rbc-timeslot-group]:border-border [&_.rbc-day-bg]:border-border [&_.rbc-month-row]:border-border [&_.rbc-label]:text-muted-foreground">
                <BigCalendar
                  localizer={localizer}
                  events={calendarEvents}
                  date={calDate}
                  onNavigate={setCalDate}
                  view={calView}
                  onView={setCalView}
                  views={[Views.MONTH, Views.WEEK, Views.DAY, Views.AGENDA]}
                  dayLayoutAlgorithm="no-overlap"
                  eventPropGetter={bookingCalendarEventPropGetter}
                  formats={{
                    dayFormat: (date, culture, loc) => loc.format(date, 'EEE M/d', culture),
                    dayHeaderFormat: (date, culture, loc) => loc.format(date, 'EEE MMM d', culture),
                  }}
                  style={{ minHeight: 420 }}
                  onSelectEvent={(ev) => (canEdit || canEditServicePrice || canSchedule || canAdvanceStatus) && openEdit(ev.resource)}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="maintenance" className="mt-4 min-w-0">
          <DetailingMaintenancePanel branchFilter={branchFilter} canCreateBooking={canCreate} onArrived={load} />
        </TabsContent>
      </Tabs>

      {floorLayout ? bookingGuide : null}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
          // A read-only form has no field to focus. Start at the title, not at Close at the bottom.
          initialFocus={() => (formReadOnly ? formTitleRef.current : true)}
        >
          <DialogHeader>
            <DialogTitle ref={formTitleRef} tabIndex={-1} className="outline-none">
              {editing ? (formReadOnly ? 'Booking details' : 'Edit booking') : 'New booking'}
            </DialogTitle>
          </DialogHeader>
          {(() => {
            const canSaveForm = !formReadOnly
            const finishedWord = editing?.status === 'cancelled' ? 'cancelled' : 'paid'
            const canEditFullFields = !editing || canEditServicePrice
            return (
              <form
                onSubmit={saveBooking}
                className={cn('grid gap-3', formReadOnly && '[&_input:disabled]:opacity-60 [&_select:disabled]:opacity-60')}
              >
                {editing && isFinishedTicket(editing.status) ? (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-100">
                    {!canSaveForm
                      ? `This job is ${finishedWord}. Only a Super Admin can change it.`
                      : finishedWord === 'paid'
                        ? 'This job is paid. Changing it here does not change the sale, so the job and sale may no longer match.'
                        : 'This job is cancelled. Only change it to correct a mistake.'}
                  </p>
                ) : null}
                <fieldset disabled={!canSaveForm || !canEditFullFields} className="grid min-w-0 gap-3 border-0 p-0">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-lookup">Find existing customer (phone, plate, or email)</Label>
                    <Input
                      id="bk-lookup"
                      type="search"
                      placeholder="Type to search existing customers"
                      onChange={(e) => lookupExistingCustomer(e.target.value)}
                      aria-describedby="bk-lookup-help"
                    />
                    <p id="bk-lookup-help" className="text-xs text-muted-foreground">
                      {customerLookup.loading
                        ? 'Searching…'
                        : customerLookup.error
                          ? customerLookup.error
                          : customerLookup.match
                            ? `Linked to ${customerLookup.match.full_name || customerLookup.match.phone || 'a saved customer'}`
                            : 'New customer — leave blank to create a fresh CRM row on save.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-name">Customer name</Label>
                    <Input id="bk-name" required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
                  </div>
                  <ReferralSourceFields
                    source={form.referral_source}
                    name={form.referred_by_name}
                    staffId={form.referred_by_staff_id}
                    staff={referralStaff}
                    accountError={friendCodeAccountError({ referral_source: form.referral_source }, form.customer_id)}
                    onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
                  />
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-phone">Phone</Label>
                    <Input id="bk-phone" value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label>Branch</Label>
                    <Select
                      disabled={!canSaveForm || !canEditFullFields}
                      value={form.branch || undefined}
                      onValueChange={(branch) => setForm({ ...form, branch })}
                      items={formBranchItems}
                    >
                      <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Pick a branch" /></SelectTrigger>
                      <SelectContent>
                        {branchSelectOptions.map((b) => (
                          <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label>Service</Label>
                    <Select
                      disabled={!canSaveForm || !canEditFullFields}
                      value={form.service_id || undefined}
                      onValueChange={(service_id) => {
                        const svc = formServices.find((s) => s.id === service_id)
                        const minor = resolveServicePriceMinor(svc, form.vehicle_type)
                        setForm((f) => ({
                          ...f,
                          service_id,
                          package_id: '',
                          price_pesos: minor ? String(minor / 100) : f.price_pesos,
                        }))
                      }}
                      items={formServiceItems}
                    >
                      <SelectTrigger className="cursor-pointer" aria-label="Service">
                        <SelectValue placeholder={formServices.length ? 'Select detailing service' : 'No detailing services loaded'} />
                      </SelectTrigger>
                      <SelectContent>
                        {serviceSelectOptions.map((s) => (
                          <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {(formBookingsOnly) ? (
                      <p className="text-xs text-muted-foreground">
                        Detailing · Ceramic, Paint Maintenance, Tint, PPF — Ceramic/PPF start a 6‑month paint-maintenance reminder
                      </p>
                    ) : null}
                  </div>
                  {packagesForService(services, form.service_id).length ? (
                    <div className="flex flex-col gap-2">
                      <Label>Package</Label>
                      <Select
                        disabled={!canSaveForm || !canEditFullFields}
                        value={form.package_id || undefined}
                        onValueChange={(package_id) => {
                          const pkg = packagesForService(services, form.service_id).find((row) => row.id === package_id)
                          const pesos = pkg && Number(pkg.price_minor) > 0 ? String(Number(pkg.price_minor) / 100) : ''
                          setForm((f) => ({
                            ...f,
                            package_id,
                            price_pesos: pesos || f.price_pesos,
                          }))
                        }}
                        items={packagesForService(services, form.service_id).map((row) => ({ value: row.id, label: row.name }))}
                      >
                        <SelectTrigger className="cursor-pointer" aria-label="Package">
                          <SelectValue placeholder="Select package" />
                        </SelectTrigger>
                        <SelectContent>
                          {packagesForService(services, form.service_id).map((row) => (
                            <SelectItem key={row.id} value={row.id}>
                              {row.name}{Number(row.price_minor) > 0 ? '' : ' · Ask for price'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                </fieldset>
                {editing?.reschedule_requested_at ? (
                  <p className="text-sm text-foreground" role="status">
                    This customer asked to reschedule. Call them, then set the new day below. They cannot pick a date themselves.
                  </p>
                ) : null}
                <fieldset disabled={!canSaveForm} className="grid min-w-0 gap-3 border-0 p-0">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-start">Final schedule</Label>
                    <Input id="bk-start" type="datetime-local" required value={form.scheduled_start} onChange={(e) => setForm({ ...form, scheduled_start: e.target.value })} />
                    <p className="text-xs text-muted-foreground">
                      Call the customer first, then set the day you agreed. Saving sends a text, an in-app notice, and a phone notification.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-specialist">Specialist</Label>
                    <Input
                      id="bk-specialist"
                      list="bk-specialist-list"
                      value={detailers.find((row) => row.id === form.assigned_staff_id)?.full_name || form.specialist_name || ''}
                      placeholder="Who will do this job"
                      onChange={(e) => {
                        const name = e.target.value
                        const match = detailers.find((row) => row.full_name === name)
                        setForm((current) => ({
                          ...current,
                          specialist_name: name,
                          assigned_staff_id: match?.id || '',
                        }))
                      }}
                    />
                    <datalist id="bk-specialist-list">
                      {detailers.map((row) => (
                        <option key={row.id} value={row.full_name} />
                      ))}
                    </datalist>
                    <p className="text-xs text-muted-foreground">Shown in the confirmation text once this booking is confirmed.</p>
                  </div>
                </fieldset>
                <fieldset disabled={!canSaveForm || !canEditFullFields} className="grid min-w-0 gap-3 border-0 p-0">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-2 sm:col-span-2">
                      <Label htmlFor="bk-plate">Plate / sticker</Label>
                      <Input id="bk-plate" required value={form.vehicle_plate} onChange={(e) => setForm({ ...form, vehicle_plate: e.target.value.toUpperCase() })} placeholder="ABC 1234" />
                      <p className="text-xs text-muted-foreground">{PLATE_FIELD_HINT}</p>
                    </div>
                    <VehicleMakeModelFields
                      make={form.vehicle_make}
                      model={form.vehicle_model}
                      onMakeChange={(vehicle_make) => setForm((f) => ({ ...f, vehicle_make }))}
                      onModelChange={(vehicle_model) => setForm((f) => ({ ...f, vehicle_model }))}
                      onSizeSuggest={(size) => {
                        const vehicle_type = normalizePricingSize(size)
                        const svc = formServices.find((s) => s.id === form.service_id)
                        const minor = resolveServicePriceMinor(svc, vehicle_type)
                        setForm((f) => ({
                          ...f,
                          vehicle_type,
                          price_pesos: minor ? String(minor / 100) : f.price_pesos,
                        }))
                      }}
                      variant="crm"
                      makeLabel="Make"
                      modelLabel="Model"
                    />
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="bk-size">Car size</Label>
                      <select
                        id="bk-size"
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                        value={form.vehicle_type || 'medium'}
                        onChange={(e) => {
                          const vehicle_type = normalizePricingSize(e.target.value)
                          const svc = formServices.find((s) => s.id === form.service_id)
                          const minor = resolveServicePriceMinor(svc, vehicle_type)
                          setForm((f) => ({
                            ...f,
                            vehicle_type,
                            price_pesos: minor ? String(minor / 100) : f.price_pesos,
                          }))
                        }}
                      >
                        {PRICING_SIZES.map((sz) => (
                          <option key={sz.slug} value={sz.slug}>
                            {sz.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-muted-foreground">Auto-fills from make and model. Override if this visit prices differently.</p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-price">Price (PHP)</Label>
                    <Input
                      id="bk-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price_pesos}
                      onChange={(e) => setForm({ ...form, price_pesos: e.target.value })}
                      placeholder="Optional · Sales overrides"
                    />
                    <p className="text-xs text-muted-foreground">Service and price changes stay with Sales.</p>
                  </div>
                </fieldset>
                <fieldset disabled={!canSaveForm} className="grid min-w-0 gap-3 border-0 p-0">
                  <div className="flex flex-col gap-2">
                    <Label>Status</Label>
                    {editing && formBookingsOnly ? (
                      <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
                        {detailingBoardStatusLabel(form.status) || form.status}
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          Use Advance below to move this booking. Additional services stay with Sales.
                        </span>
                      </p>
                    ) : (
                      <Select disabled={!canSaveForm} value={form.status} onValueChange={(status) => setForm({ ...form, status })} items={formStatusItems}>
                        <SelectTrigger className="cursor-pointer"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {visibleColumns.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="bk-notes">Notes</Label>
                    <Textarea id="bk-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                  </div>
                </fieldset>
                {editing && canApplyVoucher && !editing.promo_voucher_id && !['completed', 'cancelled'].includes(editing.status) ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <label className="grid flex-1 gap-1.5">
                      <Label htmlFor="bk-voucher">Voucher code</Label>
                      <Input
                        id="bk-voucher"
                        value={voucherCode}
                        onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                        placeholder="Customer shows this code"
                        autoComplete="off"
                        maxLength={16}
                        className="uppercase"
                      />
                    </label>
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-11"
                      disabled={voucherBusy || !voucherCode.trim()}
                      onClick={async () => {
                        setVoucherBusy(true)
                        try {
                          const { data, error } = await supabase.rpc('apply_booking_promo_voucher', {
                            p_booking_id: editing.id,
                            p_code: voucherCode,
                          })
                          if (error) throw error
                          if (data && data.ok === false) throw new Error(data.error || 'Voucher not applied')
                          toast.success(`Voucher ${data.code} applied`)
                          setVoucherCode('')
                          setEditing({ ...editing, promo_voucher_id: data.voucher_id, final_price_minor: data.final_price_minor })
                          setForm({ ...form, price_pesos: data.final_price_minor != null ? String(Number(data.final_price_minor) / 100) : form.price_pesos })
                          await load()
                        } catch (err) {
                          toast.error(err.message)
                        } finally {
                          setVoucherBusy(false)
                        }
                      }}
                    >
                      {voucherBusy ? 'Applying…' : 'Apply voucher'}
                    </Button>
                  </div>
                ) : null}
                {editing ? (
                  <div className="bk-edit-stage-actions">
                    {canAdvanceStatus && editingNext ? (
                      <Button
                        type="button"
                        className="min-h-11 w-full cursor-pointer sm:w-auto"
                        onClick={() => {
                          setFormOpen(false)
                          move(editing, editingNext)
                        }}
                      >
                        {BOOKING_PRIMARY_ACTION_LABELS[editingNext] || 'Advance'}
                      </Button>
                    ) : null}
                    {canCancelForm && editing.status !== 'cancelled' && editing.status !== 'completed' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 w-full cursor-pointer text-destructive sm:w-auto"
                        onClick={() => {
                          setFormOpen(false)
                          setCancelTarget(editing)
                        }}
                      >
                        Cancel booking
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <DialogFooter>
                  <Button type="button" variant="outline" className="cursor-pointer" onClick={() => setFormOpen(false)}>
                    {canSaveForm ? 'Cancel' : 'Close'}
                  </Button>
                  {canSaveForm ? (
                    <Button type="submit" className="cursor-pointer" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
                  ) : null}
                </DialogFooter>
              </form>
            )
          })()}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(assignBranchDialog)}
        onOpenChange={(open) => {
          if (!open) setAssignBranchDialog(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign to branch</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Send {assignBranchDialog?.customer_name || 'this booking'} to a shop. Team Lead for that branch will see it next.
          </p>
          <div className="flex flex-col gap-2 py-2">
            <Label htmlFor="assign-branch">Branch</Label>
            <Select
              value={assignBranchSlug || undefined}
              onValueChange={setAssignBranchSlug}
              items={formBranchItems}
            >
              <SelectTrigger id="assign-branch" className="min-h-11 w-full cursor-pointer">
                <SelectValue placeholder="Pick a branch" />
              </SelectTrigger>
              <SelectContent>
                {branchSelectOptions.map((b) => (
                  <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="cursor-pointer" onClick={() => setAssignBranchDialog(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="cursor-pointer"
              disabled={assignBranchSaving || !assignBranchSlug}
              onClick={confirmAssignBranch}
            >
              {assignBranchSaving ? 'Assigning…' : 'Assign to branch'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(crewDialog)} onOpenChange={(open) => !open && setCrewDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign present crew</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Start requires crew timed in today. Busy staff on another job stay locked.
          </p>
          {crewLoading && !crewOptions.length ? (
            <p className="py-6 text-sm text-muted-foreground">Loading present crew…</p>
          ) : (
            <div className="grid gap-2 py-2">
              {crewOptions.map((member) => {
                const checked = crewSelected.includes(member.id)
                const busy = Boolean(member.is_busy_today)
                return (
                  <label
                    key={member.id}
                    className={cn(
                      'flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3 py-3',
                      checked ? 'border-primary/40 bg-primary/10' : 'border-border',
                      busy && 'opacity-55',
                    )}
                  >
                    <span>
                      <span className="block font-medium">{member.full_name}</span>
                      <span className="text-xs text-muted-foreground">{busy ? 'Busy on another job' : 'Present'}</span>
                    </span>
                    <input
                      type="checkbox"
                      className="size-5 accent-blue-600"
                      checked={checked}
                      disabled={busy || crewLoading}
                      onChange={(e) =>
                        setCrewSelected((cur) =>
                          e.target.checked ? [...cur, member.id] : cur.filter((id) => id !== member.id),
                        )
                      }
                    />
                  </label>
                )
              })}
              {!crewOptions.length ? (
                <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                  No present crew. Have staff time in inside the 20m branch geofence first.
                </p>
              ) : null}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className="cursor-pointer" onClick={() => setCrewDialog(null)}>
              Cancel
            </Button>
            <Button type="button" className="cursor-pointer" disabled={crewLoading || !crewOptions.length} onClick={confirmCrewStart}>
              {crewLoading ? 'Starting…' : 'Assign & start'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(statusDialog)}
        onOpenChange={(open) => {
          if (!open) setStatusDialog(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {statusDialog?.status === 'completed'
                ? 'Complete detailing visit'
                : `Move to ${detailingBoardStatusLabel(statusDialog?.status) || statusDialog?.status || 'next'}`}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <p className="rounded-xl border border-primary/20 bg-primary/[0.05] px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              Client update: moving this stage sends SMS and push using the service-status templates (when the customer has
              opted in). Ceramic/PPF completion also enrolls paint-maintenance reminders.
            </p>
            {['final_checking', 'for_payment', 'completed'].includes(statusDialog?.status) ? (
              <div className="grid gap-2">
                <Label htmlFor="bk-outcome">
                  {statusDialog?.status === 'for_payment' ? 'Completion outcome (optional)' : 'Completion outcome'}
                </Label>
                <Select value={statusOutcome || undefined} onValueChange={setStatusOutcome}>
                  <SelectTrigger id="bk-outcome" className="min-h-11 cursor-pointer">
                    <SelectValue placeholder="Select outcome" />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPLETION_OUTCOMES.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="grid gap-2">
              <Label htmlFor="bk-update-photos">Progress photos (optional)</Label>
              <Input
                id="bk-update-photos"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                multiple
                className="min-h-11 cursor-pointer"
                onChange={(e) => setStatusPhotoFiles([...e.target.files || []])}
              />
              <p className="text-xs text-muted-foreground">
                Photos upload to a private folder for this visit. Customer gets SMS + push when attached.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="cursor-pointer" onClick={() => setStatusDialog(null)} disabled={statusSaving}>
              Cancel
            </Button>
            <Button type="button" className="cursor-pointer" disabled={statusSaving} onClick={confirmStatusMove}>
              {statusSaving ? 'Saving…' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CancellationReasonDialog
        open={Boolean(cancelTarget)}
        title="Cancel booking"
        loading={cancelLoading}
        onClose={() => setCancelTarget(null)}
        onConfirm={async (reason) => {
          if (!cancelTarget) return
          setCancelLoading(true)
          try {
            // Form editors (Sales/TL) cancel via booking-status API — client status
            // updates hit queue_events RLS (can_manage_branch), which Sales lacks.
            const ok = await applyStatusMove(cancelTarget, 'cancelled', {
              cancellation_reason: reason,
            })
            if (ok) setCancelTarget(null)
          } catch (err) {
            toast.error(err.message || 'Unable to cancel')
          } finally {
            setCancelLoading(false)
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null)
        }}
        title="Archive this booking?"
        description="Archived bookings leave the active board and remain in database records."
        confirmLabel="Archive"
        destructive
        pending={archiveBusy}
        onConfirm={confirmArchiveBooking}
      />
    </OpsPageShell>
  )
}
