import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, History } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { createCoalescedReload } from '@/lib/coalesceReload'
import { notificationHref } from '@/lib/notificationUrl'
import { notificationBellLabel } from '@/lib/a11yLabels'
import { subscribeUserNotificationRealtime } from '@/lib/userNotificationsRealtime'
import {
  clearReadNotifications,
  countUnread,
  deleteNotification,
  fetchInbox,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
} from '@/lib/notificationInbox'
import { cn } from '@/lib/utils'
import InboxRow from '@/components/notifications/InboxRow'
import NotificationHistoryDialog from '@/components/notifications/NotificationHistoryDialog'

/**
 * The signed-in person's own notifications (never anyone else's: the Owner may read every row, so each call names the
 * user, D-128). `limit` is the page size; `loadMore` fetches older pages. Changes show at once and are put back with
 * a message if the database refuses them.
 */
export function useUserNotifications({ limit = 20 } = {}) {
  const [rows, setRows] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const userIdRef = useRef(null)
  const rowsRef = useRef([])
  rowsRef.current = rows

  const load = useCallback(async () => {
    try {
      const { data: userData } = await supabase.auth.getUser()
      const id = userData?.user?.id || null
      userIdRef.current = id
      if (!id) {
        setRows([])
        setUnread(0)
        setHasMore(false)
        return
      }
      // A refresh keeps every page already on screen instead of snapping back to the first one.
      const want = Math.max(limit, rowsRef.current.length)
      const [page, total] = await Promise.all([fetchInbox(supabase, id, { limit: want }), countUnread(supabase, id)])
      setRows(page)
      // The server count covers unread rows past this page; never show fewer than the unread rows already loaded.
      setUnread(Math.max(total, page.filter((r) => !r.read_at).length))
      setHasMore(page.length >= want)
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [limit])

  const loadRef = useRef(load)
  loadRef.current = load
  const scheduleReload = useMemo(() => createCoalescedReload(() => loadRef.current(), 400), [])

  useEffect(() => {
    let alive = true
    let unsubscribe = () => {}
    load()
    void supabase.auth.getUser().then(({ data }) => {
      if (!alive || !data.user) return
      unsubscribe = subscribeUserNotificationRealtime(data.user.id, scheduleReload, supabase)
    })
    return () => {
      alive = false
      scheduleReload.cancel()
      unsubscribe()
    }
  }, [load, scheduleReload])

  const loadMore = useCallback(async () => {
    const id = userIdRef.current
    const last = rowsRef.current[rowsRef.current.length - 1]
    if (!id || !last) return
    setLoading(true)
    try {
      const page = await fetchInbox(supabase, id, { limit, before: last.created_at })
      setRows((prev) => [...prev, ...page])
      setHasMore(page.length >= limit)
    } catch {
      toast.error('Could not load older notifications')
    } finally {
      setLoading(false)
    }
  }, [limit])

  /** Applies a change on screen first, then asks the database; on a refusal, says so and reloads the truth. */
  const change = useCallback(
    async (optimistic, request, failMessage) => {
      optimistic()
      try {
        await request(userIdRef.current)
      } catch (err) {
        toast.error(failMessage || err?.message || 'Could not update notifications')
      }
      load()
    },
    [load],
  )

  const markRead = useCallback(
    (row) => {
      if (!row?.id || row.read_at) return Promise.resolve()
      const at = new Date().toISOString()
      return change(
        () => {
          setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, read_at: at } : r)))
          setUnread((n) => Math.max(0, n - 1))
        },
        (uid) => markNotificationRead(supabase, uid, row.id, at),
        'Could not mark as read',
      )
    },
    [change],
  )

  const markUnread = useCallback(
    (row) => {
      if (!row?.id || !row.read_at) return Promise.resolve()
      return change(
        () => {
          setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, read_at: null } : r)))
          setUnread((n) => n + 1)
        },
        (uid) => markNotificationUnread(supabase, uid, row.id),
        'Could not mark as unread',
      )
    },
    [change],
  )

  const markAllRead = useCallback(
    () =>
      change(
        () => {
          const at = new Date().toISOString()
          setRows((prev) => prev.map((r) => (r.read_at ? r : { ...r, read_at: at })))
          setUnread(0)
        },
        (uid) => markAllNotificationsRead(supabase, uid),
        'Could not mark all as read',
      ),
    [change],
  )

  const remove = useCallback(
    (row) => {
      if (!row?.id) return Promise.resolve()
      return change(
        () => {
          setRows((prev) => prev.filter((r) => r.id !== row.id))
          if (!row.read_at) setUnread((n) => Math.max(0, n - 1))
        },
        (uid) => deleteNotification(supabase, uid, row.id),
        'Could not delete that notification',
      )
    },
    [change],
  )

  const clearRead = useCallback(
    () =>
      change(
        () => setRows((prev) => prev.filter((r) => !r.read_at)),
        (uid) => clearReadNotifications(supabase, uid),
        'Could not clear read notifications',
      ),
    [change],
  )

  return { rows, unread, loading, error, hasMore, load, reload: load, loadMore, markRead, markUnread, markAllRead, remove, clearRead }
}

function formatWhen(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

const PANEL_SIZE = 8

export default function NotificationBell({
  className = '',
  light = false,
  variant = 'default',
  homeUrl = '/account',
  homeLabel = 'Open my account',
}) {
  const [open, setOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const root = useRef(null)
  const button = useRef(null)
  const inbox = useUserNotifications()
  const { rows, unread, loading, error, markRead, markUnread, markAllRead, remove } = inbox
  const capp = variant === 'capp' || light
  const staff = !capp

  useEffect(() => {
    function onDoc(e) {
      if (root.current && !root.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  function closeAndFocus() {
    setOpen(false)
    button.current?.focus()
  }

  async function openRow(row) {
    await markRead(row)
    setOpen(false)
  }

  const btn = capp
    ? 'capp-icon-btn'
    : variant === 'floor'
      ? 'relative floor-icon-btn'
      : light
      ? 'relative grid size-11 place-items-center rounded-full text-white/90 hover:bg-white/10'
      : 'relative grid size-11 place-items-center rounded-full text-foreground hover:bg-muted'

  const badge = (
    unread > 0 ? (
      <span className={capp ? 'capp-inbox-badge' : 'absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums'}>
        {unread > 9 ? '9+' : unread}
      </span>
    ) : null
  )

  const trigger = (
    <button
      ref={button}
      type="button"
      className={btn}
      aria-label={notificationBellLabel(unread)}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
    >
      <Bell size={18} strokeWidth={1.75} />
      {badge}
    </button>
  )

  if (capp) {
    return (
      <div className={`relative ${className}`} ref={root}>
        {trigger}
        {open ? (
          <div className="capp-inbox">
            <div className="capp-inbox-head">
              <span>Notifications</span>
              {unread > 0 ? (
                <button type="button" className="capp-inbox-clear" onClick={markAllRead}>
                  Mark read
                </button>
              ) : null}
            </div>
            <div className="capp-inbox-list">
              {!rows.length ? <p className="capp-inbox-empty">No alerts yet.</p> : null}
              {rows.map((row) => (
                <Link
                  key={row.id}
                  to={notificationHref(row.url, homeUrl, row.kind)}
                  onClick={() => openRow(row)}
                  className={`capp-inbox-row${row.read_at ? '' : ' is-new'}`}
                >
                  <strong>{row.title}</strong>
                  <em>{row.body}</em>
                  <span>{formatWhen(row.created_at)}</span>
                </Link>
              ))}
            </div>
            <Link to={homeUrl} onClick={() => setOpen(false)} className="capp-inbox-foot">
              {homeLabel}
            </Link>
          </div>
        ) : null}
      </div>
    )
  }

  const panelRows = (filter === 'unread' ? rows.filter((r) => !r.read_at) : rows).slice(0, PANEL_SIZE)
  const now = new Date()

  return (
    <div
      className={`relative ${className}`}
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          closeAndFocus()
        }
      }}
    >
      {trigger}
      {staff && open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 flex max-h-[min(34rem,calc(100dvh-5rem))] flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[24rem]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-foreground">Notifications</h2>
              <p className="text-xs text-muted-foreground tabular-nums">{unread > 0 ? `${unread} unread` : 'All read'}</p>
            </div>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unread === 0}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-50"
            >
              <CheckCheck className="size-4" aria-hidden /> Mark all read
            </button>
          </div>
          <div role="tablist" aria-label="Filter notifications" className="flex gap-1 border-b border-border/60 px-3 py-1.5">
            {[
              ['all', 'All'],
              ['unread', 'Unread'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                onClick={() => setFilter(id)}
                className={cn(
                  'min-h-8 rounded-md px-2.5 text-xs font-semibold',
                  filter === id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
            {loading && !rows.length ? (
              <div className="space-y-3 px-3 py-4" aria-busy="true">
                <div className="h-3.5 w-2/5 animate-pulse rounded bg-muted" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
              </div>
            ) : error && !rows.length ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground" role="alert">
                Could not load notifications.{' '}
                <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={inbox.reload}>Try again</button>
              </p>
            ) : !panelRows.length ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-semibold text-foreground">{filter === 'unread' ? 'No unread notifications' : 'You are all caught up'}</p>
                <p className="mt-1 text-sm text-muted-foreground">{filter === 'unread' ? 'Everything here has been read.' : 'Visit updates, payments and announcements show up here.'}</p>
              </div>
            ) : (
              <ul>
                {panelRows.map((row) => (
                  <InboxRow
                    key={row.id}
                    row={row}
                    homeUrl={homeUrl}
                    now={now}
                    onOpen={openRow}
                    onToggleRead={(r) => (r.read_at ? markUnread(r) : markRead(r))}
                    onDelete={remove}
                  />
                ))}
              </ul>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/40 px-3 py-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setHistoryOpen(true)
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-primary hover:bg-primary/10"
            >
              <History className="size-4" aria-hidden /> See all history
            </button>
            <Link to={homeUrl} onClick={() => setOpen(false)} className="inline-flex min-h-9 items-center rounded-lg px-2.5 text-sm font-medium text-muted-foreground hover:text-foreground">
              {homeLabel}
            </Link>
          </div>
        </div>
      ) : null}
      {staff && historyOpen ? <HistoryHost open={historyOpen} onOpenChange={setHistoryOpen} homeUrl={homeUrl} /> : null}
    </div>
  )
}

/** Own inbox instance for the dialog, only mounted while it is open, with bigger pages. */
function HistoryHost({ open, onOpenChange, homeUrl }) {
  const inbox = useUserNotifications({ limit: 30 })
  return <NotificationHistoryDialog open={open} onOpenChange={onOpenChange} inbox={inbox} homeUrl={homeUrl} />
}
