import { addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek, subDays } from 'date-fns'

/** Earth-surface distance in meters (haversine). */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (Number(d) * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function isInsideGeofence({ userLat, userLng, branchLat, branchLng, radiusM }) {
  if (![userLat, userLng, branchLat, branchLng].every((n) => Number.isFinite(Number(n)))) {
    return { ok: false, distanceM: 0 }
  }
  const dist = haversineMeters(userLat, userLng, branchLat, branchLng)
  return { ok: dist <= Number(radiusM || 20), distanceM: Math.round(dist) }
}

/**
 * D-143: what to tell a worker the fence refused. The fence itself is unchanged (the database
 * trigger enforces distance only); this names a weak GPS signal as the likely cause instead of
 * blaming the worker's position when the phone cannot tell within the allowed radius.
 */
export function geofenceRefusalText({ distanceM, radiusM, accuracyM, branchName } = {}) {
  const radius = Number(radiusM) || 20
  const dist = Math.round(Number(distanceM) || 0)
  const accuracy = Number(accuracyM)
  const where = branchName ? ` ${branchName}` : ' the branch'
  if (Number.isFinite(accuracy) && accuracy > radius) {
    return `Your phone's GPS signal is weak (accurate to only ${Math.round(accuracy)}m, and the branch allows ${radius}m), so it cannot confirm you are at${where}. Step outside or near a window, wait a few seconds, and try again.`
  }
  // The wording the crew already knows (and the clock-in browser test pins) for a good signal that is really too far.
  return `Outside geofence (${dist}m away; allowed ${radius}m). Move closer to${where}.`
}

export function canClockAttendance(profile) {
  return profile?.attendance_enabled !== false
}

export function shouldEnforceGeofence(profile) {
  return profile?.geofence_enabled !== false
}

/** Tamper signs only the browser can see; geo_clock_in adds the rest (typed coords, pin paste, replay, no accuracy). */
export function geoClientFlags({ timestamp } = {}, { webdriver = false, now = Date.now() } = {}) {
  const flags = []
  if (webdriver) flags.push('automation')
  const ageMs = now - Number(timestamp)
  if (timestamp != null && Number.isFinite(ageMs) && (ageMs > 5 * 60_000 || ageMs < -60_000)) flags.push('stale_fix')
  return flags
}

export const GEO_ALERT_REASONS = {
  automation: 'automated browser',
  stale_fix: 'old or future-dated position',
  no_accuracy: 'no GPS accuracy',
  low_precision: 'typed-in coordinates',
  pin_match: 'exact copy of the branch pin',
  replayed_fix: 'reused a past location',
}

export function geoAlertReasonText(reasons = []) {
  return (reasons || []).map((r) => GEO_ALERT_REASONS[r] || r).join(', ')
}

/** @param {'daily'|'weekly'|'monthly'} period */
export function attendanceDateRange(period, anchor = new Date()) {
  const day = new Date(anchor)
  if (period === 'daily') {
    const key = format(day, 'yyyy-MM-dd')
    return { start: key, end: key, dates: [key] }
  }
  if (period === 'weekly') {
    const start = startOfWeek(day, { weekStartsOn: 1 })
    const end = endOfWeek(day, { weekStartsOn: 1 })
    const dates = eachDayOfInterval({ start, end }).map((d) => format(d, 'yyyy-MM-dd'))
    return { start: dates[0], end: dates[dates.length - 1], dates }
  }
  const start = startOfMonth(day)
  const end = endOfMonth(day)
  const dates = eachDayOfInterval({ start, end }).map((d) => format(d, 'yyyy-MM-dd'))
  return { start: dates[0], end: dates[dates.length - 1], dates }
}

/** Map status → heatmap intensity 0–4 */
export function attendanceStatusCount(status) {
  if (status === 'present') return 4
  if (status === 'late') return 2
  if (status === 'absent') return 1
  return 0
}

/**
 * Build staff × date matrix for heatmap.
 * @returns {{ staffId, name, role, cells: { date, status, count, row }[] }[]}
 */
export function buildAttendanceHeatmap(staffRows, attendanceRows, dates) {
  const byKey = new Map()
  for (const row of attendanceRows || []) {
    byKey.set(`${row.staff_id}|${row.attendance_date}`, row)
  }
  return (staffRows || []).map((s) => ({
    staffId: s.id,
    name: s.full_name || s.username || 'Team member',
    role: s.role || '',
    cells: dates.map((date) => {
      const row = byKey.get(`${s.id}|${date}`) || null
      const status = row?.status || null
      return {
        date,
        status,
        count: attendanceStatusCount(status),
        row,
      }
    }),
  }))
}

export function shiftTimeToLabel(t) {
  if (!t) return '—'
  return String(t).slice(0, 5)
}

/** Build ISO from Asia/Manila calendar date + HH:MM (admin override clock). */
export function combineLocalDateAndTime(dateYmd, hhmm) {
  if (!dateYmd || !hhmm) return null
  const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const [y, mo, d] = String(dateYmd).split('-').map(Number)
  if (![y, mo, d].every(Number.isFinite)) return null
  const hh = String(Number(m[1])).padStart(2, '0')
  const mm = m[2]
  // ponytail: PH has no DST; literal +08 avoids browser-TZ skew for SA abroad.
  const stamp = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${hh}:${mm}:00+08:00`
  const parsed = new Date(stamp)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

export function isoToLocalHhmm(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  // Ops wall clock is Asia/Manila — never browser local (SA abroad) or UTC digits.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const hour = parts.find((p) => p.type === 'hour')?.value
  const minute = parts.find((p) => p.type === 'minute')?.value
  if (hour == null || minute == null) return ''
  const h = Number(hour) === 24 ? 0 : Number(hour)
  return `${String(h).padStart(2, '0')}:${minute}`
}

export const DEFAULT_SHIFT_START = '08:00'
export const DEFAULT_SHIFT_END = '20:00'

export function parseHhmmMinutes(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return hh * 60 + mm
}

export function formatShiftTime12h(hhmm) {
  const mins = parseHhmmMinutes(hhmm)
  if (mins == null) return '—'
  const hh24 = Math.floor(mins / 60)
  const mm = mins % 60
  const period = hh24 >= 12 ? 'PM' : 'AM'
  const hh12 = hh24 % 12 || 12
  return `${hh12}:${String(mm).padStart(2, '0')} ${period}`
}

/**
 * Deterministic attendance status for a clock-in time against branch shift start (Manila).
 * Prevents recording the same arrival time (e.g. 12:30 PM) as both Present and Late.
 */
export function resolveOverrideAttendanceStatus({
  mode = 'clocked_in',
  timeIn = '',
  shiftStart = DEFAULT_SHIFT_START,
  graceMinutes = 5,
} = {}) {
  const normalizedMode = String(mode || '').trim().toLowerCase()
  if (normalizedMode === 'absent') return 'absent'
  const inMins = parseHhmmMinutes(timeIn)
  const startMins = parseHhmmMinutes(shiftStart || DEFAULT_SHIFT_START)
  if (inMins != null && startMins != null) {
    return inMins > startMins + Number(graceMinutes || 0) ? 'late' : 'present'
  }
  return normalizedMode === 'late' ? 'late' : 'present'
}

/** Overtime minutes past scheduled shift end (default 20:00 / 8:00 PM Manila). */
export function computeOvertimeMinutes(timeOutHhmm, shiftEndHhmm = DEFAULT_SHIFT_END) {
  const outMins = parseHhmmMinutes(timeOutHhmm)
  const endMins = parseHhmmMinutes(shiftEndHhmm || DEFAULT_SHIFT_END)
  if (outMins == null || endMins == null) return 0
  return Math.max(0, outMins - endMins)
}

export function formatOvertimeBadge(overtimeMinutes) {
  const mins = Math.max(0, Math.floor(Number(overtimeMinutes) || 0))
  if (!mins) return ''
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h && m) return `+${h}h ${m}m overtime`
  if (h) return `+${h}h overtime`
  return `+${m}m overtime`
}

/**
 * Build validated attendance override payload:
 * - Absent always clears checked_in_at and checked_out_at.
 * - Clock-in derives status from timeIn vs shiftStart and leaves checked_out_at null
 *   unless recordTimeOut is explicitly enabled.
 */
export function resolveOverrideClockPayload({
  mode = 'clocked_in',
  date,
  timeIn = '',
  timeOut = '',
  recordTimeOut = false,
  shiftStart = DEFAULT_SHIFT_START,
  shiftEnd = DEFAULT_SHIFT_END,
  graceMinutes = 5,
} = {}) {
  const status = resolveOverrideAttendanceStatus({ mode, timeIn, shiftStart, graceMinutes })
  if (status === 'absent') {
    return {
      ok: true,
      status: 'absent',
      checkedInAt: null,
      checkedOutAt: null,
      overtimeMinutes: 0,
    }
  }
  const inMins = parseHhmmMinutes(timeIn)
  if (inMins == null) {
    return { ok: false, error: 'Enter a valid Time in before saving.' }
  }
  const checkedInAt = combineLocalDateAndTime(date, timeIn)
  if (!checkedInAt) {
    return { ok: false, error: 'Invalid date or Time in.' }
  }
  if (!recordTimeOut || !String(timeOut || '').trim()) {
    return {
      ok: true,
      status,
      checkedInAt,
      checkedOutAt: null,
      overtimeMinutes: 0,
    }
  }
  const outMins = parseHhmmMinutes(timeOut)
  if (outMins == null) {
    return { ok: false, error: 'Enter a valid Time out or uncheck Record time out.' }
  }
  if (outMins < inMins) {
    return { ok: false, error: 'Time out must be after Time in.' }
  }
  const checkedOutAt = combineLocalDateAndTime(date, timeOut)
  if (!checkedOutAt) {
    return { ok: false, error: 'Invalid date or Time out.' }
  }
  return {
    ok: true,
    status,
    checkedInAt,
    checkedOutAt,
    overtimeMinutes: computeOvertimeMinutes(timeOut, shiftEnd),
  }
}

/**
 * Build initial Override Attendance dialog fields from an existing row.
 * Never pre-fills Time out when checked_out_at is missing, absent, or identical to checked_in_at.
 */
export function buildOverrideDialogDraft(record = {}, { nowHhmm = '' } = {}) {
  const isAbsent = record?.status === 'absent'
  const existingIn = record?.checked_in_at ? isoToLocalHhmm(record.checked_in_at) : ''
  const rawOut = !isAbsent && record?.checked_out_at ? isoToLocalHhmm(record.checked_out_at) : ''
  const distinctOut = rawOut && rawOut !== existingIn ? rawOut : ''
  return {
    mode: isAbsent ? 'absent' : 'clocked_in',
    timeIn: existingIn || nowHhmm || isoToLocalHhmm(new Date().toISOString()),
    recordTimeOut: Boolean(distinctOut),
    timeOut: distinctOut,
  }
}

/** Compare shift HH:MM against now in Asia/Manila (ops TZ), not browser local. */
export function isLateVsShift(shiftStart, now = new Date()) {
  if (!shiftStart) return false
  const [hh, mm] = String(shiftStart).slice(0, 5).split(':').map(Number)
  if (!Number.isFinite(hh)) return false
  const startMins = hh * 60 + (mm || 0)
  const d = now instanceof Date ? now : new Date(now)
  if (Number.isNaN(d.getTime())) return false
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const hour = Number(parts.find((p) => p.type === 'hour')?.value)
  const minute = Number(parts.find((p) => p.type === 'minute')?.value)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return false
  const h = hour === 24 ? 0 : hour
  return h * 60 + minute > startMins + 5
}

export function recentDays(n = 14, anchor = new Date()) {
  const end = new Date(anchor)
  const start = subDays(end, n - 1)
  return eachDayOfInterval({ start, end }).map((d) => format(d, 'yyyy-MM-dd'))
}

/** Flatten people × dates into table rows for search/filter UI. */
export function buildAttendanceTableRows(staff, attendance, dates) {
  const byKey = new Map()
  for (const row of attendance || []) {
    byKey.set(`${row.staff_id}|${row.attendance_date}`, row)
  }
  const out = []
  for (const s of staff || []) {
    for (const date of dates || []) {
      const row = byKey.get(`${s.id}|${date}`) || null
      out.push({
        key: `${s.id}|${date}`,
        staffId: s.id,
        name: s.full_name || s.username || 'Team member',
        username: s.username || '',
        role: s.role || '',
        date,
        status: row?.status || null,
        checked_in_at: row?.checked_in_at || null,
        checked_out_at: row?.checked_out_at || null,
        source: row?.source || null,
        row,
      })
    }
  }
  return out
}

/** Dedupe primary branch + assignment lists; floor roles first, then name. */
export function mergeAttendancePeople(primaryRows = [], assignedRows = []) {
  const byId = new Map()
  for (const row of [...primaryRows, ...assignedRows]) {
    if (!row?.id) continue
    byId.set(row.id, row)
  }
  const rank = {
    BossMich: 0,
    assistant_super_admin: 1,
    admin: 2,
    team_lead: 3,
    staff: 4,
    marketing: 5,
  }
  return [...byId.values()].sort((a, b) => {
    const ra = rank[a.role] ?? 9
    const rb = rank[b.role] ?? 9
    if (ra !== rb) return ra - rb
    return String(a.full_name || a.username || '').localeCompare(String(b.full_name || b.username || ''))
  })
}

export { format, addDays }

// ponytail: self-check for merge + table flatten (ceiling: tiny assert; upgrade → vitest)
// eslint-disable-next-line no-undef -- Node self-check only; absent in the browser bundle
if (typeof process !== 'undefined' && process.env?.ATTENDANCE_SELF_CHECK === '1') {
  const merged = mergeAttendancePeople(
    [{ id: 'a', full_name: 'Staff A', role: 'staff' }],
    [
      { id: 'a', full_name: 'Staff A', role: 'staff' },
      { id: 'b', full_name: 'TL B', role: 'team_lead' },
    ],
  )
  if (merged.length !== 2 || merged[0].role !== 'team_lead') {
    throw new Error('mergeAttendancePeople self-check failed')
  }
}
