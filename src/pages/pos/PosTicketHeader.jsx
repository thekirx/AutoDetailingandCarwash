// The queue ticket's header on the POS order: ticket number, plate, customer, points and "Set aside"
// (B-008: split out of PosPage.jsx, no behaviour change).
import { CarFront } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatQueueTicket } from '@/lib/posInsights'
import { latestEarnedVisitReward, memberTier, nextVisitReward } from '@/lib/rewardsCatalog'

export default function PosTicketHeader({ ticketBooking, ticketNeedsContact, customerLockedToTicket, customerPerks, customerId, loyaltyPoints, visitCount, onSetAside }) {
  return (
    <div className="flex items-start gap-3 border-b border-border bg-muted/40 px-3 py-2.5">
      <CarFront className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
          <span className="font-mono tabular-nums">{formatQueueTicket(ticketBooking)}</span>
          <span className="font-mono tracking-wide uppercase">{ticketBooking?.vehicle_plate || 'No plate'}</span>
        </p>
        {ticketNeedsContact ? (
          <p className="text-xs text-muted-foreground">
            {[ticketBooking?.customer_phone, ticketBooking?.customer_email].filter(Boolean).join(' · ') ||
              'Customer not added yet'}
          </p>
        ) : (
          <>
            <p className="truncate text-sm font-medium">{ticketBooking?.customer_name || 'Customer'}</p>
            <p className="truncate text-xs text-muted-foreground">
              {[ticketBooking?.customer_phone, ticketBooking?.customer_email].filter(Boolean).join(' · ') ||
                'Payment links to this booking'}
            </p>
          </>
        )}
        {customerLockedToTicket ? customerPerks : null}
        {customerId ? (
          <p className="text-xs font-medium tabular-nums text-foreground">
            {loyaltyPoints} points
            {visitCount > 0 ? ` · Visit level: ${memberTier(visitCount).name.replace(/^Hakum /, '').replace(/ Member$/, '')}` : ''}
            {latestEarnedVisitReward(visitCount) ? ` · reached: ${latestEarnedVisitReward(visitCount).label}` : ''}
            {nextVisitReward(visitCount) ? ` · next: ${nextVisitReward(visitCount).label}` : ''}
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-9 shrink-0 px-2 text-xs"
        onClick={onSetAside}
        aria-label={`Set aside ${formatQueueTicket(ticketBooking)} — it stays waiting to pay`}
      >
        Set aside
      </Button>
    </div>
  )
}
