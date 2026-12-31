// One line of the POS order (B-008: split out of PosPage.jsx, no behaviour change).
import { Lock, Minus, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatMoney } from '@/queue/queueApi'
import {
  POS_MAX_LINE_QUANTITY,
  canChangePosCartLineQuantity,
  canRemovePosCartLine,
  setPosCartLineQuantity,
  stepPosCartLineQuantity,
} from '@/lib/posSale'

/** One receipt row: ticket lines are locked; add-ons get a stepper. */
export default function PosOrderLine({ line, setCart }) {
  const free = line.is_loyalty_award || line.is_membership_included
  const canStep = canChangePosCartLineQuantity(line)
  const tags = [
    line.from_handoff ? null : line.catalog_kind || line.item_type,
    line.is_loyalty_award && !line.is_birthday_award ? 'loyalty' : null,
    line.is_birthday_award ? 'birthday' : null,
    line.is_membership_included ? 'member include' : null,
    line.membership_discount_applied ? 'member discount' : null,
    line.adhoc_discount_applied ? 'discount' : null,
  ].filter(Boolean)
  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm leading-snug font-medium">{line.name}</p>
        <p className="shrink-0 text-sm font-semibold tabular-nums">
          {free ? <span className="text-emerald-800 dark:text-emerald-400">FREE</span> : formatMoney(line.quantity * line.unit_price_minor)}
        </p>
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
      <p className="min-w-0 text-xs text-muted-foreground">
        {free ? 'Included' : `${formatMoney(line.unit_price_minor)} ea`}
        {tags.length ? ` · ${tags.join(' · ')}` : ''}
      </p>
      {canStep ? (
        <div className="flex shrink-0 items-center rounded-full border border-border">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 rounded-full"
            onClick={() => setCart((c) => stepPosCartLineQuantity(c, line.key, -1))}
            aria-label={line.quantity > 1 ? `One fewer ${line.name}` : `Remove ${line.name}`}
          >
            {line.quantity > 1 ? <Minus /> : <Trash2 />}
          </Button>
          <span className="min-w-5 text-center text-sm font-semibold tabular-nums" aria-live="polite">
            {line.quantity}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 rounded-full"
            disabled={line.quantity >= POS_MAX_LINE_QUANTITY}
            onClick={() => setCart((c) => stepPosCartLineQuantity(c, line.key, 1))}
            aria-label={`One more ${line.name}`}
          >
            <Plus />
          </Button>
        </div>
      ) : canRemovePosCartLine(line) ? (
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">1×</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 rounded-full"
            onClick={() => setCart((c) => setPosCartLineQuantity(c, line.key, 0))}
            aria-label={`Remove ${line.name}`}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground tabular-nums">
          <Lock className="size-3.5" aria-hidden />
          {line.quantity}×<span className="sr-only"> locked</span>
        </span>
      )}
      </div>
    </li>
  )
}
