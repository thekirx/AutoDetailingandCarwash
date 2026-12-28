/** My pay for day crew (crew, Team Lead, detailer): what each Daily Sheet paid me, read by the server. */
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet } from 'lucide-react'
import { canAccessMyAdvances } from '@/auth/permissions'
import { fetchMyDayPay } from '@/lib/myDayPayApi'
import { formatAccounting } from '@/lib/dailySheet'
import OpsPageShell from '@/components/ops/OpsPageShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

const DAY = new Intl.DateTimeFormat('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })
const dayLabel = (iso) => DAY.format(new Date(`${iso}T12:00:00+08:00`))
const branchLabel = (slug) => String(slug || '').replace(/^\w/, (c) => c.toUpperCase())

export default function MyDayPayView({ profile }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setData(await fetchMyDayPay())
    } catch (err) {
      setError(err?.message || 'Could not load your pay')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const days = data?.days || []

  return (
    <OpsPageShell
      className="hakum-my-day-pay"
      eyebrow="Your pay"
      title="My pay"
      description="What each day's Daily Sheet paid you. A day shows here once your Branch Admin submits the sheet, and counts as paid when the owner approves it."
      actions={
        canAccessMyAdvances(profile) ? (
          <Button type="button" variant="outline" className="min-h-11 gap-2" asChild>
            <Link to="/operations/my-advances">
              <Wallet className="size-4" aria-hidden />
              My advances
            </Link>
          </Button>
        ) : null
      }
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        {loading ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">Loading your pay…</div>
        ) : error ? (
          <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 text-sm text-destructive" role="alert">
            <p className="font-semibold">Could not load your pay</p>
            <p className="mt-1">{error}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3 min-h-10" onClick={load}>
              Retry
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Paid</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid="my-pay-paid">{formatAccounting(data?.paid_minor || 0)}</p>
                <p className="text-xs text-muted-foreground">Approved sheets</p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Waiting</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid="my-pay-waiting">{formatAccounting(data?.waiting_minor || 0)}</p>
                <p className="text-xs text-muted-foreground">Submitted, not yet approved</p>
              </div>
            </div>
            {days.length ? (
              <ul className="flex flex-col gap-2" aria-label="Your pay by day">
                {days.map((d) => (
                  <li key={`${d.business_date}-${d.branch}`} className="rounded-2xl border border-border bg-card px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{dayLabel(d.business_date)}</p>
                        <p className="text-xs text-muted-foreground">
                          {branchLabel(d.branch)} · {d.paid_from === 'gcash' ? 'GCash' : 'Cash'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-lg font-semibold tabular-nums">{formatAccounting(d.amount_minor)}</p>
                        <Badge variant={d.state === 'paid' ? 'default' : 'outline'}>{d.state === 'paid' ? 'Paid' : 'Waiting for approval'}</Badge>
                      </div>
                    </div>
                    {d.suggested_minor != null && d.suggested_minor !== d.amount_minor ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Suggested {formatAccounting(d.suggested_minor)}{d.reason ? ` · changed: ${d.reason}` : ''}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
                No pay yet in the last 45 days. A day appears here after your Branch Admin submits that day&apos;s sheet.
              </div>
            )}
          </>
        )}
      </div>
    </OpsPageShell>
  )
}
