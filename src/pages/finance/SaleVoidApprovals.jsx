import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { formatAccounting, METHOD_LABELS } from '@/lib/dailySheet'
import { canApproveSaleVoid, describeVoidReversal } from '@/lib/saleVoid'
import { decideSaleVoid, listPendingSaleVoids } from '@/lib/saleVoidApi'

const when = (iso) =>
  iso ? new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''

/** Owner / assistant owner: approve or reject a Branch Admin's ask to void a sale (D-036). */
export default function SaleVoidApprovals({ branchFilter = 'all', branchNameBySlug = {} }) {
  const { profile } = useAuth()
  const [rows, setRows] = useState([])
  const [decision, setDecision] = useState(null) // { row, approve }
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const approver = canApproveSaleVoid(profile)

  const load = useCallback(async () => {
    try {
      setRows(await listPendingSaleVoids())
    } catch {
      setRows([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const visible = branchFilter === 'all' ? rows : rows.filter((r) => String(r.branch || '').toLowerCase() === branchFilter)

  async function confirm() {
    if (!decision) return
    setBusy(true)
    try {
      const result = await decideSaleVoid(decision.row.id, decision.approve, note)
      toast.success(decision.approve ? `Sale voided. ${describeVoidReversal(result?.reversed)}` : 'Void rejected. The sale stays in the books.')
      setDecision(null)
      setNote('')
      await load()
    } catch (err) {
      toast.error(err?.message || 'Could not decide the void')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="sale-voids-waiting">
      <h3 id="sale-voids-waiting" className="font-semibold">
        Sale voids waiting
      </h3>
      {visible.length ? (
        <ul className="flex flex-col gap-3" aria-label="Sale voids waiting">
          {visible.map((row) => (
            <li key={row.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium ds-num">{formatAccounting(row.sales?.total_minor || 0)}</p>
                  <Badge variant="outline" className="text-[11px]">{branchNameBySlug[row.branch] || row.branch}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Sold {when(row.sales?.occurred_at)} · {METHOD_LABELS[row.sales?.payment_method] || row.sales?.payment_method || '—'}
                  {row.sales?.customers?.full_name ? ` · ${row.sales.customers.full_name}` : ''}
                </p>
                <p className="text-sm">Reason: {row.reason}</p>
              </div>
              {approver ? (
                <div className="flex gap-2">
                  <Button type="button" variant="destructive" className="min-h-11" onClick={() => { setDecision({ row, approve: true }); setNote('') }}>
                    Approve void
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => { setDecision({ row, approve: false }); setNote('') }}>
                    Reject
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Waiting for the Owner or an assistant owner</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No sale void is waiting.</p>
      )}

      <Dialog open={Boolean(decision)} onOpenChange={(open) => { if (!open && !busy) setDecision(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{decision?.approve ? 'Approve this void' : 'Reject this void'}</DialogTitle>
            <DialogDescription>
              {decision?.approve
                ? 'The sale leaves the books, the Daily Sheet and commissions. Stock, points, stamps and voucher use go back, and the car returns to For payment.'
                : 'The sale stays in the books. The Branch Admin sees your note.'}
            </DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="sale-void-note">
            Note (optional)
            <Textarea id="sale-void-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setDecision(null)}>
              Back
            </Button>
            <Button type="button" variant={decision?.approve ? 'destructive' : 'default'} className="min-h-11" disabled={busy} onClick={confirm}>
              {busy ? 'Saving…' : decision?.approve ? 'Approve void' : 'Reject void'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
