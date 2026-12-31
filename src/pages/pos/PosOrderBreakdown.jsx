// The POS order's itemized breakdown: each line, subtotal, discounts and the total due (B-008: split out of
// PosPage.jsx, no behaviour change). Read-only: it shows the numbers the page computed.
import { displayPosLineListMinor, normalizePosLineItemType } from '@/lib/posSale'
import { formatMoney } from '@/queue/queueApi'

export default function PosOrderBreakdown({ cart, cartBreakdown, cartSummary, cartTotal, activeHandoff, discountReason }) {
  return (
    <dl aria-label="Itemized breakdown" className="space-y-1.5 rounded-xl bg-muted/40 px-4 py-3 text-sm">
      <div className="pb-1 text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">
        Itemized Breakdown
      </div>
      {cart.map((line) => {
        const qty = Math.max(1, Number(line.quantity) || 1)
        const listMinor = displayPosLineListMinor(line)
        const free = line.is_loyalty_award || line.is_birthday_award || line.is_membership_included
        const lineSubtotal = free ? 0 : listMinor * qty
        const kindTag = line.from_handoff
          ? 'Queue Service'
          : normalizePosLineItemType(line.item_type) === 'product'
            ? 'Product'
            : 'Service'
        return (
          <div key={`breakdown-${line.key}`} className="flex items-baseline justify-between gap-3 text-xs">
            <dt className="min-w-0 flex-1 text-foreground">
              <span className="font-medium">{line.name}</span>
              <span className="ml-1.5 text-muted-foreground">
                ({kindTag} · {qty} × {formatMoney(listMinor)})
              </span>
            </dt>
            <dd className="shrink-0 font-medium tabular-nums">
              {free ? 'FREE' : formatMoney(lineSubtotal)}
            </dd>
          </div>
        )
      })}
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border/60 pt-1.5">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="font-medium tabular-nums">
          {formatMoney(cartBreakdown.subtotalMinor)}
        </dd>
      </div>
      {cartSummary.ticketCount ? (
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <dt className="text-muted-foreground">Queue ticket ({cartSummary.ticketCount})</dt>
          <dd className="tabular-nums">{formatMoney(cartBreakdown.prePromoTicketMinor)}</dd>
        </div>
      ) : null}
      {cartSummary.addOnCount ? (
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <dt className="text-muted-foreground">
            {activeHandoff ? 'Add-ons' : 'Items'} ({cartSummary.addOnCount})
          </dt>
          <dd className="tabular-nums">{formatMoney(cartBreakdown.preDiscountAddOnMinor)}</dd>
        </div>
      ) : null}
      {cartSummary.discountMinor > 0 ? (
        <div className="flex items-baseline justify-between gap-3 text-emerald-800 dark:text-emerald-400">
          <dt>Discount{discountReason ? ` (${discountReason})` : ''}</dt>
          <dd className="font-medium tabular-nums">−{formatMoney(cartSummary.discountMinor)}</dd>
        </div>
      ) : null}
      {cartSummary.memberMinor > 0 ? (
        <div className="flex items-baseline justify-between gap-3 text-emerald-800 dark:text-emerald-400">
          <dt>Membership discount</dt>
          <dd className="font-medium tabular-nums">−{formatMoney(cartSummary.memberMinor)}</dd>
        </div>
      ) : null}
      {cartBreakdown.promoMinor > 0 ? (
        <div className="flex items-baseline justify-between gap-3 text-emerald-800 dark:text-emerald-400">
          <dt>Promo voucher savings</dt>
          <dd className="font-medium tabular-nums">−{formatMoney(cartBreakdown.promoMinor)}</dd>
        </div>
      ) : null}
      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-1.5 font-semibold">
        <dt>Total Due</dt>
        <dd className="tabular-nums">{formatMoney(cartTotal)}</dd>
      </div>
    </dl>
  )
}
