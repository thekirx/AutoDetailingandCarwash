import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  LoaderCircle,
  Send,
  ShieldAlert,
  StickyNote,
  Undo2,
  UserPlus,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { canChangeTicketAtStatus, isFinishedTicket, isBranchAdmin, canAccessPos, canMarkFailedQa, canAddQueueService, canModifyBookingServicePrice, canOverrideQueueStatus, canPushFinalCheckToPayment, canViewRedoLane } from '../auth/permissions'
import { finalCheckActionLabel, sendToPaymentActionLabel, showQueueRedoAction, showQueueTicketEditActions } from '../lib/uiDeadControls'
import { PRICING_SIZES } from '../lib/servicePricing'
import { formatCustomerContactDisplay } from '../lib/bookingContacts'
import { filterPosBayCatalog } from '../lib/serviceKinds'
import CancellationReasonDialog from './CancellationReasonDialog'
import CustomerNotesPanel from './CustomerNotesPanel'
import ReasonConfirmDialog from './ops/ReasonConfirmDialog'
import { supabase } from '../lib/supabase'
import {
  canAssignCrewAtStatus,
  canResendReturnedTicketDirectly,
  formatQueueNumber,
  getAdminOverrideTargets,
  getQueueTicketActionFlags,
  getQueueTicketWizardSteps,
  isSuspiciousTiming,
  normalizeVehicleType,
  parsePesoInputToMinor,
  shouldUseQueueTicketWizard,
  STATUS_LABELS,
  crewRequiredForPayCategory,
} from '../queue/queueLogic'
import {
  addServiceToVisit,
  adminOverrideTicketStatus,
  assignStaff,
  cancelQueueTicket,
  fetchServices,
  fetchTicket,
  fetchVisitLines,
  formatMoney,
  markTicketRedo,
  sendTicketToPayment,
  updateTicketPrice,
  updateTicketService,
  updateTicketStatus,
  updateTicketVehicleType,
} from '../queue/queueApi'

function Panel({ title, icon: Icon, children, className = '' }) {
  return (
    <article className={`rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5 ${className}`}>
      <div className="mb-3 flex items-center gap-3">
        <Icon className="text-primary" size={18} aria-hidden />
        <h2 className="font-semibold text-foreground">{title}</h2>
      </div>
      {children}
    </article>
  )
}

function ActionButton({ children, loading, disabled, onClick, tone = 'primary' }) {
  const look =
    tone === 'secondary'
      ? 'border border-primary/25 bg-primary/10 text-foreground hover:bg-primary/15'
      : 'bg-primary text-primary-foreground hover:opacity-90'
  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className={`floor-touch-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98] ${look}`}
    >
      {loading ? <LoaderCircle className="animate-spin" size={17} aria-hidden /> : null}
      {children}
    </button>
  )
}

function Info({ label, value }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/30 p-3.5 sm:p-4">
      <p className="text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">{label}</p>
      <p className="mt-2 text-sm text-foreground">{value || '-'}</p>
    </div>
  )
}

function Fact({ label, value }) {
  return (
    <div className="queue-ticket-fact">
      <dt>{label}</dt>
      <dd>{value || '—'}</dd>
    </div>
  )
}

function CrewPicker({
  staff,
  selectedStaff,
  setSelectedStaff,
  assignments,
  staffById,
  saving,
  onSave,
  submitLabel = 'Save crew',
  submitDisabled = false,
  validationMessage = '',
  primarySubmit = false,
  compact = false,
}) {
  return (
    <div className={`grid gap-4 ${compact ? '' : 'lg:grid-cols-[1fr_280px]'}`}>
      <div className={`grid gap-3 ${compact ? '' : 'sm:grid-cols-2'}`}>
        {staff.map((member) => {
          const active = selectedStaff.includes(member.id)
          const busy = Boolean(member.is_busy_today)
          return (
            <label
              key={member.id}
              className={`flex min-h-11 items-center justify-between gap-3 rounded-2xl border p-3 transition ${!busy ? 'cursor-pointer' : ''} ${active ? 'border-primary/40 bg-primary/10' : 'border-border bg-muted/20'} ${busy ? 'opacity-55' : ''}`}
            >
              <span>
                <span className="block font-medium text-foreground">{member.full_name}</span>
                <span className="text-xs text-muted-foreground">
                  {busy ? 'Already working on another car' : 'Clocked in'}
                </span>
              </span>
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={active}
                disabled={busy}
                onChange={(event) =>
                  setSelectedStaff((current) =>
                    event.target.checked ? [...current, member.id] : current.filter((idValue) => idValue !== member.id),
                  )
                }
              />
            </label>
          )
        })}
        {!staff.some((member) => !member.is_busy_today) && (
          <p className="text-sm text-muted-foreground">
            {staff.length
              ? 'Everyone who is clocked in is working on another car. Ask someone to clock in when they are available.'
              : 'No team members are clocked in yet. Ask the team to clock in, then reopen this car.'}
          </p>
        )}
      </div>
      <div>
        <ActionButton tone={primarySubmit || !compact ? 'primary' : 'secondary'} disabled={submitDisabled} loading={saving === 'assign' || saving === 'start'} onClick={onSave}>
          {submitLabel}
        </ActionButton>
        {validationMessage ? <p className="mt-2 text-sm text-muted-foreground">{validationMessage}</p> : null}
        {!compact ? <div className="mt-3 grid gap-2 text-sm text-muted-foreground">
          {assignments.length ? (
            assignments.map((assignment) => (
              <p key={assignment.id}>
                {staffById.get(assignment.staff_id)?.full_name || assignment.staff_id}:{' '}
                <span className="capitalize text-foreground">{assignment.status}</span>
              </p>
            ))
          ) : (
            <p>No assignment history yet.</p>
          )}
        </div> : null}
      </div>
    </div>
  )
}

/**
 * Shared queue ticket editor for full page + board modal.
 * @param {'page' | 'modal'} variant
 */
export default function QueueTicketEditor({ bookingId, variant = 'page', onUpdated, onClose, teamLeadFlow = false }) {
  const { user, profile, canManageQueue, canViewQueueOperations } = useAuth()
  const canEditServicePrice = canModifyBookingServicePrice(profile)
  const [ticket, setTicket] = useState(null)
  const [assignments, setAssignments] = useState([])
  const [staff, setStaff] = useState([])
  const [selectedStaff, setSelectedStaff] = useState([])
  const [price, setPrice] = useState('')
  const [priceReason, setPriceReason] = useState('')
  const [visitLines, setVisitLines] = useState([])
  const [services, setServices] = useState([])
  const [addServiceId, setAddServiceId] = useState('')
  const [addServicePrice, setAddServicePrice] = useState('')
  const [modifyLineId, setModifyLineId] = useState('')
  const [modifyServiceId, setModifyServiceId] = useState('')
  const [modifyServicePrice, setModifyServicePrice] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState('')
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [dialogConfig, setDialogConfig] = useState(null)
  const [vehicleTypeDraft, setVehicleTypeDraft] = useState('medium')
  const [priceOpen, setPriceOpen] = useState(false)
  const [voucherCode, setVoucherCode] = useState('')
  const [promoApplied, setPromoApplied] = useState(null)
  const [wizardStep, setWizardStep] = useState(0)
  const [crewEditOpen, setCrewEditOpen] = useState(false)
  const crewPanelRef = useRef(null)
  const bayServices = useMemo(() => filterPosBayCatalog(services), [services])

  useEffect(() => {
    setWizardStep(0)
    setCrewEditOpen(false)
  }, [bookingId])

  const load = useCallback(async () => {
    if (!bookingId) return
    setLoadError('')
    try {
      const data = await fetchTicket(bookingId, profile)
      setTicket(data.ticket)
      setAssignments(data.assignments)
      setStaff(data.staff)
      setSelectedStaff(data.assignments.filter((a) => a.status === 'active').map((a) => a.staff_id))
      const rawMinor = data.ticket?.final_price_minor ?? data.ticket?.base_price_minor
      setPrice(rawMinor != null ? String(rawMinor / 100) : '')
      setPriceReason('')
      setVehicleTypeDraft(normalizeVehicleType(data.ticket?.vehicle_type || 'medium'))
      if (data.ticket) {
        const lines = await fetchVisitLines(data.ticket).catch(() => [])
        setVisitLines(lines)
        // Both pickers start on this ticket's own line, so saving cannot replace another service.
        setModifyLineId(data.ticket.booking_id || '')
        setModifyServiceId(data.ticket.service_id || '')
        const { data: promo, error: promoErr } = await supabase
          .from('bookings')
          .select('promo_voucher_id, promo_discount_minor, promo_vouchers(code, title)')
          .eq('id', bookingId)
          .maybeSingle()
        if (promoErr) toast.error(promoErr.message || 'Unable to load voucher details')
        setPromoApplied(
          promo?.promo_voucher_id
            ? {
              id: promo.promo_voucher_id,
              code: promo.promo_vouchers?.code,
              title: promo.promo_vouchers?.title,
              discount_minor: promo.promo_discount_minor,
            }
            : null,
        )
      } else {
        setVisitLines([])
        setPromoApplied(null)
      }
    } catch (err) {
      setLoadError(err.message)
      setTicket(null)
    } finally {
      setLoading(false)
    }
  }, [bookingId, profile])

  useEffect(() => {
    if (!canManageQueue) return undefined
    let cancelled = false
    fetchServices()
      .then((rows) => {
        if (!cancelled) setServices(rows)
      })
      .catch((err) => {
        if (!cancelled) toast.error(err?.message || 'Could not load services catalog')
      })
    return () => {
      cancelled = true
    }
  }, [canManageQueue])

  useEffect(() => {
    setLoading(true)
    load()
  }, [load])

  useEffect(() => {
    if (!bookingId) return undefined
    const channel = supabase
      .channel(`queue-ticket-editor-${bookingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `id=eq.${bookingId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queue_assignments', filter: `booking_id=eq.${bookingId}` }, load)
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [bookingId, load])

  const runAction = async (label, action) => {
    setSaving(label)
    setActionError('')
    try {
      await action()
      await load()
      onUpdated?.()
      return true
    } catch (err) {
      console.error('Queue action failed', err)
      setActionError(err.message)
      return false
    } finally {
      setSaving('')
    }
  }

  if (!canViewQueueOperations) {
    return <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">You cannot view this ticket.</p>
  }

  if (loading) {
    return (
      <div className="grid min-h-48 place-items-center">
        <LoaderCircle className="animate-spin text-primary" aria-label="Loading ticket" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100" role="alert">
        <p>{loadError}</p>
        <button type="button" onClick={load} className="mt-3 font-semibold text-foreground underline">
          Try again
        </button>
      </div>
    )
  }

  if (!ticket) {
    return <p className="text-sm text-muted-foreground">Ticket not found.</p>
  }

  const staffById = new Map(staff.map((item) => [item.id, item]))
  const showEditActions = showQueueTicketEditActions(canManageQueue)
  const showRedoBtn = showQueueRedoAction(canViewRedoLane(profile))
  const canOpenPos = canAccessPos(profile)
  const canPushToPayment = canPushFinalCheckToPayment(profile)
  const finished = isFinishedTicket(ticket.status)
  const canChangeTicket = showEditActions && canChangeTicketAtStatus(profile, ticket.status)
  const finishedWord = ticket.status === 'cancelled' ? 'cancelled' : 'paid'
  const showFailedQa = canMarkFailedQa(profile)
  const actions = getQueueTicketActionFlags(ticket.status, {
    canManageQueue,
    canViewRedoLane: showRedoBtn,
    canPushToPayment,
    canFailQa: showFailedQa,
    hasAssignedCrew:
      !crewRequiredForPayCategory(ticket.service_pay_category || ticket.pay_category) ||
      assignments.some((assignment) => assignment.status === 'active'),
  })
  // Branch Admin sends a ticket back from POS (Return to Queue), not from here.
  const overrideTargets = canOverrideQueueStatus(profile) && !isBranchAdmin(profile) ? getAdminOverrideTargets(ticket.status) : []
  const canAddService =
    showEditActions && canAddQueueService(profile) && ['waiting', 'in_progress'].includes(ticket.status)
  const visitTotalMinor = visitLines.reduce(
    (sum, line) => sum + Number(line.final_price_minor ?? line.base_price_minor ?? 0),
    0,
  )
  const timingWarn = isSuspiciousTiming(ticket)
  const parsedPrice = Number(String(price).replace(/,/g, '').trim())
  const showLowPriceWarning = Number.isFinite(parsedPrice) && parsedPrice > 0 && parsedPrice < 50
  const qLabel = formatQueueNumber(ticket.queue_number, ticket.service_pay_category)
  const needCrewToStart = crewRequiredForPayCategory(ticket.service_pay_category || ticket.pay_category)
  const hasActiveCrew = assignments.some((assignment) => assignment.status === 'active')
  const assignedCrewNames = assignments
    .filter((assignment) => assignment.status === 'active')
    .map((assignment) => staffById.get(assignment.staff_id)?.full_name)
    .filter(Boolean)
  const crewPromptRequired = Boolean(
    needCrewToStart &&
      !hasActiveCrew &&
      ['waiting', 'in_progress', 'final_checking', 'redo'].includes(ticket.status),
  )
  const freeSelectedCrew = selectedStaff.filter((id) => {
    const row = staff.find((m) => m.id === id)
    return row && !row.is_busy_today
  })
  const startBlockedByCrew = Boolean(actions.canStart && needCrewToStart && !freeSelectedCrew.length)
  const useWizard = !finished && (teamLeadFlow || shouldUseQueueTicketWizard({ variant, finished }))
  const wizardSteps = teamLeadFlow && useWizard
    ? [
      { key: 'work', label: 'Work', title: 'Assign crew and choose the next action' },
      { key: 'details', label: 'Ticket info', title: 'Customer, services and notes' },
    ]
    : getQueueTicketWizardSteps({ showEditActions, finished })
  const safeWizardStep = Math.min(wizardStep, Math.max(0, wizardSteps.length - 1))
  const activeStepKey = useWizard ? wizardSteps[safeWizardStep]?.key : null
  const showStepCrew = !useWizard || (teamLeadFlow ? activeStepKey === 'work' : activeStepKey === 'details')
  const showStepDetails = !useWizard || activeStepKey === 'details'
  const showStepNotes = !useWizard || (teamLeadFlow ? activeStepKey === 'details' : activeStepKey === 'notes')
  const showStepActions = !useWizard || (teamLeadFlow ? activeStepKey === 'work' : activeStepKey === 'actions')
  const combineCrewAndStart = Boolean(
    teamLeadFlow && ['waiting', 'redo'].includes(ticket.status) && needCrewToStart && (!hasActiveCrew || crewEditOpen),
  )
  const showTeamLeadCrewPanel = !teamLeadFlow || (
    canAssignCrewAtStatus(ticket.status) && (crewPromptRequired || hasActiveCrew || crewEditOpen)
  )
  const nextStepNeedsCrewFirst = Boolean(
    teamLeadFlow && needCrewToStart && ['in_progress', 'final_checking'].includes(ticket.status) &&
    (crewPromptRequired || crewEditOpen),
  )
  const hasTeamLeadMoreActions = Boolean(
    teamLeadFlow && ((showRedoBtn || showFailedQa) && (actions.canMarkRedo || actions.canMarkFailedQa) || actions.canCancel),
  )
  const canSaveCrew = !needCrewToStart || freeSelectedCrew.length > 0
  const teamLeadWorkGuidance = teamLeadFlow && crewEditOpen && hasActiveCrew
    ? 'Choose the replacement crew, then save. The next step will return after it is updated.'
    : ticket.status === 'waiting'
    ? 'Choose who will handle this car, then start the service.'
    : ticket.status === 'redo'
      ? 'Choose who will repeat the work, then restart the service.'
      : ticket.status === 'in_progress'
        ? crewPromptRequired
          ? 'First, assign and save an available team member. Then move this car to final check.'
          : 'When the work is complete, move this car to final check.'
        : ticket.status === 'final_checking'
          ? crewPromptRequired
            ? 'Assign and save an available team member before sending this car to payment.'
            : 'After the final check passes, send this car to payment.'
          : ticket.status === 'for_payment'
            ? 'This car is ready for checkout at POS.'
            : 'Follow the next step below to move this car forward.'

  const savePrice = () => {
    const amountMinor = parsePesoInputToMinor(price)
    if (amountMinor < 5000) {
      setDialogConfig({
        mode: 'confirm',
        title: 'Confirm low peso amount',
        description: 'Please confirm this amount is correct. Did you mean a higher peso amount?',
        confirmLabel: 'Confirm price',
        action: 'price',
        onConfirm: () => updateTicketPrice(ticket, amountMinor, priceReason, user.id),
      })
      return Promise.resolve()
    }
    return updateTicketPrice(ticket, amountMinor, priceReason, user.id)
  }
  const saveVehicleType = () =>
    updateTicketVehicleType(ticket, vehicleTypeDraft, { servicesCatalog: services, reason: priceReason })
  const runRedo = () => {
    setDialogConfig({
      mode: 'prompt',
      title: 'Mark Redo',
      description: 'Redo reason (visible to owner in audit).',
      inputLabel: 'Redo reason',
      placeholder: 'Why does this ticket need redo?',
      defaultValue: ticket.redo_reason || '',
      confirmLabel: 'Mark Redo',
      action: 'redo',
      onConfirm: (reason) => markTicketRedo(ticket, reason || 'Failed QA'),
    })
  }
  const runModifyService = async () => {
    if (!modifyServiceId) throw new Error('Pick a replacement service.')
    const override = modifyServicePrice.trim() ? parsePesoInputToMinor(modifyServicePrice) : null
    await updateTicketService(ticket, modifyServiceId, {
      lineBookingId: modifyLineId || ticket.booking_id,
      priceMinor: override,
      servicesCatalog: services,
    })
    setModifyServicePrice('')
  }
  const runAddService = async () => {
    const service = services.find((item) => item.id === addServiceId)
    if (!service) throw new Error('Pick a service to add.')
    const override = addServicePrice.trim() ? parsePesoInputToMinor(addServicePrice) : null
    await addServiceToVisit(ticket, service, { priceMinor: override })
    setAddServiceId('')
    setAddServicePrice('')
  }
  const runOverride = (target) => {
    setDialogConfig({
      mode: 'prompt',
      title: `Move ticket back to ${STATUS_LABELS[target]}`,
      description: 'Reason (visible in audit).',
      inputLabel: 'Override reason',
      placeholder: 'Why move this status back?',
      defaultValue: '',
      confirmLabel: 'Confirm override',
      action: `override-${target}`,
      onConfirm: (reason) => adminOverrideTicketStatus(ticket, target, reason),
    })
  }
  const runStart = async () => {
    if (startBlockedByCrew) {
      crewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      throw new Error(teamLeadFlow
        ? 'Choose at least one available team member above before starting this car.'
        : 'Assign present crew first (checkboxes above), then tap Start Service.')
    }
    if (freeSelectedCrew.length) {
      await assignStaff(ticket, freeSelectedCrew)
      if (ticket.status !== 'waiting') {
        await updateTicketStatus({ ...ticket, status: ticket.status }, 'in_progress')
      }
    } else {
      await updateTicketStatus(ticket, 'in_progress')
    }
  }

  return (
    <div className={variant === 'modal' ? 'queue-ticket-editor-modal' : 'queue-ticket-editor-page'}>
      {variant === 'page' ? (
        <div className="floor-compact-header mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.22em] text-primary uppercase">Queue Ticket</p>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {qLabel} · {ticket.customer_name}
            </h1>
            <p className="floor-desc mt-2 text-sm text-muted-foreground">
              {ticket.branch} · {STATUS_LABELS[ticket.status] || ticket.status}
              {ticket.service_pay_category === 'detailing' ? ' · Multi-day detailing' : ''}
            </p>
          </div>
          {onClose ? (
            <button type="button" onClick={onClose} className="floor-touch-btn inline-flex items-center rounded-2xl border border-border px-4 py-2.5 text-sm font-semibold">
              Back to queue
            </button>
          ) : (
            <Link to="/operations/queue" className="floor-touch-btn inline-flex items-center rounded-2xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground no-underline">
              Back to queue
            </Link>
          )}
        </div>
      ) : (
        <div className="queue-ticket-identity">
          <p className="queue-ticket-bay-kicker">
            {STATUS_LABELS[ticket.status] || ticket.status}
            {ticket.branch ? ` · ${ticket.branch}` : ''}
          </p>
          <p className="queue-ticket-bay-plate">{ticket.vehicle_plate || 'No plate'}</p>
          <h2 className="queue-ticket-bay-title">
            {qLabel} · {ticket.customer_name}
          </h2>
          <p className="queue-ticket-bay-meta">
            {ticket.service_name || 'Service'} · {formatMoney(ticket.final_price_minor ?? ticket.base_price_minor)}
          </p>
          <p className="queue-ticket-bay-meta">
            {[ticket.vehicle_year, ticket.vehicle_make, ticket.vehicle_model].filter(Boolean).join(' ') || 'Vehicle'}
          </p>
        </div>
      )}

      {actionError && (
        <p className="mb-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-950 dark:text-red-100" role="alert">
          {actionError}
        </p>
      )}
      {finished ? (
        <p className="mb-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-100">
          {!canChangeTicket
            ? `This ticket is ${finishedWord}. Only a Super Admin can change it.`
            : finishedWord === 'paid'
              ? 'This ticket is paid. Changing it here does not change the sale, so the ticket and sale may no longer match.'
              : 'This ticket is cancelled. Only change it to correct a mistake.'}
        </p>
      ) : !showEditActions ? (
        <p className="mb-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-100">
          {isBranchAdmin(profile)
            ? 'View only. Team Lead runs floor status. Take payment or use Return to Queue in POS.'
            : 'View only. Team Lead runs floor status. Use POS to take payment after final check.'}
        </p>
      ) : null}
      {timingWarn && (
        <p className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-100">
          <ShieldAlert size={16} aria-hidden />
          Suspicious timing: in progress → final check was under the configured threshold.
        </p>
      )}

      {useWizard ? (
        <ol className={`queue-ticket-steps mb-4 grid gap-2 ${wizardSteps.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`} aria-label={teamLeadFlow ? 'Ticket sections' : 'Ticket wizard steps'}>
          {wizardSteps.map((item, index) => {
            const state = index === safeWizardStep
              ? 'current'
              : !teamLeadFlow && index < safeWizardStep ? 'done' : 'todo'
            return (
              <li key={item.key}>
                <button
                  type="button"
                  className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    state === 'current'
                      ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30'
                      : state === 'done'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-border bg-muted/20 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                  onClick={() => setWizardStep(index)}
                  disabled={Boolean(saving)}
                  aria-current={state === 'current' ? 'step' : undefined}
                  aria-label={item.title}
                >
                  {!teamLeadFlow ? (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-background/80 text-[11px] font-bold" aria-hidden>
                      {state === 'done' ? <CheckCircle2 size={14} /> : index + 1}
                    </span>
                  ) : null}
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      ) : null}
      {teamLeadFlow && useWizard ? (
        <p className="queue-ticket-step-hint">
          {activeStepKey === 'work'
            ? teamLeadWorkGuidance
              : 'View customer and service information or make an optional change here.'}
        </p>
      ) : null}

      {overrideTargets.length && (teamLeadFlow ? activeStepKey === 'details' : showStepActions) ? (
        teamLeadFlow ? (
          <details className="queue-ticket-team-lead-more mb-3">
            <summary>Advanced · Move ticket to an earlier step</summary>
            <p className="mt-2 text-sm text-muted-foreground">
              Use this only to correct a ticket that was moved to the wrong step. Sending it back from payment cancels its POS handoff.
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              {overrideTargets.map((target) => (
                <button
                  key={target}
                  type="button"
                  disabled={Boolean(saving)}
                  onClick={() => runAction(`override-${target}`, () => runOverride(target))}
                  className="floor-touch-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-muted/30 px-4 py-3 text-sm font-semibold text-foreground transition hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {saving === `override-${target}` ? <LoaderCircle className="animate-spin" size={16} aria-hidden /> : null}
                  Move back to {STATUS_LABELS[target]}
                </button>
              ))}
            </div>
          </details>
        ) : (
          <Panel title="Admin Override" icon={Undo2} className="mb-3">
            <p className="text-sm text-muted-foreground">
              Move this ticket back to an earlier lane. Leaving For Payment cancels the pending POS handoff.
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              {overrideTargets.map((target) => (
                <button
                  key={target}
                  type="button"
                  disabled={Boolean(saving)}
                  onClick={() => runAction(`override-${target}`, () => runOverride(target))}
                  className="floor-touch-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-muted/30 px-4 py-3 text-sm font-semibold text-foreground transition hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {saving === `override-${target}` ? <LoaderCircle className="animate-spin" size={16} aria-hidden /> : null}
                  Back to {STATUS_LABELS[target]}
                </button>
              ))}
            </div>
          </Panel>
        )
      ) : null}

      <div className={useWizard ? (teamLeadFlow ? 'grid gap-3 queue-ticket-grid--team-lead' : 'grid gap-3') : variant === 'modal' ? 'queue-ticket-grid' : 'grid gap-3'}>
        {showEditActions && !finished && showTeamLeadCrewPanel ? (
          <div ref={crewPanelRef} className={`${useWizard ? (teamLeadFlow ? 'queue-ticket-team-lead-crew' : 'order-2') : variant === 'modal' ? 'queue-ticket-crew' : 'order-1'}${!showStepCrew ? ' hidden' : ''}`}>
            {variant === 'modal' && !useWizard ? (
              <details
                className="queue-ticket-crew-fold rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm"
                open={startBlockedByCrew || crewPromptRequired || undefined}
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-semibold text-foreground">
                  <UserPlus className="text-primary" size={18} aria-hidden />
                  1 · Assign crew
                </summary>
                <p className="mb-3 mt-3 text-sm text-muted-foreground">
                  {crewPromptRequired
                    ? teamLeadFlow ? 'No crew is assigned. Choose a clocked-in team member before continuing.' : 'No crew is assigned. Pick present crew and save before moving this ticket forward.'
                    : needCrewToStart
                      ? 'Open this list, tick a present crew member, then Start.'
                    : 'Optional for packages. Only staff timed in today (present or late).'}
                </p>
                <CrewPicker
                  staff={staff}
                  selectedStaff={selectedStaff}
                  setSelectedStaff={setSelectedStaff}
                  assignments={assignments}
                  staffById={staffById}
                  saving={saving}
                  onSave={() => runAction('assign', () => assignStaff(ticket, selectedStaff))}
                  compact
                />
              </details>
            ) : (
              <Panel
                title={teamLeadFlow
                  ? combineCrewAndStart
                    ? ticket.status === 'redo' ? 'Step 1 · Choose crew and restart' : 'Step 1 · Choose crew and start'
                  : crewPromptRequired ? 'Step 1 · Assign a crew member' : 'Crew for this car'
                  : '1 · Assign crew'}
                icon={UserPlus}
              >
                <p className="mb-3 text-sm text-muted-foreground">
                  {crewPromptRequired
                    ? teamLeadFlow ? 'No one is assigned yet. Choose an available team member below.' : 'No crew is assigned. Pick present crew and save before moving this ticket forward.'
                    : teamLeadFlow && hasActiveCrew
                      ? crewEditOpen
                        ? 'Choose the updated crew, then save your change.'
                        : `Assigned: ${assignedCrewNames.join(', ') || 'team member'}.`
                    : ticket.status === 'final_checking'
                      ? teamLeadFlow ? 'Choose a clocked-in team member before sending this car to payment.' : 'Assign or update present crew on this ticket (returned POS orders can also resend straight to payment without re-entering In Progress).'
                      : needCrewToStart
                        ? teamLeadFlow ? 'Choose a clocked-in, available team member below.' : 'Required before Start Service. Only staff timed in today (present or late). Busy crew stay locked.'
                        : 'Optional for packages. Only staff timed in today (present or late).'}
                </p>
                {teamLeadFlow && hasActiveCrew && !crewEditOpen ? (
                  <button
                    type="button"
                    className="floor-touch-btn min-h-11 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    onClick={() => setCrewEditOpen(true)}
                  >
                    Change crew
                  </button>
                ) : canAssignCrewAtStatus(ticket.status) ? (
                  <CrewPicker
                    staff={staff}
                    selectedStaff={selectedStaff}
                    setSelectedStaff={setSelectedStaff}
                    assignments={assignments}
                    staffById={staffById}
                    saving={saving}
                    onSave={async () => {
                      const saved = await runAction(
                        combineCrewAndStart ? 'start' : 'assign',
                        () => combineCrewAndStart ? runStart() : assignStaff(ticket, selectedStaff),
                      )
                      if (saved && teamLeadFlow) setCrewEditOpen(false)
                    }}
                    submitLabel={combineCrewAndStart
                      ? ticket.status === 'redo' ? 'Assign crew and restart service' : 'Assign crew and start service'
                      : crewPromptRequired && teamLeadFlow ? 'Save crew and continue' : teamLeadFlow ? 'Save crew change' : 'Save crew'}
                    submitDisabled={!canSaveCrew || Boolean(saving)}
                    validationMessage={needCrewToStart && !freeSelectedCrew.length && staff.some((member) => !member.is_busy_today) ? 'Choose at least one available team member.' : ''}
                    primarySubmit={teamLeadFlow}
                    compact={teamLeadFlow}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Crew assignments are locked while this ticket is {STATUS_LABELS[ticket.status] || ticket.status}.
                  </p>
                )}
              </Panel>
            )}
          </div>
        ) : null}

        {showEditActions && !finished && showStepActions && !(teamLeadFlow && combineCrewAndStart) && !nextStepNeedsCrewFirst ? (
          <div className={`${variant === 'modal' ? 'queue-ticket-actions' : ''}${teamLeadFlow ? ' queue-ticket-team-lead-actions' : variant === 'page' ? ' order-2' : ''}`} hidden={!showStepActions}>
            <Panel
              title={teamLeadFlow
                ? ticket.status === 'final_checking'
                  ? 'Step 2 · Send to payment'
                  : ticket.status === 'in_progress'
                    ? 'Step 2 · Final check'
                    : ticket.status === 'for_payment' ? 'Waiting for payment'
                      : ticket.status === 'waiting' ? 'Step 2 · Start service'
                      : ticket.status === 'redo' ? 'Step 2 · Restart service' : 'Next step'
                : '2 · Status actions'}
              icon={ArrowRight}
              className={variant === 'modal' ? 'shadow-none' : ''}
            >
              <div className={variant === 'modal' ? 'queue-action-stack' : 'grid gap-2.5'}>
                {['waiting', 'confirmed', 'redo'].includes(ticket.status) && !combineCrewAndStart ? (
                  <>
                    <ActionButton
                      disabled={Boolean(saving) || !actions.canStart || startBlockedByCrew}
                      loading={saving === 'start'}
                      onClick={() => runAction('start', runStart)}
                    >
                      {teamLeadFlow && ticket.status === 'redo'
                        ? 'Restart service'
                        : startBlockedByCrew ? 'Select crew above, then start' : 'Start service'}
                    </ActionButton>
                    {startBlockedByCrew ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-100">
                        <span>Tick at least one present crew member in Assign crew, then Start.</span>
                        {useWizard ? (
                          <button
                            type="button"
                            className="font-semibold text-primary underline underline-offset-2"
                            onClick={() => setWizardStep(0)}
                          >
                            Go to Step 1 · Assign crew
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : null}
                <div className={variant === 'modal' ? 'queue-action-secondary' : 'contents'}>
                  {['in_progress', 'redo'].includes(ticket.status) && !(teamLeadFlow && ticket.status === 'redo') ? (
                    <ActionButton
                      tone={ticket.status === 'in_progress' ? 'primary' : 'secondary'}
                      disabled={Boolean(saving) || !actions.canFinalCheck}
                      loading={saving === 'check'}
                      onClick={() => runAction('check', () => updateTicketStatus(ticket, 'final_checking'))}
                    >
                      {teamLeadFlow
                        ? ticket.status === 'redo' ? 'Restart service' : 'Move to final check'
                        : finalCheckActionLabel(canOpenPos)}
                    </ActionButton>
                  ) : null}
                  {canResendReturnedTicketDirectly(ticket.status, { canManageQueue, canPushToPayment }) ? (
                    <ActionButton
                      tone="primary"
                      disabled={Boolean(saving) || !actions.canSendToPayment}
                      loading={saving === 'payment'}
                      onClick={() => runAction('payment', () => sendTicketToPayment(ticket.booking_id))}
                    >
                      <Send size={17} aria-hidden />
                      {teamLeadFlow ? 'Send to payment' : sendToPaymentActionLabel()}
                    </ActionButton>
                  ) : null}
                  {!teamLeadFlow && (showRedoBtn || showFailedQa) && (actions.canMarkRedo || actions.canMarkFailedQa) ? (
                    <ActionButton
                      tone="secondary"
                      disabled={Boolean(saving)}
                      loading={saving === 'redo'}
                      onClick={runRedo}
                    >
                      <Undo2 size={17} aria-hidden />
                      Mark as redo
                    </ActionButton>
                  ) : null}
                </div>
                {!teamLeadFlow && actions.canCancel ? (
                  <button
                    type="button"
                    className="floor-touch-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 px-5 py-3 font-semibold text-destructive transition disabled:opacity-40 active:scale-[0.98]"
                    disabled={Boolean(saving)}
                    onClick={() => setCancelOpen(true)}
                  >
                    Cancel ticket
                  </button>
                ) : null}
              </div>
              {teamLeadFlow && ticket.status === 'for_payment' ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Branch Admin or Super Admin: find this ticket in POS and finish checkout. Team Lead queue work is complete.
                </p>
              ) : teamLeadFlow && crewPromptRequired ? (
                null
              ) : canPushToPayment ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Once the car passes final check, send it to payment. Admin and Super Admin collect it at POS.
                </p>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  Only the Team Lead sends a checked car to payment. Admin and Super Admin collect it at POS.
                </p>
              )}
            </Panel>
          </div>
        ) : null}

        {hasTeamLeadMoreActions && showStepActions && !finished ? (
          <details className="queue-ticket-team-lead-more queue-ticket-team-lead-secondary">
            <summary>More actions</summary>
            <div className="mt-3 grid gap-2">
              {(showRedoBtn || showFailedQa) && (actions.canMarkRedo || actions.canMarkFailedQa) ? (
                <ActionButton
                  tone="secondary"
                  disabled={Boolean(saving)}
                  loading={saving === 'redo'}
                  onClick={runRedo}
                >
                  <Undo2 size={17} aria-hidden />
                  Mark as redo
                </ActionButton>
              ) : null}
              {actions.canCancel ? (
                <button
                  type="button"
                  className="floor-touch-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 px-5 py-3 font-semibold text-destructive transition disabled:opacity-40 active:scale-[0.98]"
                  disabled={Boolean(saving)}
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel ticket
                </button>
              ) : null}
            </div>
          </details>
        ) : null}

        {showStepDetails ? (
        <Panel title="Ticket details" icon={CarFront} className={useWizard ? 'order-1' : variant === 'modal' ? 'queue-ticket-identity-details' : 'order-3'}>
          {variant === 'modal' ? (
            <dl className="queue-ticket-facts">
              <Fact label="Customer" value={ticket.customer_name} />
              <Fact label="Contact" value={formatCustomerContactDisplay(ticket.customer_phone, profile, { fallback: 'No contact' })} />
              <Fact label="Plate" value={ticket.vehicle_plate || 'No plate'} />
              <Fact label="Vehicle" value={[ticket.vehicle_year, ticket.vehicle_make, ticket.vehicle_model].filter(Boolean).join(' ')} />
              <Fact label="Service" value={ticket.service_name || 'Service'} />
              <Fact label="Price" value={formatMoney(ticket.final_price_minor ?? ticket.base_price_minor)} />
              <Fact label="Created" value={new Date(ticket.created_at).toLocaleString()} />
              <Fact label="Notes" value={ticket.notes || 'No internal notes'} />
              {ticket.redo_reason ? <Fact label="Redo reason" value={ticket.redo_reason} /> : null}
            </dl>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Info label="Customer" value={ticket.customer_name} />
              <Info label="Contact" value={formatCustomerContactDisplay(ticket.customer_phone, profile, { fallback: 'No contact' })} />
              <Info label="Plate" value={ticket.vehicle_plate || 'No plate'} />
              <Info label="Vehicle" value={[ticket.vehicle_year, ticket.vehicle_make, ticket.vehicle_model].filter(Boolean).join(' ')} />
              <Info label="Service" value={ticket.service_name || 'Service'} />
              <Info label="Price" value={formatMoney(ticket.final_price_minor ?? ticket.base_price_minor)} />
              <Info label="Created" value={new Date(ticket.created_at).toLocaleString()} />
              <Info label="Notes" value={ticket.notes || 'No internal notes'} />
              {ticket.redo_reason && <Info label="Redo reason" value={ticket.redo_reason} />}
            </div>
          )}
          {!useWizard ? (
            <div className="mt-4 border-t border-border pt-4">
              {!ticket.customer_id ? (
                <p className="mb-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-3 text-sm">
                  No Hakum account on this ticket. Ask them to sign up
                  {ticket.customer_phone ? (
                    <>
                      {' '}
                      at{' '}
                      <a className="font-semibold underline" href={`/signup?phone=${encodeURIComponent(ticket.customer_phone)}`}>
                        hakumautocare.com/signup
                      </a>
                    </>
                  ) : (
                    ' at hakumautocare.com/signup'
                  )}
                  {' '}
                  so this visit stays on their history.
                </p>
              ) : null}
              <CustomerNotesPanel
                customerId={ticket.customer_id || null}
                plate={ticket.vehicle_plate || ''}
                vehicleId={ticket.vehicle_id || null}
                branch={ticket.branch || ''}
              />
            </div>
          ) : null}
          {canChangeTicket && canEditServicePrice ? (
            <div className="mt-4 grid gap-3 rounded-2xl border border-border bg-muted/20 p-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                Car size (pricing)
                <select
                  value={vehicleTypeDraft}
                  onChange={(event) => setVehicleTypeDraft(normalizeVehicleType(event.target.value))}
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                >
                  {PRICING_SIZES.map((size) => (
                    <option key={size.slug} value={size.slug}>
                      {size.label}
                    </option>
                  ))}
                </select>
              </label>
              {finished ? (
                <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase sm:col-span-2">
                  Reason (required)
                  <input
                    required
                    value={priceReason}
                    onChange={(event) => setPriceReason(event.target.value)}
                    placeholder="Why car size changed on this finished ticket"
                    className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                  />
                </label>
              ) : null}
              <ActionButton
                loading={saving === 'size'}
                disabled={
                  Boolean(saving) ||
                  vehicleTypeDraft === normalizeVehicleType(ticket.vehicle_type || 'medium') ||
                  (finished && !priceReason.trim())
                }
                onClick={() => runAction('size', saveVehicleType)}
              >
                Save car size
              </ActionButton>
              <p className="sm:col-span-2 text-xs text-muted-foreground">
                Changes Small / Medium / Large / Extra Large for size-based pricing (e.g. Fortuner → Large).
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Car size:{' '}
              <span className="font-semibold capitalize text-foreground">
                {String(ticket.vehicle_type || 'medium').replace(/_/g, ' ')}
              </span>
              {showEditActions && !canEditServicePrice ? (
                <span className="mt-1 block text-xs">Service and price changes go through Sales.</span>
              ) : null}
            </p>
          )}
        </Panel>
        ) : null}

        {useWizard && showStepNotes ? (
          <Panel
            title="Customer & ticket notes"
            icon={StickyNote}
            className={teamLeadFlow && useWizard ? 'queue-ticket-team-lead-notes' : ''}
          >
            {ticket.notes ? (
              <p className="mb-3 rounded-xl border border-border bg-muted/20 px-3 py-2.5 text-sm text-foreground">
                <span className="block text-[10px] font-bold tracking-[0.14em] text-muted-foreground uppercase">
                  Internal ticket note
                </span>
                {ticket.notes}
              </p>
            ) : null}
            {!ticket.customer_id ? (
              <p className="mb-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-3 text-sm">
                No Hakum account on this ticket. Ask them to sign up
                {ticket.customer_phone ? (
                  <>
                    {' '}
                    at{' '}
                    <a className="font-semibold underline" href={`/signup?phone=${encodeURIComponent(ticket.customer_phone)}`}>
                      hakumautocare.com/signup
                    </a>
                  </>
                ) : (
                  ' at hakumautocare.com/signup'
                )}
                {' '}
                so this visit stays on their history.
              </p>
            ) : null}
            <CustomerNotesPanel
              customerId={ticket.customer_id || null}
              plate={ticket.vehicle_plate || ''}
              vehicleId={ticket.vehicle_id || null}
              branch={ticket.branch || ''}
            />
          </Panel>
        ) : null}

        {showStepDetails ? (
        <Panel title="Services on this visit" icon={Layers} className={useWizard ? 'order-3' : variant === 'modal' ? 'queue-ticket-services' : 'order-4'}>
          <p className="mb-3 text-sm text-muted-foreground">
            Line items billed for this car today.
            {canAddQueueService(profile)
              ? ' Add another service here if the customer upsells on the floor.'
              : ' Only Super Admin, Assistant Super Admin, Team Lead and Operations Lead can add services.'}
          </p>
          <div className="grid gap-2">
            {visitLines.map((line) => (
              <div
                key={line.booking_id}
                className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-foreground">
                    {line.service_name || 'Service'}
                  </p>
                  <p className="qmgr-notes mt-1 text-muted-foreground">
                    {line.notes?.trim() ? line.notes : 'No notes'}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                  {formatMoney(line.final_price_minor ?? line.base_price_minor ?? 0)}
                </span>
              </div>
            ))}
            {!visitLines.length && <p className="text-sm text-muted-foreground">No service lines found for this visit.</p>}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3">
              <span className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">Visit total</span>
              <span className="text-base font-semibold tabular-nums text-foreground">{formatMoney(visitTotalMinor)}</span>
            </div>
          </div>
          {showEditActions && canEditServicePrice && !['completed', 'cancelled'].includes(ticket.status) ? (
            <div className="mt-4 grid gap-3 rounded-2xl border border-border bg-muted/20 p-3 sm:grid-cols-[1fr_140px_auto] sm:items-end">
              {visitLines.length > 1 ? (
                <label className="sm:col-span-3 text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                  Line to modify
                  <select
                    aria-label="Line to modify"
                    value={modifyLineId}
                    onChange={(event) => {
                      const nextId = event.target.value
                      setModifyLineId(nextId)
                      const found = visitLines.find((l) => l.booking_id === nextId)
                      if (found?.service_id) setModifyServiceId(found.service_id)
                    }}
                    className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                  >
                    {visitLines.map((line) => (
                      <option key={line.booking_id} value={line.booking_id}>
                        {line.service_name || 'Service'} ({formatMoney(line.final_price_minor ?? line.base_price_minor ?? 0)})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                Modify assigned service
                <select
                  aria-label="Modify assigned service"
                  value={modifyServiceId}
                  onChange={(event) => setModifyServiceId(event.target.value)}
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                >
                  <option value="">Select replacement service…</option>
                  {bayServices.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                Price (optional)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={modifyServicePrice}
                  onChange={(event) => setModifyServicePrice(event.target.value)}
                  placeholder="Auto by size"
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                />
              </label>
              <ActionButton
                tone="secondary"
                loading={saving === 'modify-service'}
                disabled={Boolean(saving) || !modifyServiceId}
                onClick={() => runAction('modify-service', runModifyService)}
              >
                Change service
              </ActionButton>
            </div>
          ) : null}
          {canAddService ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_140px_auto] sm:items-end">
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                Add service
                <select
                  value={addServiceId}
                  onChange={(event) => setAddServiceId(event.target.value)}
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                >
                  <option value="">Pick a service…</option>
                  {bayServices.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                Price (optional)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={addServicePrice}
                  onChange={(event) => setAddServicePrice(event.target.value)}
                  placeholder="Auto by size"
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus:border-primary/60"
                />
              </label>
              <ActionButton loading={saving === 'add-service'} disabled={Boolean(saving)} onClick={() => runAction('add-service', runAddService)}>
                Add to visit
              </ActionButton>
            </div>
          ) : showEditActions && !finished ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Services can be added while the ticket is waiting or in progress.
            </p>
          ) : null}
        </Panel>
        ) : null}

        {showEditActions && (!finished || promoApplied) ? (
          <Panel title="Voucher code" icon={BadgeCheck} className={`${variant === 'modal' ? '' : 'order-4'}${!showStepNotes ? ' hidden' : ''}`}>
            {promoApplied ? (
              <p className="text-sm text-foreground">
                Applied <span className="font-mono font-semibold">{promoApplied.code}</span>
                {promoApplied.title ? ` · ${promoApplied.title}` : ''}
                {promoApplied.discount_minor
                  ? ` · saved ${formatMoney(promoApplied.discount_minor)}`
                  : ''}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                  Customer shows this code
                  <input
                    value={voucherCode}
                    onChange={(event) => setVoucherCode(event.target.value.toUpperCase())}
                    placeholder="Voucher code"
                    autoComplete="off"
                    maxLength={16}
                    className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-4 py-3 text-base uppercase text-foreground outline-none focus:border-primary/60"
                  />
                </label>
                <ActionButton
                  loading={saving === 'voucher'}
                  disabled={Boolean(saving)}
                  onClick={() =>
                    runAction('voucher', async () => {
                      const { data, error } = await supabase.rpc('apply_booking_promo_voucher', {
                        p_booking_id: ticket.booking_id || bookingId,
                        p_code: voucherCode,
                      })
                      if (error) throw error
                      if (data && data.ok === false) throw new Error(data.error || 'Voucher not applied')
                      setVoucherCode('')
                      onUpdated?.(data)
                    })
                  }
                >
                  Apply voucher
                </ActionButton>
              </div>
            )}
          </Panel>
        ) : null}

        {canChangeTicket && canEditServicePrice ? (
          <details
            className={
                `${variant === 'modal'
                ? 'queue-ticket-price rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5'
                : 'order-5 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5'}${!(teamLeadFlow ? showStepDetails : showStepActions) ? ' hidden' : ''}`
            }
            open={priceOpen}
            onToggle={(event) => setPriceOpen(event.currentTarget.open)}
          >
            <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold text-foreground">
              <BadgeCheck className="text-primary" size={18} aria-hidden />
              Adjust price (optional)
            </summary>
            <p className="mt-2 text-sm text-muted-foreground">
              {finished
                ? 'This changes the ticket price only, not the sale. Enter a reason.'
                : 'Price is already set when you create the ticket. Only open this to override — reason is optional.'}
            </p>
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                Final price in pesos
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none focus:border-primary/60"
                />
              </label>
              {showLowPriceWarning && (
                <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
                  Please confirm this amount is correct. Did you mean a higher peso amount?
                </p>
              )}
              <label className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                {finished ? 'Reason (required)' : 'Reason (optional)'}
                <input
                  required={finished}
                  value={priceReason}
                  onChange={(event) => setPriceReason(event.target.value)}
                  placeholder="Why the price changed"
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none focus:border-primary/60"
                />
              </label>
              <ActionButton loading={saving === 'price'} disabled={Boolean(saving) || (finished && !priceReason.trim())} onClick={() => runAction('price', savePrice)}>
                Save price
              </ActionButton>
            </div>
          </details>
        ) : null}
      </div>

      {useWizard && !teamLeadFlow ? (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
          {safeWizardStep > 0 ? (
            <button
              type="button"
              className="floor-touch-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-muted/30 px-4 py-2 text-sm font-semibold text-foreground transition hover:border-primary/50 disabled:opacity-40"
              onClick={() => setWizardStep(safeWizardStep - 1)}
              disabled={Boolean(saving)}
            >
              <ChevronLeft size={16} aria-hidden />
              Back
            </button>
          ) : (
            <span />
          )}
          {safeWizardStep < wizardSteps.length - 1 ? (
            <button
              type="button"
              className="floor-touch-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40"
              onClick={() => setWizardStep(safeWizardStep + 1)}
              disabled={Boolean(saving)}
            >
              Next · {wizardSteps[safeWizardStep + 1].label}
              <ChevronRight size={16} aria-hidden />
            </button>
          ) : onClose ? (
            <button
              type="button"
              className="floor-touch-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-muted/30 px-4 py-2 text-sm font-semibold text-foreground transition hover:border-primary/50 disabled:opacity-40"
              onClick={onClose}
              disabled={Boolean(saving)}
            >
              Done
            </button>
          ) : null}
        </div>
      ) : null}

      {variant === 'modal' && showEditActions ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          <Link to={`/operations/queue/${ticket.booking_id}`} className="font-semibold text-primary underline-offset-2 hover:underline">
            Open full ticket page
          </Link>
        </p>
      ) : null}

      <CancellationReasonDialog
        open={cancelOpen}
        title="Cancel ticket"
        loading={saving === 'cancel'}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => {
          runAction('cancel', async () => {
            await cancelQueueTicket(ticket, reason)
            setCancelOpen(false)
          })
        }}
      />

      <ReasonConfirmDialog
        open={Boolean(dialogConfig)}
        onOpenChange={(open) => {
          if (!open) setDialogConfig(null)
        }}
        title={dialogConfig?.title || ''}
        description={dialogConfig?.description || ''}
        mode={dialogConfig?.mode || 'prompt'}
        inputLabel={dialogConfig?.inputLabel || 'Reason'}
        placeholder={dialogConfig?.placeholder || ''}
        defaultValue={dialogConfig?.defaultValue || ''}
        confirmLabel={dialogConfig?.confirmLabel || 'Confirm'}
        confirmVariant={dialogConfig?.confirmVariant || 'default'}
        busy={Boolean(dialogConfig?.action && saving === dialogConfig.action)}
        onConfirm={(val) => {
          if (!dialogConfig) return
          const current = dialogConfig
          setDialogConfig(null)
          runAction(current.action || 'action', () => current.onConfirm?.(val))
        }}
      />
    </div>
  )
}
