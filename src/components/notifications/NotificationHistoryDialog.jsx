import { useState } from 'react'
import { BellOff, CheckCheck, Loader2, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { filterInbox, groupInboxByDay, inboxCounts } from '@/lib/notificationInbox'
import InboxRow from './InboxRow'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
]

/** Full history of this person's notifications, newest first, grouped by Manila day. Opened from the bell. */
export default function NotificationHistoryDialog({ open, onOpenChange, inbox, homeUrl }) {
  const { rows, unread, loading, error, hasMore, loadMore, reload, markRead, markUnread, markAllRead, remove, clearRead } = inbox
  const [filter, setFilter] = useState('all')
  const [confirmClear, setConfirmClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const now = new Date()
  const counts = inboxCounts(rows)
  const shown = filterInbox(rows, filter)
  const groups = groupInboxByDay(shown, now)

  async function run(fn) {
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) setConfirmClear(false); onOpenChange(v) }}>
      <DialogContent className="flex max-h-[min(85dvh,44rem)] w-full max-w-[min(34rem,calc(100%-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[34rem]">
        <DialogHeader className="gap-1 border-b border-border px-4 pt-4 pb-3 pr-14">
          <DialogTitle className="text-base font-bold">All notifications</DialogTitle>
          <DialogDescription>
            {unread > 0 ? `${unread} unread` : 'Everything is read'} · your inbox history, newest first
          </DialogDescription>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="Filter notifications" className="inline-flex rounded-lg bg-muted p-1">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'min-h-9 rounded-md px-3 text-sm font-semibold transition-colors',
                    filter === f.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {f.label}
                  {f.id === 'unread' && unread > 0 ? <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-bold text-primary-foreground tabular-nums">{unread > 99 ? '99+' : unread}</span> : null}
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" disabled={busy || unread === 0} onClick={() => run(markAllRead)}>
              <CheckCheck className="size-4" aria-hidden /> Mark all read
            </Button>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          {loading && !rows.length ? (
            <div className="divide-y divide-border/60" role="status" aria-busy="true" aria-label="Loading notifications">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="space-y-2 px-4 py-4">
                  <div className="h-3.5 w-2/5 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : error && !rows.length ? (
            <div className="px-4 py-10 text-center" role="alert">
              <p className="text-sm font-semibold text-foreground">Could not load notifications</p>
              <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={reload}>Try again</Button>
            </div>
          ) : !groups.length ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <BellOff className="size-8 text-muted-foreground" aria-hidden />
              <p className="mt-3 text-sm font-semibold text-foreground">{filter === 'unread' ? 'No unread notifications' : 'You are all caught up'}</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                {filter === 'unread' ? 'Switch to All to see what you have already read.' : 'Visit updates, payments and shop announcements will show up here.'}
              </p>
            </div>
          ) : (
            groups.map((g) => (
              <section key={g.key} aria-label={g.label}>
                <h3 className="sticky top-0 z-10 border-b border-border/60 bg-muted/80 px-4 py-1.5 text-xs font-bold tracking-wide text-muted-foreground uppercase backdrop-blur-sm">{g.label}</h3>
                <ul>
                  {g.rows.map((row) => (
                    <InboxRow
                      key={row.id}
                      row={row}
                      homeUrl={homeUrl}
                      now={now}
                      onOpen={(r) => { markRead(r); onOpenChange(false) }}
                      onToggleRead={(r) => (r.read_at ? markUnread(r) : markRead(r))}
                      onDelete={remove}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
          {hasMore && rows.length ? (
            <div className="border-t border-border/60 p-3 text-center">
              <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={loadMore}>
                {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Load older
              </Button>
            </div>
          ) : null}
        </div>

        <div className="border-t border-border bg-muted/40 px-4 py-3">
          {confirmClear ? (
            <div className="flex flex-wrap items-center justify-between gap-2" role="alertdialog" aria-label="Confirm clearing read notifications">
              <p className="text-sm text-foreground">Delete {counts.read} read notification{counts.read === 1 ? '' : 's'}? Unread ones stay.</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setConfirmClear(false)}>Keep</Button>
                <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => run(async () => { await clearRead(); setConfirmClear(false) })}>
                  <Trash2 className="size-4" aria-hidden /> Delete
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="max-w-[18rem] text-xs text-muted-foreground">Deleting removes your copy only. Broadcasts stay in the sender&apos;s history.</p>
              <Button type="button" variant="outline" size="sm" disabled={busy || counts.read === 0} onClick={() => setConfirmClear(true)}>
                <Trash2 className="size-4" aria-hidden /> Clear read
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
