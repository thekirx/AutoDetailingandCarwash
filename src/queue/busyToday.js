// Crew are "busy" only while on one of today's open tickets. busy_staff_view has no date, and tickets left open on
// an earlier day (never closed) kept their crew busy forever (found live 24 Dec: Crew One blocked by an 18 Dec ticket).
import { supabase } from '../lib/supabase'
import { getLocalCalendarDate } from '../lib/localCalendarDate'
import { isOnTodaysTicket } from './queueLogic'

/** Adds each row's ticket `queue_date`. On a read error the rows come back unchanged (old behaviour). */
export async function withQueueDates(rows = []) {
  const list = rows || []
  const ids = [...new Set(list.map((r) => r.booking_id).filter(Boolean))]
  if (!ids.length) return list
  const dates = new Map()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('bookings').select('id, queue_date').in('id', ids.slice(i, i + 100))
    if (error) return list
    for (const b of data || []) dates.set(b.id, b.queue_date)
  }
  return list.map((r) => ({ ...r, queue_date: dates.get(r.booking_id) ?? r.queue_date ?? null }))
}

/** Busy-view rows on today's tickets only. */
export async function todaysBusyRows(rows = [], today = getLocalCalendarDate()) {
  return (await withQueueDates(rows)).filter((r) => isOnTodaysTicket(r, today))
}
