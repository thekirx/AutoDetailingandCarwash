/** Display-only labels and grouping. Never changes a ticket or its stored status. */
export const DAYLIGHT_STAGES = [
  { key: 'waiting', label: 'Waiting', color: 'var(--stage-waiting)' },
  { key: 'in_progress', label: 'Washing', color: 'var(--stage-washing)' },
  { key: 'final_checking', label: 'Final check', color: 'var(--stage-check)' },
  { key: 'redo', label: 'Failed QA', color: 'var(--bad)' },
  { key: 'for_payment', label: 'To pay', color: 'var(--stage-payment)' },
  { key: 'completed', label: 'Done', color: 'var(--ok)', collapsed: true },
  { key: 'cancelled', label: 'Cancelled', color: 'var(--ink-3)', collapsed: true },
]
function byQueueSequence(a, b) {
  const aQ = Number(a.queue_number)
  const bQ = Number(b.queue_number)
  if (Number.isFinite(aQ) && Number.isFinite(bQ) && aQ !== bQ) return aQ - bQ
  const aT = new Date(a.waiting_at || a.created_at).getTime()
  const bT = new Date(b.waiting_at || b.created_at).getTime()
  if (Number.isFinite(aT) && Number.isFinite(bT) && aT !== bT) return aT - bT
  return 0
}

const manilaDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' })

export function manilaDayKey(ts = Date.now()) {
  const ms = typeof ts === 'number' ? ts : new Date(ts).getTime()
  if (!Number.isFinite(ms)) return ''
  return manilaDateFmt.format(new Date(ms))
}

export function isTodayManilaIso(iso, now = Date.now()) {
  if (!iso) return false
  const day = manilaDayKey(iso)
  const today = manilaDayKey(now)
  return Boolean(day && today && day === today)
}

export function formatDaylightDuration(minutes) {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return '—'
  const total = Math.round(minutes)
  if (total < 60) return `${total} min`
  const hours = Math.floor(total / 60)
  const remMin = total % 60
  if (hours < 24) return remMin ? `${hours}h ${remMin}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  return remHours ? `${days}d ${remHours}h` : `${days}d`
}
export function groupDaylightQueue(tickets, yourMove) {
  const seen = new Set()
  const rows = tickets.filter(ticket => {
    if (!ticket.booking_id) return true
    if (seen.has(ticket.booking_id)) return false
    seen.add(ticket.booking_id)
    return true
  })
  const stages = yourMove
    ? [{ key: 'your_move', status: 'final_checking', label: 'Your move', color: 'var(--blue)' }, ...DAYLIGHT_STAGES.filter(s => s.key !== 'final_checking')]
    : DAYLIGHT_STAGES
  const groups = stages.map(stage => ({
    ...stage,
    tickets: rows.filter(t => t.status === (stage.status || stage.key)).sort(byQueueSequence),
  }))
  // Keep any legacy loaded status accessible instead of dropping a ticket.
  const known = new Set(DAYLIGHT_STAGES.map(s => s.key))
  for (const ticket of rows.filter(t => !known.has(t.status))) {
    let group = groups.find(g => g.key === ticket.status)
    if (!group) {
      group = { key: ticket.status, label: String(ticket.status).replace(/_/g, ' '), color: 'var(--ink-3)', tickets: [] }
      groups.push(group)
    }
    group.tickets.push(ticket)
  }
  return groups.filter(g => g.tickets.length)
}
export function queueSummary(tickets, availableStatuses) {
  return [
    ['waiting', 'Waiting'], ['in_progress', 'Washing'], ['final_checking', 'Check'], ['for_payment', 'To pay'],
  ].map(([key, label]) => ({ key, label, value: availableStatuses.includes(key) ? tickets.filter(t => t.status === key).length : null }))
}
export function longestWaitingMinutes(tickets, now = Date.now()) {
  let longest = null
  for (const ticket of tickets) {
    if (ticket.status !== 'waiting') continue
    const start = new Date(ticket.waiting_at || ticket.created_at).getTime()
    if (!Number.isFinite(start) || start > now) continue
    const minutes = Math.round((now - start) / 60000)
    longest = longest == null ? minutes : Math.max(longest, minutes)
  }
  return longest
}
/** Collapse multi-line visit siblings to one representative wait record per visit. */
export function groupWaitVisits(tickets = []) {
  const byVisit = new Map()
  const ungrouped = []
  for (const ticket of tickets || []) {
    if (!ticket) continue
    const key = ticket.visit_group_id || ticket.booking_id || ticket.id
    if (!key) {
      ungrouped.push(ticket)
      continue
    }
    const existing = byVisit.get(key)
    if (!existing) {
      byVisit.set(key, ticket)
      continue
    }
    const existingWait = existing.waiting_at || existing.created_at || ''
    const nextWait = ticket.waiting_at || ticket.created_at || ''
    const mergedWaitingAt =
      existingWait && nextWait
        ? (new Date(existingWait).getTime() <= new Date(nextWait).getTime() ? existingWait : nextWait)
        : existingWait || nextWait
    const existingStart = existing.in_progress_at || ''
    const nextStart = ticket.in_progress_at || ''
    const mergedStart =
      existingStart && nextStart
        ? (new Date(existingStart).getTime() <= new Date(nextStart).getTime() ? existingStart : nextStart)
        : existingStart || nextStart
    byVisit.set(key, {
      ...existing,
      waiting_at: mergedWaitingAt || existing.waiting_at,
      in_progress_at: mergedStart || existing.in_progress_at || null,
      status: existing.status === 'waiting' || ticket.status === 'waiting' ? 'waiting' : existing.status,
    })
  }
  return [...byVisit.values(), ...ungrouped]
}

export function visitWaitMinutes(ticket, now = Date.now(), { todayOnly = true, rangeStartMs = null, rangeEndMs = null } = {}) {
  const startRaw = ticket?.waiting_at || ticket?.created_at
  if (!startRaw) return null
  const start = new Date(startRaw).getTime()
  if (!Number.isFinite(start)) return null
  const hasRange = Number.isFinite(rangeStartMs) && Number.isFinite(rangeEndMs)

  if (ticket.in_progress_at) {
    const end = new Date(ticket.in_progress_at).getTime()
    if (!Number.isFinite(end) || end < start) return null
    if (hasRange) {
      const inRange = (start >= rangeStartMs && start <= rangeEndMs) || (end >= rangeStartMs && end <= rangeEndMs)
      if (!inRange) return null
    } else if (todayOnly && !isTodayManilaIso(startRaw, now) && !isTodayManilaIso(ticket.in_progress_at, now)) {
      return null
    }
    return Math.round((end - start) / 60000)
  }

  if (ticket.status === 'waiting' && start <= now) {
    if (todayOnly && !isTodayManilaIso(startRaw, now) && now - start > 24 * 60 * 60 * 1000) {
      return null
    }
    if (hasRange && !isTodayManilaIso(startRaw, now) && (start < rangeStartMs - 12 * 60 * 60 * 1000 || start > rangeEndMs)) {
      return null
    }
    return Math.round((now - start) / 60000)
  }
  return null
}

export function averageWaitingStats(tickets = [], now = Date.now(), options = {}) {
  const visits = groupWaitVisits(tickets)
  const values = []
  for (const visit of visits) {
    const mins = visitWaitMinutes(visit, now, options)
    if (Number.isFinite(mins) && mins >= 0) values.push(mins)
  }
  if (!values.length) return { minutes: null, sampleCount: 0 }
  return {
    minutes: Math.round(values.reduce((sum, n) => sum + n, 0) / values.length),
    sampleCount: values.length,
  }
}

export function averageWaitingMinutes(tickets, now = Date.now(), options = {}) {
  return averageWaitingStats(tickets, now, options).minutes
}
