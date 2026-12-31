// Change the service or price of a queue ticket at the POS (B-008: split out of PosPage.jsx, no behaviour change).
// The page owns the form state and the save; this draws the fields.
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { modifyServiceOptions } from '@/lib/posSale'
import { resolveServicePriceMinor } from '@/lib/servicePricing'
import { formatMoney } from '@/queue/queueApi'

export default function PosTicketModifyForm({
  visitServices,
  services,
  ticketBooking,
  handoffVehicleSize,
  modifyLineId,
  setModifyLineId,
  modifyServiceId,
  setModifyServiceId,
  modifyPriceText,
  setModifyPriceText,
  modifyingTicket,
  onCancel,
  onSave,
}) {
  return (
    <div className="space-y-2.5 border-t border-border bg-muted/30 p-3">
      {visitServices.length > 1 ? (
        <label className="block text-xs font-semibold text-foreground">
          Service to change
          <select
            aria-label="Service to change"
            value={modifyLineId}
            onChange={(e) => {
              const line = visitServices.find((row) => row.id === e.target.value)
              if (!line) return
              setModifyLineId(line.id)
              setModifyServiceId(line.service_id || '')
              setModifyPriceText(((line.final_price_minor ?? line.price_minor ?? 0) / 100).toFixed(2))
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
          >
            {visitServices.map((line, index) => (
              <option key={line.id} value={line.id}>
                {`${index + 1}. ${line.services?.name || 'Service'} · ${formatMoney(line.final_price_minor ?? line.price_minor ?? 0)}`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="block text-xs font-semibold text-foreground">
        {visitServices.length > 1 ? 'Change it to' : 'Assigned service'}
        <select
          aria-label="Modify ticket service"
          value={modifyServiceId}
          onChange={(e) => {
            const nextId = e.target.value
            setModifyServiceId(nextId)
            const svc = services.find((s) => s.id === nextId)
            if (svc) {
              const sized = resolveServicePriceMinor(svc, ticketBooking?.vehicle_type || handoffVehicleSize || 'medium')
              setModifyPriceText(((sized || svc.price_minor || 0) / 100).toFixed(2))
            }
          }}
          className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground"
        >
          <option value="">Select service…</option>
          {modifyServiceOptions({
            services,
            line: visitServices.find((row) => row.id === modifyLineId) || ticketBooking,
          }).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-semibold text-foreground">
        Price (₱)
        <Input
          aria-label="Modify ticket price"
          type="number"
          min="0"
          step="0.01"
          value={modifyPriceText}
          onChange={(e) => setModifyPriceText(e.target.value)}
          className="mt-1 min-h-10"
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={modifyingTicket || !modifyServiceId}
          onClick={onSave}
        >
          {modifyingTicket ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </div>
  )
}
