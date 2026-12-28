import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { formatAccounting, METHOD_LABELS } from '@/lib/dailySheet'
import { canApproveSaleVoid, canRequestSaleVoid, describeVoidReversal, VOID_REASON_MIN, voidReasonError } from '@/lib/saleVoid'
import { listSaleVoidsForSales, requestSaleVoid } from '@/lib/saleVoidApi'

const timeOf = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''

function itemsOf(sale) {
  const names = (sale?.sale_line_items || []).map((l) => (l.quantity > 1 ? `${l.name} ×${l.quantity}` : l.name)).filter(Boolean)
  return names.join(', ') || 'Sale'
}

/** Today's paid sales, one row each, with "Ask to void" (Branch Admin) or "Void" (Owner / assistant owner). D-036. */
export default function PosTodaySales({ sales, onChanged }) {
  const { profile } = useAuth()
  const [requests, setRequests] = useState([])
  const [target, setTarget] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const approver = canApproveSaleVoid(profile)
  const paid = useMemo(() => (sales || []).filter((s) => s.status === 'paid').slice().reverse(), [sales])

  const loadRequests = useCallback(async () => {
    try {
      setRequests(await listSaleVoidsForSales(paid.map((s) => s.id)))
    } catch {
      setRequests([]) // Before the migration is applied the table does not exist; the list still shows.
    }
  }, [paid])

  useEffect(() => {
    loadRequests()
  }, [loadRequests])

  const pendingBySale = useMemo(
    () => Object.fromEntries(requests.filter((r) => r.status === 'pending').map((r) => [r.sale_id, r])),
    [requests],
  )
  const rejectedBySale = useMemo(
    () => Object.fromEntries(requests.filter((r) => r.status === 'rejected').map((r) => [r.sale_id, r])),
    [requests],
  )

  if (!paid.length) return null
  const reasonError = voidReasonError(reason)

  async function submit() {
    if (!target || reasonError) return
    setBusy(true)
    try {
      const result = await requestSaleVoid(target.id, reason)
      if (result?.status === 'approved') {
        toast.success(`Sale voided. ${describeVoidReversal(result.reversed)}`)
      } else {
        toast.success('Void asked. The Owner or an assistant owner will approve it.')
      }
      setTarget(null)
      setReason('')
      await loadRequests()
      onChanged?.()
    } catch (err) {
      toast.error(err?.message || 'Could not void the sale')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ds-card p-4" aria-labelledby="pos-today-sales">
      <h3 id="pos-today-sales" className="mb-2 font-semibold">
        Today’s sales
      </h3>
      <ul className="flex flex-col divide-y divide-border" aria-label="Today’s paid sales">
        {paid.map((sale) => {
          const pending = pendingBySale[sale.id]
          const rejected = rejectedBySale[sale.id]
          return (
            <li key={sale.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" data-sale-id={sale.id}>
              <div className="min-w-0">
                <p className="truncate font-medium">{itemsOf(sale)}</p>
                <p className="text-sm text-muted-foreground">
                  {timeOf(sale.occurred_at)} · {METHOD_LABELS[sale.payment_method] || sale.payment_method} ·{' '}
                  <span className="ds-num">{formatAccounting(sale.total_minor)}</span>
                </p>
                {rejected ? <p className="text-sm text-muted-foreground">Void rejected{rejected.decision_note ? `: ${rejected.decision_note}` : ''}</p> : null}
              </div>
              {pending ? (
                <Badge variant="outline" className="self-start sm:self-center">Void asked · waiting for approval</Badge>
              ) : canRequestSaleVoid(profile, sale) ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => { setTarget(sale); setReason('') }}>
                  {approver ? 'Void sale' : 'Ask to void'}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>

      <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open && !busy) setTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{approver ? 'Void this sale' : 'Ask to void this sale'}</DialogTitle>
            <DialogDescription>
              {target ? `${itemsOf(target)} · ${formatAccounting(target.total_minor)}. ` : ''}
              {approver
                ? 'The sale leaves the books now. Stock, points, stamps and voucher use go back, and the car returns to For payment.'
                : 'The Owner or an assistant owner approves it. Until then the sale stays in the books.'}
            </DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="sale-void-reason">
            Reason
            <Textarea
              id="sale-void-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="For example: wrong price rung up, or charged twice"
              rows={3}
              aria-invalid={reason.length > 0 && Boolean(reasonError)}
            />
          </label>
          <p className="text-xs text-muted-foreground">At least {VOID_REASON_MIN} letters. The reason goes in the audit log.</p>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setTarget(null)}>
              Keep the sale
            </Button>
            <Button type="button" variant="destructive" className="min-h-11" disabled={busy || Boolean(reasonError)} onClick={submit}>
              {busy ? 'Sending…' : approver ? 'Void sale' : 'Ask to void'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
