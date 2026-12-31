import { Link } from 'react-router-dom'
import { Mail, MailOpen, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { notificationHref } from '@/lib/notificationUrl'
import { relativeTime } from '@/lib/notificationInbox'

/**
 * One notification in the staff bell and the history dialog.
 * Unread is shown three ways, never by colour alone: a dot, a bold title, and a "Unread" label for screen readers.
 * Opening the row goes to its page and marks it read; the two small buttons mark it read/unread or delete it.
 */
export default function InboxRow({ row, homeUrl, onOpen, onToggleRead, onDelete, now }) {
  const unread = !row.read_at
  return (
    <li
      className={cn(
        'group flex items-stretch gap-1 border-b border-border/60 transition-colors last:border-b-0 hover:bg-muted/60 focus-within:bg-muted/60',
        unread ? 'bg-primary/[0.05]' : 'bg-transparent',
      )}
    >
      <Link
        to={notificationHref(row.url, homeUrl, row.kind)}
        onClick={() => onOpen?.(row)}
        className="flex min-w-0 flex-1 gap-3 px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
      >
        <span className="mt-1.5 flex size-2.5 shrink-0 items-start" aria-hidden={!unread}>
          {unread ? (
            <>
              <span className="size-2.5 rounded-full bg-primary" aria-hidden />
              <span className="sr-only">Unread</span>
            </>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-sm leading-snug break-words', unread ? 'font-semibold text-foreground' : 'font-medium text-foreground/80')}>
            {row.title}
          </span>
          {row.body ? <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug break-words text-muted-foreground">{row.body}</span> : null}
          <time className="mt-1 block text-xs text-muted-foreground tabular-nums" dateTime={row.created_at} title={new Date(row.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}>
            {relativeTime(row.created_at, now)}
          </time>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-0.5 pr-1.5">
        <button
          type="button"
          onClick={() => onToggleRead?.(row)}
          className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:size-11"
          aria-label={unread ? `Mark as read: ${row.title}` : `Mark as unread: ${row.title}`}
          title={unread ? 'Mark as read' : 'Mark as unread'}
        >
          {unread ? <MailOpen className="size-4" aria-hidden /> : <Mail className="size-4" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => onDelete?.(row)}
          className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:size-11"
          aria-label={`Delete: ${row.title}`}
          title="Delete (your copy only)"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
    </li>
  )
}
