// The notification inbox: what is asked of the database, and how rows are sorted for the bell and the history page.
// The Supabase client is passed in, so each call is testable without a browser (tests/notificationInbox.test.js).
//
// Every call names the signed-in person's own user_id. The Owner may read every user's rows (a policy for the
// Notifications admin screen), so leaving the filter off made the Owner's bell fill with other people's alerts (D-128).

const TABLE = 'user_notifications'
const COLUMNS = 'id, title, body, url, kind, read_at, created_at'

function fail(error) {
  if (error) throw error instanceof Error ? error : new Error(error.message || 'Notification request failed')
}

/** Newest-first rows for one person. `before` (an ISO time) loads the page that follows the one already shown. */
export async function fetchInbox(client, userId, { limit = 12, before = null } = {}) {
  if (!userId) return []
  let q = client.from(TABLE).select(COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).limit(limit)
  if (before) q = q.lt('created_at', before)
  const { data, error } = await q
  fail(error)
  return data || []
}

/** How many unread rows this person has in total (not just the page on screen), so the bell badge is true. */
export async function countUnread(client, userId) {
  if (!userId) return 0
  const { count, error } = await client.from(TABLE).select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null)
  return error ? 0 : count || 0
}

export async function markNotificationRead(client, userId, id, at = new Date().toISOString()) {
  if (!userId || !id) return
  const { error } = await client.from(TABLE).update({ read_at: at }).eq('id', id).eq('user_id', userId)
  fail(error)
}

export async function markNotificationUnread(client, userId, id) {
  if (!userId || !id) return
  const { error } = await client.from(TABLE).update({ read_at: null }).eq('id', id).eq('user_id', userId)
  fail(error)
}

export async function markAllNotificationsRead(client, userId, at = new Date().toISOString()) {
  if (!userId) return
  const { error } = await client.from(TABLE).update({ read_at: at }).eq('user_id', userId).is('read_at', null)
  fail(error)
}

/** Removes one row from this person's own inbox. What was sent stays in the sender's broadcast history. */
export async function deleteNotification(client, userId, id) {
  if (!userId || !id) return
  const { data, error } = await client.from(TABLE).delete().eq('id', id).eq('user_id', userId).select('id')
  fail(error)
  // A database policy that forbids the delete answers with success and zero rows; say so instead of looking done.
  if (!data?.length) throw new Error('That notification could not be deleted')
}

/** Removes every row this person has already read. Unread rows are never touched. */
export async function clearReadNotifications(client, userId) {
  if (!userId) return
  const { error } = await client.from(TABLE).delete().eq('user_id', userId).not('read_at', 'is', null)
  fail(error)
}

export function inboxCounts(rows = []) {
  const unread = rows.filter((r) => !r.read_at).length
  return { total: rows.length, unread, read: rows.length - unread }
}

export function filterInbox(rows = [], filter = 'all') {
  return filter === 'unread' ? rows.filter((r) => !r.read_at) : rows
}

const manilaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayLabel = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' })

/** Rows grouped under Today, Yesterday, then a short date, by Manila calendar day, keeping the given order. */
export function groupInboxByDay(rows = [], now = new Date()) {
  const today = manilaDay.format(now)
  const yesterday = manilaDay.format(new Date(now.getTime() - 24 * 60 * 60 * 1000))
  const groups = []
  for (const row of rows) {
    const when = new Date(row.created_at)
    const key = manilaDay.format(when)
    let g = groups[groups.length - 1]
    if (!g || g.key !== key) {
      g = { key, label: key === today ? 'Today' : key === yesterday ? 'Yesterday' : dayLabel.format(when), rows: [] }
      groups.push(g)
    }
    g.rows.push(row)
  }
  return groups
}

const manilaTime = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })

/** "Just now", "5m ago", "3h ago", then "Today, 8:30 AM", "Yesterday, 6:00 PM" or "Dec 20, 10:30 AM" (Manila time). */
export function relativeTime(iso, now = new Date()) {
  if (!iso) return ''
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return ''
  const minutes = Math.floor((now.getTime() - when.getTime()) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 12 * 60) return `${Math.floor(minutes / 60)}h ago`
  const label = groupInboxByDay([{ created_at: iso }], now)[0].label
  return `${label}, ${manilaTime.format(when).toUpperCase()}`
}
