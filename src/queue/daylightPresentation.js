/** Display-only labels and grouping. Never changes a ticket or its stored status. */
export const DAYLIGHT_STAGES = [
  { key: 'waiting', label: 'Waiting', color: 'var(--stage-waiting)' },
  { key: 'in_progress', label: 'In progress', color: 'var(--stage-washing)' },
  { key: 'final_checking', label: 'Final check', color: 'var(--stage-check)' },
  { key: 'redo', label: 'Needs rework', color: 'var(--bad)' },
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
const TIME_VERBS = {
  waiting: 'Waiting',
  in_progress: 'Washing',
  redo: 'Washing again',
  final_checking: 'Checking',
  for_payment: 'At cashier',
}
/** "Waiting 12 min": a time on a car card always says what it measures. '' when unknown. */
export function describeTicketTime(status, minutes) {
  const time = formatDaylightDuration(minutes)
  if (time === '—') return ''
  if (status === 'completed') return `Took ${time}`
  const verb = TIME_VERBS[status]
  return verb ? `${verb} ${time}` : time
}
/** Hide tiles a role cannot count. A real 0 stays; null means unavailable, not zero. */
export function visibleQueueSummary(items = []) {
  return items.filter(item => item.value != null)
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
    ? [{ key: 'your_move', status: 'final_checking', label: 'Needs your action', color: 'var(--blue)' }, ...DAYLIGHT_STAGES.filter(s => s.key !== 'final_checking')]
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
    ['waiting', 'Waiting'], ['in_progress', 'In progress'], ['final_checking', 'Final check'], ['for_payment', 'To pay'],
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
/** One wait record per visit: earliest wait and start. Once any line has started, the visit has started. */
export function groupWaitVisits(tickets = []) {
  const earliest = (a, b) => {
    if (!a || !b) return a || b || null
    return new Date(a).getTime() <= new Date(b).getTime() ? a : b
  }
  const visits = new Map()
  const ungrouped = []
  for (const ticket of tickets || []) {
    if (!ticket) continue
    // A car sent back to Waiting is waiting again, even if it was started before.
    const started = Boolean(ticket.in_progress_at) && ticket.status !== 'waiting'
    const record = {
      ...ticket,
      waiting_at: ticket.waiting_at || ticket.created_at,
      in_progress_at: started ? ticket.in_progress_at : null,
    }
    const key = ticket.visit_group_id || ticket.booking_id || ticket.id
    if (!key) {
      ungrouped.push(record)
      continue
    }
    const prior = visits.get(key)
    if (!prior) {
      visits.set(key, record)
      continue
    }
    const startedAt = earliest(prior.in_progress_at, record.in_progress_at)
    const anyWaiting = prior.status === 'waiting' || record.status === 'waiting'
    visits.set(key, {
      ...prior,
      waiting_at: earliest(prior.waiting_at, record.waiting_at),
      in_progress_at: startedAt,
      status: startedAt ? 'in_progress' : anyWaiting ? 'waiting' : prior.status,
    })
  }
  return [...visits.values(), ...ungrouped]
}

/**
 * Minutes one visit counts toward Average Waiting Time, or null if it doesn't count.
 * Counts every car waiting now (from any day) and every car started in the range
 * (today in Manila by default). Queue and Floor Insight both use this.
 */
export function visitWaitMinutes(ticket, now = Date.now(), { rangeStartMs = null, rangeEndMs = null } = {}) {
  const start = new Date(ticket?.waiting_at || ticket?.created_at || NaN).getTime()
  if (!Number.isFinite(start)) return null

  if (ticket.status === 'waiting') return start <= now ? Math.round((now - start) / 60000) : null
  if (!ticket.in_progress_at) return null

  const end = new Date(ticket.in_progress_at).getTime()
  if (!Number.isFinite(end) || end < start) return null
  const hasRange = Number.isFinite(rangeStartMs) && Number.isFinite(rangeEndMs)
  const inRange = hasRange ? end >= rangeStartMs && end <= rangeEndMs : isTodayManilaIso(ticket.in_progress_at, now)
  return inRange ? Math.round((end - start) / 60000) : null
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
