import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Cake,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  MapPin,
  Search,
  UserCheck,
  UserX,
  Wallet,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import { createLatestLoadGuard } from '@/lib/latestLoadGuard'
import { AttendanceHeatmap } from '@/components/ui/attendance-heatmap'
import { Badge } from '@/components/ui/badge'
import StatusBadge from '@/components/ops/StatusBadge'
import OpsStatTile from '@/components/ops/OpsStatTile'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { NamedSelect } from '@/components/ui/named-select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  isOwnerLevel, canEditAttendanceRoles,
  canEditAttendanceSettings,
  canOverrideAttendance,
  getBranchScopeList,
  isAdmin,
  isAssistantSuperAdmin,
  isSuperAdmin,
  ROLES,
} from '@/auth/permissions'
import {
  ATTENDANCE_ROLE_OPTIONS,
  attendanceRoleLabel,
  DEFAULT_ATTENDANCE_ROLES,
} from '@/lib/attendanceRoles'
import {
  buildAttendanceHeatmap,
  buildAttendanceTableRows,
  buildOverrideDialogDraft,
  computeOvertimeMinutes,
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  formatOvertimeBadge,
  formatShiftTime12h,
  geoAlertReasonText,
  resolveOverrideAttendanceStatus,
  resolveOverrideClockPayload,
  shiftTimeToLabel,
} from '@/lib/attendanceGeo'
import {
  buildAttendancePayrollPreview,
  registerFloorStats,
  summarizePeriodAttendance,
  summarizeTodayAttendance,
  attendanceRoleHeadcount,
  formatAttendanceHeadcountStrings,
} from '@/lib/attendanceInsights'
import { createCoalescedReload } from '@/lib/coalesceReload'
import {
  DEFAULT_COMPENSATION_RULES,
  demoWashPoolSplit,
  LATE_PAY_SHARE_PRESETS,
  latePaySharePercent,
  latePayWeightFromPercent,
  normalizeCompensationSettings,
  toCompensationSettingsRow,
} from '@/lib/compensation'
import { describeClock, myWeek } from '@/lib/daylightClock'
import { loadCashAdvanceLedger } from '@/lib/dailySheetApi'
import { cashAdvanceBalances } from '@/lib/cashAdvanceBalance'
import { formatCurrentCarLine } from '@/lib/crewDayCard'
import { staffNeedsBirthday } from '@/lib/staffBirthday'
import { getLocalCalendarDate } from '@/lib/localCalendarDate'
import { supabase } from '@/lib/supabase'
import { attendanceRowsToCsv, downloadTextFile } from '@/lib/attendanceExport'
import {
  adminOverrideAttendance,
  applyNetworkAttendanceSettings,
  fetchAttendanceMatrix,
  fetchAttendanceRoleSettings,
  fetchBranchAttendanceSettings,
  fetchCrewFloorSnapshot,
  fetchLocationAlerts,
  geoTimeIn,
  geoTimeOut,
  readBrowserPosition,
  resetAttendanceRoleSettings,
  updateAttendanceRoleSettings,
} from '@/queue/attendanceApi'
import { fetchBranches, formatMoney } from '@/queue/queueApi'
import { filterBranchesForProfile, pickDefaultBranchSlug } from '@/queue/queueLogic'
import { collectPaged } from '@/lib/crmInsights'
import { buildCompensationPostPlan } from '@/lib/compensation'

const ATTENDANCE_PAGE_SIZE = 25

function seesOwnPayEstimate(profile) {
  return Boolean(profile?.role) && !isSuperAdmin(profile) && profile.role !== ROLES.INVESTOR
}

function fmtTime(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return '—'
  }
}

function AttendanceStatusBadge({ status }) {
  if (!status) return <StatusBadge status="void" label="No record" />
  return <StatusBadge status={status} />
}

function StatTile({ label, value, detail, icon }) {
  return <OpsStatTile label={label} value={value} hint={detail} icon={icon} mono />
}

function RegisterSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-48 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  )
}

const COMP_SETTINGS_SELECT =
  'id, wash_pool_pct, ceramic_shirt_deduction_minor, ceramic_card_fee_pct, ceramic_crew_solo_pct, ceramic_crew_split_pct, ceramic_detailer_split_pct, payout_frequency, payout_weekday, attendance_present_weight, attendance_late_weight'

export function CrewAttendancePanel({
  profile,
  canManage,
  showClock = true,
  showFloor = true,
  showRegister = true,
  onOpenRegister = null,
}) {
  const [period, setPeriod] = useState('weekly')
  const [branchSlug, setBranchSlug] = useState(profile?.branch_slug || '')
  const [branches, setBranches] = useState([])
  const [staff, setStaff] = useState([])
  const [attendance, setAttendance] = useState([])
  const [dates, setDates] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [searchParams] = useSearchParams()
  const [override, setOverride] = useState(null)
  const [myToday, setMyToday] = useState(null)
  const [search, setSearch] = useState(() => searchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showHeatmap, setShowHeatmap] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(ATTENDANCE_PAGE_SIZE)
  const [myPayMinor, setMyPayMinor] = useState(null)
  const [dayCard, setDayCard] = useState(null)
  const [myDebtMinor, setMyDebtMinor] = useState(0)
  const [staffBirthdays, setStaffBirthdays] = useState([])
  const [crewFloor, setCrewFloor] = useState(null)
  const [compRules, setCompRules] = useState(DEFAULT_COMPENSATION_RULES)
  const [clockError, setClockError] = useState('')
  const [locationAlerts, setLocationAlerts] = useState([])
  const [branchSchedule, setBranchSchedule] = useState({
    shift_start: DEFAULT_SHIFT_START,
    shift_end: DEFAULT_SHIFT_END,
  })
  const seesLocationAlerts = (showFloor || showRegister) && (isSuperAdmin(profile) || isAssistantSuperAdmin(profile) || profile?.role === ROLES.ADMIN)
  const canOverride = canOverrideAttendance(profile)
  const scope = useMemo(() => getBranchScopeList(profile), [profile])
  const today = getLocalCalendarDate()
  const showPayPreview = showFloor && (canManage || isOwnerLevel(profile, 'people'))
  const matrixPeriod = showRegister ? period : showClock ? 'weekly' : 'daily'
  // D-114: a period or branch switch starts a new load; an older answer arriving late must not replace it.
  const loadGuardRef = useRef(null)
  if (!loadGuardRef.current) loadGuardRef.current = createLatestLoadGuard()

  const load = useCallback(async () => {
    const isCurrent = loadGuardRef.current.begin()
    if (!branchSlug) {
      setStaff([])
      setAttendance([])
      setDates([])
      setCrewFloor(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [matrixRes, floorRes, rulesRes, alertRows, bdayRes, branchMeta] = await Promise.all([
        fetchAttendanceMatrix({ branchSlug, period: matrixPeriod }),
        showFloor ? fetchCrewFloorSnapshot(branchSlug).catch(() => null) : Promise.resolve(null),
        showPayPreview || seesOwnPayEstimate(profile)
          ? supabase.from('compensation_settings').select(COMP_SETTINGS_SELECT).eq('id', 1).maybeSingle()
          : Promise.resolve({ data: null }),
        seesLocationAlerts ? fetchLocationAlerts(branchSlug).catch(() => []) : Promise.resolve([]),
        showClock || showFloor
          ? supabase.rpc('staff_birthdays_month', { p_branch: branchSlug }).then(({ data, error }) => {
            if (error) throw error
            return data
          }).catch(() => null)
          : Promise.resolve(null),
        fetchBranchAttendanceSettings(branchSlug).catch(() => null),
      ])
      if (!isCurrent()) return
      setBranchSchedule({
        shift_start: branchMeta?.shift_start ? shiftTimeToLabel(branchMeta.shift_start) : DEFAULT_SHIFT_START,
        shift_end: branchMeta?.shift_end ? shiftTimeToLabel(branchMeta.shift_end) : DEFAULT_SHIFT_END,
      })
      setStaffBirthdays(Array.isArray(bdayRes?.people) ? bdayRes.people : [])
      const { staff: staffRows, attendance: attRows, range } = matrixRes
      setStaff(staffRows)
      setAttendance(attRows)
      setDates(range.dates)
      setCrewFloor(floorRes)
      setLocationAlerts(alertRows)
      if (rulesRes?.data) setCompRules(normalizeCompensationSettings(rulesRes.data))

      if (seesOwnPayEstimate(profile) && profile?.id) {
        setMyToday(attRows.find((r) => r.staff_id === profile.id && r.attendance_date === today) || null)
        const startIso = `${today}T00:00:00+08:00`
        const endIso = `${today}T23:59:59.999+08:00`
        const [sales, daySnap, caRows] = await Promise.all([
          collectPaged(async (from, to) => {
            const { data, error } = await supabase
              .from('sales')
              .select('id, branch, total_minor, sale_line_items(line_total_minor, services(pay_category))')
              .eq('status', 'paid')
              .eq('branch', branchSlug)
              .gte('occurred_at', startIso)
              .lte('occurred_at', endIso)
              .order('occurred_at', { ascending: false })
              .range(from, to)
            if (error) throw error
            return data || []
          }, 1000),
          supabase.rpc('crew_day_card_snapshot', { p_branch: branchSlug }).then(({ data, error }) => {
            if (error) throw error
            return data
          }),
          loadCashAdvanceLedger(branchSlug, profile.id).catch(() => []),
        ])
        if (!isCurrent()) return
        const myCa = cashAdvanceBalances(caRows)[0]
        setMyDebtMinor(myCa && myCa.remainingMinor > 0 ? myCa.remainingMinor : 0)
        const roster = staffRows.map((member) => {
          const rec = attRows.find((r) => r.staff_id === member.id && r.attendance_date === today)
          return {
            ...member,
            attendance_status: rec?.status,
            branch_slug: member.branch_slug || branchSlug,
          }
        })
        const plan = buildCompensationPostPlan({
          date: today,
          salesRows: sales,
          roster,
          poolPct: normalizeCompensationSettings(rulesRes?.data).wash_pool_pct,
          branchFilter: branchSlug,
        })
        const mine = plan.rows.find((row) => row.id === profile.id || row.staff_id === profile.id)
        setMyPayMinor(mine ? mine.pay_minor : null)
        setDayCard(daySnap?.ok ? daySnap : null)
      } else {
        setMyPayMinor(null)
        setDayCard(null)
        setMyDebtMinor(0)
      }
    } catch (err) {
      if (isCurrent()) toast.error(err.message)
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }, [branchSlug, matrixPeriod, profile, showClock, showFloor, showPayPreview, seesLocationAlerts, today])

  useEffect(() => {
    fetchBranches()
      .then((rows) => {
        setBranches(rows || [])
        setBranchSlug((cur) => {
          if (cur) return cur
          if (scope === null) return rows[0]?.slug || ''
          if (Array.isArray(scope) && scope.length) return scope[0]
          return profile?.branch_slug || ''
        })
      })
      .catch((err) => toast.error(err.message))
  }, [profile?.branch_slug, scope])

  const loadRef = useRef(load)
  loadRef.current = load
  const scheduleReload = useMemo(() => createCoalescedReload(() => loadRef.current(), 400), [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!branchSlug) return undefined
    // Stable name per panel kind (clock / floor / register). Two tabs' panels sharing one name made Supabase return
    // the already-subscribed channel, and adding a listener to it crashed the page on a tab switch (24 Dec).
    const panelKind = `${showClock ? 'c' : ''}${showFloor ? 'f' : ''}${showRegister ? 'r' : ''}` || 'x'
    const channel = supabase
      .channel(`attendance-table:${branchSlug}:${panelKind}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_attendance' }, scheduleReload)
      .subscribe()
    return () => {
      scheduleReload.cancel()
      supabase.removeChannel(channel)
    }
  }, [branchSlug, scheduleReload, showClock, showFloor, showRegister])

  const matrix = useMemo(() => buildAttendanceHeatmap(staff, attendance, dates), [staff, attendance, dates])
  const clock = describeClock(myToday)
  const week = useMemo(() => (showClock ? myWeek(attendance, dates, profile?.id) : []), [showClock, attendance, dates, profile?.id])
  const tableRows = useMemo(() => buildAttendanceTableRows(staff, attendance, dates), [staff, attendance, dates])
  const todaySummary = useMemo(() => summarizeTodayAttendance(staff, attendance, today), [staff, attendance, today])
  const roleHeadcount = useMemo(() => attendanceRoleHeadcount(staff, attendance, today), [staff, attendance, today])
  const periodSummary = useMemo(() => summarizePeriodAttendance(attendance, dates), [attendance, dates])
  const floorStats = useMemo(() => registerFloorStats(crewFloor, staff.length), [crewFloor, staff.length])
  const payPreview = useMemo(
    () => (showPayPreview ? buildAttendancePayrollPreview(staff, attendance, compRules, today) : []),
    [staff, attendance, compRules, today, showPayPreview],
  )

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tableRows.filter((r) => {
      if (statusFilter === 'recorded' && !r.status) return false
      if (statusFilter === 'empty' && r.status) return false
      if (statusFilter !== 'all' && statusFilter !== 'recorded' && statusFilter !== 'empty' && r.status !== statusFilter) {
        return false
      }
      if (!q) return true
      const roleText = attendanceRoleLabel(r.role).toLowerCase()
      return (
        r.name.toLowerCase().includes(q)
        || r.username.toLowerCase().includes(q)
        || r.date.includes(q)
        || roleText.includes(q)
      )
    })
  }, [tableRows, search, statusFilter])

  useEffect(() => {
    setPage(1)
  }, [search, statusFilter, period, branchSlug, pageSize])

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pageStart = (safePage - 1) * pageSize
  const pagedRows = filteredRows.slice(pageStart, pageStart + pageSize)

  const branchOptions = useMemo(() => {
    if (scope === null) return branches
    const allowed = new Set(scope || [])
    return branches.filter((b) => allowed.has(b.slug))
  }, [branches, scope])

  const branchLabel = branches.find((b) => b.slug === branchSlug)?.name || branchSlug

  const runGeo = async (kind) => {
    setBusy(kind)
    setClockError('')
    try {
      const coords = await readBrowserPosition()
      if (kind === 'in') {
        const res = await geoTimeIn({ profile, coords, branchSlug })
        toast.success(
          profile?.geofence_enabled === false
            ? `Timed in (${res.status})`
            : `Timed in (${res.status}) · ${res.distanceM}m from branch`,
        )
      } else {
        await geoTimeOut({ profile, coords })
        toast.success('Timed out')
      }
      await load()
    } catch (err) {
      setClockError(err.message)
    } finally {
      setBusy('')
    }
  }

  const openOverride = (payload) => {
    if (!canOverride) return
    const cell = payload.cell || { date: payload.date, status: payload.status, row: payload.row }
    const record = cell.row || payload
    const draft = buildOverrideDialogDraft({ ...record, status: cell.status ?? record?.status })
    setOverride({
      staffId: payload.staffId,
      name: payload.name,
      cell: { date: cell.date, status: cell.status },
      ...draft,
    })
  }

  const saveOverride = async () => {
    if (!override) return
    const resolved = resolveOverrideClockPayload({
      mode: override.mode,
      date: override.cell.date,
      timeIn: override.timeIn,
      timeOut: override.timeOut,
      recordTimeOut: override.recordTimeOut,
      shiftStart: branchSchedule.shift_start,
      shiftEnd: branchSchedule.shift_end,
    })
    if (!resolved.ok) {
      toast.error(resolved.error)
      return
    }
    setBusy('override')
    try {
      await adminOverrideAttendance({
        staffId: override.staffId,
        branchSlug,
        date: override.cell.date,
        status: resolved.status,
        profile,
        shiftStart: branchSchedule.shift_start,
        checkedInAt: resolved.checkedInAt,
        checkedOutAt: resolved.checkedOutAt,
      })
      const otNote = resolved.overtimeMinutes > 0 ? ` (${formatOvertimeBadge(resolved.overtimeMinutes)})` : ''
      toast.success(`Set ${override.name} → ${resolved.status}${otNote}`)
      setOverride(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy('')
    }
  }

  const todayStaffBirthdays = staffBirthdays.filter((row) => row.is_today)
  const needsOwnBirthday = staffNeedsBirthday(profile)

  return (
    <div className="flex flex-col gap-5">
      {todayStaffBirthdays.length ? (
        <p className="daylight-bday-banner" role="status">
          <Cake className="size-4" aria-hidden />
          Today&apos;s birthday
          {todayStaffBirthdays.length === 1 ? '' : 's'}:{' '}
          {todayStaffBirthdays.map((row) => row.full_name).filter(Boolean).join(', ')}
          <span className="daylight-bday-banner-note"> — they also get an inbox notice and push (no SMS).</span>
        </p>
      ) : null}
      {needsOwnBirthday && showClock ? (
        <p className="daylight-bday-nudge" role="status">
          Save your birthday in Settings (account). It locks after the first save.
        </p>
      ) : null}
      {showClock ? (
        <section className="daylight-clock" aria-labelledby="daylight-clock-title">
          <div className="daylight-clock-status">
            <span className={`daylight-clock-ring is-${clock.state}`} aria-hidden>
              <Clock3 size={24} strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <h2 id="daylight-clock-title">{clock.title}</h2>
              <p>
                {clock.detail}
                {clock.status ? <span className={`daylight-clock-tag is-${myToday?.status}`}>{clock.status}</span> : null}
              </p>
            </div>
          </div>
          <ul className="daylight-clock-rules">
            <li>You can only clock in at {branchLabel || 'your branch'}.</li>
            <li>Late is counted from your shift start.</li>
            <li>Late days still earn, at a smaller share.</li>
          </ul>
          {seesOwnPayEstimate(profile) && myDebtMinor > 0 ? (
            <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-foreground">
              <span className="flex items-center gap-1.5">
                <Wallet className="size-4 text-amber-800 dark:text-amber-400" aria-hidden />
                Cash advance debt: <strong className="tabular-nums">{formatMoney(myDebtMinor)}</strong> still owed
              </span>
              <Link to="/operations/my-advances" className="font-semibold text-primary hover:underline">
                View debt →
              </Link>
            </div>
          ) : null}
          {seesOwnPayEstimate(profile) && myPayMinor != null ? (
            <p className="daylight-clock-pay">
              <Wallet className="size-4" aria-hidden />
              Wash pool estimate today — {formatMoney(myPayMinor)} unpaid
            </p>
          ) : null}
          {seesOwnPayEstimate(profile) && dayCard ? (
            <dl className="daylight-day-card">
              <div>
                <dt>Sheet salaries</dt>
                <dd>
                  {Number(dayCard.sheet_salaries_minor) > 0
                    ? `${formatMoney(dayCard.sheet_salaries_minor)} typed${dayCard.sheet_status ? ` · ${dayCard.sheet_status}` : ''}`
                    : dayCard.sheet_status
                      ? `₱0 typed · ${dayCard.sheet_status}`
                      : 'None typed yet'}
                </dd>
              </div>
              <div>
                <dt>Current car</dt>
                <dd>{formatCurrentCarLine(dayCard.current_car)}</dd>
              </div>
              <div>
                <dt>Failed QA</dt>
                <dd>
                  {Number(dayCard.failed_qa_count) || 0} visit
                  {Number(dayCard.failed_qa_count) === 1 ? '' : 's'} today
                </dd>
              </div>
            </dl>
          ) : null}
          {clockError ? (
            <p role="alert" className="daylight-clock-error">
              {clockError}
            </p>
          ) : null}
          <div className="daylight-clock-actions">
            {/* One button: the next step for where you are today. */}
            {clock.primary === 'out' ? (
              <button type="button" className="daylight-button daylight-clock-main" disabled={!!busy} onClick={() => runGeo('out')}>
                <Clock3 size={18} aria-hidden />
                {busy === 'out' ? 'Saving…' : 'Clock out'}
              </button>
            ) : (
              <button
                type="button"
                className={`daylight-button daylight-clock-main${clock.state === 'done' ? ' daylight-button-outline' : ''}`}
                disabled={!!busy}
                onClick={() => runGeo('in')}
              >
                <Clock3 size={18} aria-hidden />
                {busy === 'in' ? 'Locating…' : clock.state === 'done' ? 'Clock in again' : 'Clock in now'}
              </button>
            )}
          </div>
          {week.length ? (
            <div className="daylight-week" aria-label="Your attendance this period">
              <p className="daylight-week-title">This {period === 'monthly' ? 'month' : 'week'}</p>
              <ol>
                {week.slice(-7).map((d) => (
                  <li key={d.date} className={d.status ? `is-${d.status}` : ''} title={`${d.date}: ${d.status || 'no record'}`}>
                    <i aria-hidden />
                    <span>{d.day}</span>
                    <span className="sr-only">{d.status || 'no record'}</span>
                  </li>
                ))}
              </ol>
              <p className="daylight-week-key">Blue = on time · orange = late · red = absent</p>
            </div>
          ) : null}
        </section>
      ) : null}

      {staffBirthdays.length ? (
        <section className="daylight-bday-board" aria-labelledby="daylight-bday-title">
          <h2 id="daylight-bday-title">
            <Cake className="size-4" aria-hidden />
            Birthdays this month
          </h2>
          <ul>
            {staffBirthdays.map((row) => (
              <li key={row.id} className={row.is_today ? 'is-today' : undefined}>
                <span>{row.full_name}</span>
                <span>{row.month_day}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {seesLocationAlerts && locationAlerts.length ? (
        <Card className="border-destructive/30 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Location alerts</CardTitle>
            <CardDescription>
              Time-ins blocked because the location looked faked or tampered. Talk to the person before overriding.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {locationAlerts.map((a) => {
                const person = staff.find((s) => s.id === a.staff_id)
                return (
                  <li key={a.id} className="flex flex-col gap-1 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0">
                      <span className="font-medium">{person?.full_name || person?.username || 'Team member'}</span>
                      {person?.role ? <span className="text-muted-foreground"> · {attendanceRoleLabel(person.role)}</span> : null}
                      <span className="block text-muted-foreground">{geoAlertReasonText(a.reasons)}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                      {new Date(a.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {showFloor || showRegister ? (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                {showRegister ? 'Attendance register' : 'Live branch attendance'}
              </h2>
              <div className="mt-1 flex flex-col gap-0.5 text-sm">
                <p className="font-semibold text-foreground">
                  {formatAttendanceHeadcountStrings(branchLabel, roleHeadcount).crewLine}
                </p>
                <p className="font-medium text-muted-foreground">
                  {formatAttendanceHeadcountStrings(branchLabel, roleHeadcount).adminLine}
                  {showRegister && canOverride ? (
                    <span className="font-normal text-xs text-muted-foreground"> · tap heatmap or Override to correct a row</span>
                  ) : null}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {(canManage || isOwnerLevel(profile, 'people') || scope === null) && branchOptions.length ? (
                <div className="min-w-[12rem] flex-1 sm:flex-none">
                  <Label htmlFor="att-branch" className="sr-only">
                    Branch
                  </Label>
                  <NamedSelect
                    id="att-branch"
                    value={branchSlug}
                    onChange={setBranchSlug}
                    options={branchOptions.map((b) => ({ value: b.slug, label: b.name }))}
                    className="min-h-11"
                  />
                </div>
              ) : null}
              {showRegister ? (
                <>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1">
                    {['daily', 'weekly', 'monthly'].map((key) => (
                      <Button
                        key={key}
                        type="button"
                        size="sm"
                        className="min-h-10 capitalize"
                        variant={period === key ? 'default' : 'ghost'}
                        onClick={() => setPeriod(key)}
                      >
                        {key}
                      </Button>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-10 gap-1.5"
                    disabled={!filteredRows.length}
                    onClick={() => {
                      const csv = attendanceRowsToCsv(filteredRows)
                      downloadTextFile(`attendance-${branchSlug || 'branch'}-${today}.csv`, csv)
                      toast.success(`Exported ${filteredRows.length} row(s)`)
                    }}
                  >
                    <Download data-icon="inline-start" aria-hidden />
                    Export CSV
                  </Button>
                </>
              ) : onOpenRegister ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={onOpenRegister}>
                  Open register →
                </Button>
              ) : null}
            </div>
          </div>

          {loading ? (
            <RegisterSkeleton />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile
                  label="On site today"
                  value={todaySummary.onSite}
                  detail={`${todaySummary.present} present · ${todaySummary.late} late`}
                  icon={UserCheck}
                />
                <StatTile
                  label="Assignable crew"
                  value={floorStats.assignable}
                  detail="Present/late and not on a job"
                  icon={Wrench}
                />
                <StatTile
                  label="On jobs"
                  value={floorStats.onJobs}
                  detail="Busy on active queue tickets"
                  icon={MapPin}
                />
                {showRegister ? (
                  <StatTile
                    label="Period recorded"
                    value={periodSummary.recorded}
                    detail={`${periodSummary.present} present · ${periodSummary.late} late · ${periodSummary.absent} absent`}
                    icon={UserX}
                  />
                ) : (
                  <StatTile
                    label="Needs attention"
                    value={todaySummary.absent + todaySummary.empty + todaySummary.late}
                    detail={`${todaySummary.late} late · ${todaySummary.absent} absent · ${todaySummary.empty} no record`}
                    icon={UserX}
                  />
                )}
              </div>

              {showFloor && crewFloor && (crewFloor.availableStaff?.length || crewFloor.absentStaff?.length) ? (
                <Card className="border-border/80 shadow-sm">
                  <CardHeader className="pb-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-base">Crew floor · today</CardTitle>
                        <CardDescription>
                          Only present or late bay crew can be assigned. Blocked staff cannot receive queue jobs.
                        </CardDescription>
                      </div>
                      {onOpenRegister ? (
                        <Button type="button" variant="outline" className="min-h-11" onClick={onOpenRegister}>
                          Edit on register →
                        </Button>
                      ) : !showFloor && !showRegister ? null : (
                        <Button type="button" variant="outline" className="min-h-11" asChild>
                          <Link to="/operations/employees?tab=register">Open register</Link>
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-4 lg:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Ready ({crewFloor.availableStaff?.length || 0})
                      </p>
                      <ul className="flex flex-col gap-2">
                        {(crewFloor.availableStaff || []).slice(0, 8).map((row) => (
                          <li
                            key={row.staff_id}
                            className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-sm"
                          >
                            <span className="font-medium">{row.full_name}</span>
                            <Badge variant="secondary">Assignable</Badge>
                          </li>
                        ))}
                        {!crewFloor.availableStaff?.length ? (
                          <li className="text-sm text-muted-foreground">No deployable crew right now.</li>
                        ) : null}
                      </ul>
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Blocked ({crewFloor.absentStaff?.length || 0})
                      </p>
                      <ul className="flex flex-col gap-2">
                        {(crewFloor.absentStaff || []).slice(0, 8).map((row) => (
                          <li
                            key={row.staff_id}
                            className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2 text-sm"
                          >
                            <span>{row.full_name}</span>
                            <AttendanceStatusBadge status={row.attendance_status === 'not_checked_in' ? null : row.attendance_status} />
                          </li>
                        ))}
                        {!crewFloor.absentStaff?.length ? (
                          <li className="text-sm text-muted-foreground">Everyone on roster is timed in.</li>
                        ) : null}
                      </ul>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {showPayPreview && payPreview.length ? (
                <Card className="border-border/80 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Today&apos;s wash pool share</CardTitle>
                    <CardDescription>
                      On-time crew split the day&apos;s wash pool equally. Late crew still earn{' '}
                      {latePaySharePercent(compRules)}% of an on-time share. No clock-in or absent = no pay.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Person</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Pool share</TableHead>
                          <TableHead>Can assign?</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {payPreview.map((row) => (
                          <TableRow key={row.staffId}>
                            <TableCell>
                              <div className="font-medium">{row.name}</div>
                              <div className="text-xs text-muted-foreground">{attendanceRoleLabel(row.role)}</div>
                            </TableCell>
                            <TableCell>
                              <AttendanceStatusBadge status={row.status} />
                            </TableCell>
                            <TableCell className="font-mono tabular-nums">{row.weightLabel}</TableCell>
                            <TableCell>
                              {row.assignable ? (
                                <Badge variant="secondary">Allowed</Badge>
                              ) : (
                                <Badge variant="outline">Blocked</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              ) : null}

              {showRegister ? (
                <Card className="border-border/80 shadow-sm">
                  <CardHeader className="gap-4 pb-3">
                    <div className="grid gap-3 lg:grid-cols-[1fr_auto_auto] lg:items-end">
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="att-search">Search</Label>
                        <InputGroup className="min-h-11">
                          <InputGroupAddon>
                            <Search aria-hidden />
                          </InputGroupAddon>
                          <InputGroupInput
                            id="att-search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Name, role, username, or date…"
                          />
                        </InputGroup>
                      </div>
                      <div className="flex min-w-[10rem] flex-col gap-2">
                        <Label htmlFor="att-status">Status</Label>
                        <NamedSelect
                          id="att-status"
                          value={statusFilter}
                          onChange={setStatusFilter}
                          options={[
                            { value: 'all', label: 'All rows' },
                            { value: 'recorded', label: 'Recorded only' },
                            { value: 'empty', label: 'Missing only' },
                            { value: 'present', label: 'Present' },
                            { value: 'late', label: 'Late' },
                            { value: 'absent', label: 'Absent' },
                          ]}
                          className="min-h-11"
                        />
                      </div>
                      <Button type="button" variant="ghost" className="min-h-11" onClick={() => setShowHeatmap((v) => !v)}>
                        {showHeatmap ? 'Hide heatmap' : 'Show heatmap'}
                      </Button>
                    </div>
                    {(search.trim() || statusFilter !== 'all') ? (
                      <div className="flex items-center justify-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSearch('')
                            setStatusFilter('all')
                          }}
                        >
                          Reset filters
                        </Button>
                      </div>
                    ) : null}
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    {showHeatmap ? (
                      <AttendanceHeatmap
                        matrix={matrix}
                        dates={dates}
                        period={period}
                        canOverride={canOverride}
                        onCellClick={(payload) => openOverride(payload)}
                      />
                    ) : null}

                    <Separator />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-muted-foreground">
                        {filteredRows.length === 0
                          ? '0 rows'
                          : `Showing ${pageStart + 1}–${Math.min(pageStart + pageSize, filteredRows.length)} of ${filteredRows.length}`}
                      </p>
                      <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                        Rows
                        <NamedSelect
                          aria-label="Rows per page"
                          value={String(pageSize)}
                          onChange={(v) => setPageSize(Number(v))}
                          options={[10, 25, 50, 100].map((n) => ({ value: String(n), label: String(n) }))}
                          className="h-9 w-20"
                        />
                      </label>
                    </div>

                    <div className="flex flex-col gap-2.5 md:hidden">
                      {pagedRows.map((row) => (
                        <div key={row.key} className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-card p-3.5 shadow-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">{row.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {attendanceRoleLabel(row.role)} · <span className="font-mono tabular-nums">{row.date}</span>
                              </p>
                            </div>
                            <AttendanceStatusBadge status={row.status} />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                            <span className="font-mono tabular-nums">
                              In {fmtTime(row.checked_in_at)} · Out {fmtTime(row.checked_out_at)}
                            </span>
                            {canOverride ? (
                              <Button size="sm" variant="outline" className="min-h-11" onClick={() => openOverride(row)}>
                                Override
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                      {!filteredRows.length ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">No attendance rows match this search or filter.</p>
                      ) : null}
                    </div>

                    <div className="hidden overflow-x-auto rounded-xl border border-border/70 md:block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" tabIndex={0}>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Person</TableHead>
                            <TableHead>Role</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Check in</TableHead>
                            <TableHead>Check out</TableHead>
                            <TableHead>Source</TableHead>
                            <TableHead />
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagedRows.map((row) => (
                            <TableRow key={row.key}>
                              <TableCell>
                                <div className="font-medium">{row.name}</div>
                                {row.username ? <div className="text-xs text-muted-foreground">@{row.username}</div> : null}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                {attendanceRoleLabel(row.role)}
                              </TableCell>
                              <TableCell className="whitespace-nowrap font-mono text-sm tabular-nums">{row.date}</TableCell>
                              <TableCell>
                                <AttendanceStatusBadge status={row.status} />
                              </TableCell>
                              <TableCell className="font-mono text-sm tabular-nums">{fmtTime(row.checked_in_at)}</TableCell>
                              <TableCell className="font-mono text-sm tabular-nums">{fmtTime(row.checked_out_at)}</TableCell>
                              <TableCell className="capitalize text-muted-foreground">{row.source || '—'}</TableCell>
                              <TableCell>
                                {canOverride ? (
                                  <Button size="sm" variant="secondary" className="min-h-10" onClick={() => openOverride(row)}>
                                    Override
                                  </Button>
                                ) : null}
                              </TableCell>
                            </TableRow>
                          ))}
                          {!filteredRows.length && (
                            <TableRow>
                              <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                                No attendance rows match this search or filter.
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>

                    {filteredRows.length > 0 ? (
                      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Attendance pagination">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 gap-1"
                          disabled={safePage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft aria-hidden />
                          Previous
                        </Button>
                        <p className="text-sm font-medium text-muted-foreground">
                          Page <span className="font-mono tabular-nums text-foreground">{safePage}</span> of{' '}
                          <span className="font-mono tabular-nums text-foreground">{totalPages}</span>
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 gap-1"
                          disabled={safePage >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        >
                          Next
                          <ChevronRight aria-hidden />
                        </Button>
                      </nav>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}
            </>
          )}
        </>
      ) : null}

      <Dialog open={Boolean(override)} onOpenChange={(open) => !open && setOverride(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Override attendance</DialogTitle>
            <DialogDescription>
              {override?.name} · {override?.cell.date}
              {override?.cell.status ? ` · current: ${override.cell.status}` : ' · no record'}
            </DialogDescription>
          </DialogHeader>
          {override ? (() => {
            const derivedStatus = resolveOverrideAttendanceStatus({
              mode: override.mode,
              timeIn: override.timeIn,
              shiftStart: branchSchedule.shift_start,
            })
            const overtimeMins =
              override.mode !== 'absent' && override.recordTimeOut && override.timeOut
                ? computeOvertimeMinutes(override.timeOut, branchSchedule.shift_end)
                : 0
            const overtimeBadge = formatOvertimeBadge(overtimeMins)
            return (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label>Attendance</Label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'clocked_in', label: 'Clocked in' },
                      { id: 'absent', label: 'Absent' },
                    ].map((opt) => (
                      <Button
                        key={opt.id}
                        type="button"
                        variant={override.mode === opt.id ? 'default' : 'outline'}
                        className="min-h-10"
                        onClick={() =>
                          setOverride((o) => ({
                            ...o,
                            mode: opt.id,
                            ...(opt.id === 'absent' ? { recordTimeOut: false, timeOut: '' } : {}),
                          }))
                        }
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {override.mode !== 'absent' ? (
                  <>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="ov-in">Time in (Manila)</Label>
                        <AttendanceStatusBadge status={derivedStatus} />
                      </div>
                      <Input
                        id="ov-in"
                        type="time"
                        className="min-h-11"
                        value={override.timeIn}
                        onChange={(e) => setOverride((o) => ({ ...o, timeIn: e.target.value }))}
                      />
                      <p className="text-xs text-muted-foreground">
                        Status is set automatically from shift start ({formatShiftTime12h(branchSchedule.shift_start)} + 5m grace): on time = Present, later = Late.
                      </p>
                    </div>

                    <div className="rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
                      Scheduled shift end: <strong className="text-foreground">{formatShiftTime12h(branchSchedule.shift_end)} Manila</strong>. Leave Time out blank at clock-in; finishes after {formatShiftTime12h(branchSchedule.shift_end)} are recorded as overtime.
                    </div>

                    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={Boolean(override.recordTimeOut)}
                        onChange={(e) =>
                          setOverride((o) => ({
                            ...o,
                            recordTimeOut: e.target.checked,
                            timeOut: e.target.checked ? o.timeOut || branchSchedule.shift_end : '',
                          }))
                        }
                      />
                      Record time out / overtime
                    </label>

                    {override.recordTimeOut ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="ov-out">Time out (Manila)</Label>
                          {overtimeBadge ? (
                            <Badge variant="secondary" className="font-mono text-xs">
                              {overtimeBadge}
                            </Badge>
                          ) : null}
                        </div>
                        <Input
                          id="ov-out"
                          type="time"
                          className="min-h-11"
                          value={override.timeOut}
                          onChange={(e) => setOverride((o) => ({ ...o, timeOut: e.target.value }))}
                        />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Absent clears both Time in and Time out for this shift.
                  </p>
                )}
              </div>
            )
          })() : null}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setOverride(null)}>
              Cancel
            </Button>
            <Button type="button" className="min-h-11" disabled={busy === 'override'} onClick={saveOverride}>
              {busy === 'override' ? 'Saving…' : 'Save override'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function CrewSettingsPanel({ profile }) {
  const canEdit = canEditAttendanceSettings(profile)
  const canRoles = canEditAttendanceRoles(profile)
  const canPayRules = isAdmin(profile)
  const [slug, setSlug] = useState(profile?.branch_slug || '')
  const [form, setForm] = useState({ geofence_radius_m: 20, shift_start: DEFAULT_SHIFT_START, shift_end: DEFAULT_SHIFT_END })
  const [meta, setMeta] = useState(null)
  const [saving, setSaving] = useState(false)
  const [roleDraft, setRoleDraft] = useState([...DEFAULT_ATTENDANCE_ROLES])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [rolesSaving, setRolesSaving] = useState(false)
  const [payRules, setPayRules] = useState(DEFAULT_COMPENSATION_RULES)
  const [paySaving, setPaySaving] = useState(false)

  const load = useCallback(async (nextSlug) => {
    if (!nextSlug) return
    const row = await fetchBranchAttendanceSettings(nextSlug)
    setMeta(row)
    setForm({
      geofence_radius_m: row?.geofence_radius_m ?? 20,
      shift_start: shiftTimeToLabel(row?.shift_start) || DEFAULT_SHIFT_START,
      shift_end: shiftTimeToLabel(row?.shift_end) || DEFAULT_SHIFT_END,
    })
  }, [])

  const loadRoles = useCallback(async () => {
    if (!canRoles) return
    setRolesLoading(true)
    try {
      const roles = await fetchAttendanceRoleSettings()
      setRoleDraft(roles)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRolesLoading(false)
    }
  }, [canRoles])

  const loadPayRules = useCallback(async () => {
    if (!canPayRules) return
    const { data, error } = await supabase.from('compensation_settings').select(COMP_SETTINGS_SELECT).eq('id', 1).maybeSingle()
    if (error) toast.error(error.message)
    else setPayRules(normalizeCompensationSettings(data))
  }, [canPayRules])

  useEffect(() => {
    fetchBranches()
      .then((rows) => {
        const scoped = filterBranchesForProfile(rows || [], profile)
        const first = pickDefaultBranchSlug(profile, scoped)
        setSlug((s) => s || first)
      })
      .catch((err) => toast.error(err.message))
  }, [profile])

  useEffect(() => {
    if (slug && canEdit) load(slug).catch((err) => toast.error(err.message))
  }, [slug, load, canEdit])

  useEffect(() => {
    loadRoles()
  }, [loadRoles])

  useEffect(() => {
    loadPayRules()
  }, [loadPayRules])

  if (!canEdit && !canRoles && !canPayRules) {
    return (
      <Card className="border-border/80 shadow-sm">
        <CardContent className="pt-6 text-sm text-muted-foreground">
          Only Super Admin can set network geofence, shifts, roles, and pay weights. Branch Admin can override rows on
          the Register tab.
        </CardContent>
      </Card>
    )
  }

  const toggleRole = (value) => {
    setRoleDraft((prev) => (prev.includes(value) ? prev.filter((r) => r !== value) : [...prev, value]))
  }

  const saveRoles = async () => {
    setRolesSaving(true)
    try {
      const next = await updateAttendanceRoleSettings(roleDraft, profile)
      setRoleDraft(next)
      toast.success('Attendance roles saved')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRolesSaving(false)
    }
  }

  const resetRoles = async () => {
    setRolesSaving(true)
    try {
      const next = await resetAttendanceRoleSettings(profile)
      setRoleDraft(next)
      toast.success('Attendance roles reset to defaults')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRolesSaving(false)
    }
  }

  const savePayRules = async (e) => {
    e.preventDefault()
    if (!canPayRules) return
    setPaySaving(true)
    const lateWeight = latePayWeightFromPercent(latePaySharePercent(payRules))
    const row = toCompensationSettingsRow({
      ...payRules,
      attendance_present_weight: 1,
      attendance_late_weight: lateWeight,
    })
    const { error } = await supabase.from('compensation_settings').upsert(row, { onConflict: 'id' })
    setPaySaving(false)
    if (error) toast.error(error.message)
    else {
      setPayRules((r) => ({ ...r, attendance_present_weight: 1, attendance_late_weight: lateWeight }))
      toast.success('Late pay policy saved')
    }
  }

  const latePercent = latePaySharePercent(payRules)
  const payDemo = demoWashPoolSplit({
    poolMinor: 1_000_000,
    onTimeCount: 2,
    lateCount: 1,
    lateWeight: latePayWeightFromPercent(latePercent),
  })

  const setLatePercent = (percent) => {
    const raw = Number(percent)
    const clamped = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0
    setPayRules((r) => ({
      ...r,
      attendance_present_weight: 1,
      attendance_late_weight: latePayWeightFromPercent(clamped),
    }))
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const result = await applyNetworkAttendanceSettings(
        {
          geofence_radius_m: Number(form.geofence_radius_m),
          shift_start: form.shift_start,
          shift_end: form.shift_end,
        },
        profile,
      )
      toast.success(`Applied to ${result.updated} branches (same geofence and shifts network-wide)`)
      if (slug) await load(slug)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {canPayRules ? (
        <Card className="border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Late arrival pay</CardTitle>
            <CardDescription>
              Controls how much of the daily wash pool a late crew member receives. They still get paid and can still be
              assigned — only absent or no clock-in earns nothing.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={savePayRules} className="flex max-w-2xl flex-col gap-5">
              <fieldset className="grid gap-2 sm:grid-cols-2">
                <legend className="mb-2 text-sm font-medium">If a crew member clocks in late, they receive…</legend>
                {LATE_PAY_SHARE_PRESETS.map((preset) => {
                  const active = latePercent === preset.percent
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLatePercent(preset.percent)}
                      className={`flex min-h-11 flex-col items-start gap-0.5 rounded-xl border px-4 py-3 text-left text-sm transition active:scale-[0.99] ${active
                        ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                        : 'border-border bg-card hover:bg-muted/40'
                        }`}
                    >
                      <span className="font-semibold text-foreground">{preset.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {preset.percent}% of on-time share · {preset.hint}
                      </span>
                    </button>
                  )
                })}
              </fieldset>

              <div className="flex flex-col gap-2">
                <Label htmlFor="late-custom">Custom late share (%)</Label>
                <Input
                  id="late-custom"
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  className="max-w-[8rem] min-h-11 font-mono tabular-nums"
                  value={latePercent}
                  onChange={(e) => setLatePercent(Number(e.target.value))}
                />
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/20 px-4 py-3 text-sm">
                <p className="font-medium text-foreground">Example with {formatMoney(payDemo.poolMinor)} wash pool</p>
                <p className="mt-1 text-muted-foreground">2 on time + 1 late at {latePercent}%:</p>
                <ul className="mt-2 flex flex-col gap-1 font-mono text-sm tabular-nums">
                  <li>On time → {formatMoney(payDemo.perOnTimeMinor)} each</li>
                  <li>Late → {formatMoney(payDemo.perLateMinor)}</li>
                </ul>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  On-time crew always receive 100% of their fair share. Pool % and ceramic splits live under Daily sheet rules.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="min-h-11" disabled={paySaving}>
                  {paySaving ? 'Saving…' : 'Save late pay policy'}
                </Button>
                <Button type="button" variant="outline" className="min-h-11" asChild>
                  <Link to="/operations/settings/daily-sheet">Daily sheet rules</Link>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {canRoles ? (
        <Card className="border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Attendance roles</CardTitle>
            <CardDescription>
              Choose which employee roles appear on the register and heatmap. Defaults: Staff, Team Lead, Branch Admin.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid max-w-xl gap-4">
            {rolesLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-11 rounded-xl" />
                <Skeleton className="h-11 rounded-xl" />
                <Skeleton className="h-11 rounded-xl" />
              </div>
            ) : (
              <fieldset className="grid gap-2">
                <legend className="sr-only">Employee roles for attendance</legend>
                {ATTENDANCE_ROLE_OPTIONS.map((opt) => {
                  const checked = roleDraft.includes(opt.value)
                  return (
                    <label
                      key={opt.value}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium transition hover:bg-muted/30"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={checked}
                        onChange={() => toggleRole(opt.value)}
                      />
                      <span>{opt.label}</span>
                      <span className="ml-auto font-mono text-[10px] text-muted-foreground">{opt.value}</span>
                    </label>
                  )
                })}
              </fieldset>
            )}
            <p className="text-xs text-muted-foreground">Selected: {roleDraft.length || 0}. At least one role required.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11" disabled={rolesSaving || rolesLoading} onClick={saveRoles}>
                {rolesSaving ? 'Saving…' : 'Save roles'}
              </Button>
              <Button type="button" variant="outline" className="min-h-11" disabled={rolesSaving || rolesLoading} onClick={resetRoles}>
                Reset defaults
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {canEdit ? (
        <Card className="border-border/80 shadow-sm">
          <CardHeader>
            <CardTitle>Network geofence and shifts</CardTitle>
            <CardDescription>
              Same radius and shift hours for every branch. Map pins stay per branch under Branches. Crew must time in
              inside the radius before queue assignment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={save} className="grid max-w-xl gap-4">
              {slug && meta ? (
                <p className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                  Preview from {meta.name || slug}: pin{' '}
                  {meta.latitude != null ? `${meta.latitude}, ${meta.longitude}` : 'missing — set in Branches first'}
                </p>
              ) : null}
              <div className="flex flex-col gap-2">
                <Label htmlFor="geo-radius">Geofence radius (meters)</Label>
                <Input
                  id="geo-radius"
                  type="number"
                  min={20}
                  max={5000}
                  required
                  className="min-h-11 font-mono tabular-nums"
                  value={form.geofence_radius_m}
                  onChange={(e) => setForm((f) => ({ ...f, geofence_radius_m: e.target.value }))}
                />
                <p className="text-xs text-muted-foreground">Shop floor default is 20m. Saving applies to all branches.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="shift-start">Shift start</Label>
                  <Input
                    id="shift-start"
                    type="time"
                    required
                    className="min-h-11"
                    value={form.shift_start}
                    onChange={(e) => setForm((f) => ({ ...f, shift_start: e.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="shift-end">Shift end</Label>
                  <Input
                    id="shift-end"
                    type="time"
                    required
                    className="min-h-11"
                    value={form.shift_end}
                    onChange={(e) => setForm((f) => ({ ...f, shift_end: e.target.value }))}
                  />
                </div>
              </div>
              <Button type="submit" disabled={saving} className="min-h-11 w-fit">
                {saving ? 'Saving…' : 'Apply to all branches'}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
