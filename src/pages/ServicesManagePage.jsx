import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { useUrlQueryState } from '@/hooks/useUrlQueryState'
import { canAccessAudit, canManageServices } from '@/auth/permissions'
import { auditRecordLink } from '@/lib/auditQuery'
import { archiveService, createService, listServiceReferralEligibility, listServices, setServiceReferralEligible, updateService } from '@/lib/adminApi'
import {
  availablePricingSizes,
  formatSizePriceRange,
  PRICING_SIZES,
  serviceHasSizePricing,
  sizePricesFromService,
  emptySizePriceForm,
  suggestSizedPricePesos,
} from '@/lib/servicePricing'
import { formatMoney } from '@/queue/queueApi'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Plus } from 'lucide-react'
import ConfirmDialog from '@/components/ops/ConfirmDialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from 'sonner'
import VehicleSizesPanel from '@/components/VehicleSizesPanel'
import {
  PAY_CATEGORY_OPTIONS,
  defaultPayCategoryForCatalogScope,
  filterPosBayCatalog,
  filterPosDetailingCatalog,
  payCategoryOptionsForCatalogScope,
  serviceKindFromPayCategory,
} from '@/lib/serviceKinds'

function emptyForm(catalogScope = 'all') {
  return {
    name: '',
    slug: '',
    description: '',
    display_order: '0',
    pay_category: defaultPayCategoryForCatalogScope(catalogScope),
    price: '',
    salary_pct: '',
    duration_minutes: '60',
    sla_minutes: '',
    use_size_pricing: true,
    size_prices: emptySizePriceForm(''),
    size_enabled: { small: true, medium: true, large: true, extra_large: true },
    included_service_ids: [],
    points_award: '',
    parent_service_id: '',
  }
}

function OptionalSizePriceFields({ enabled, sizeEnabled, sizePrices, onEnabledChange, onSizeEnabledChange, onPricesChange }) {
  return (
    <div className="md:col-span-2 space-y-3 rounded-xl border border-border p-3">
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onEnabledChange(e.target.checked)}
        />
        Size pricing (Small · Medium · Large · Extra Large)
      </label>
      <p className="text-xs text-muted-foreground">
        Matches Cars catalog sizes. Off = flat price. On = all four tiers (typing Medium prefills Small/Large/XL at detailing ratios 0.85 / 1.2 / 1.4).
      </p>
      {enabled ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PRICING_SIZES.map((size) => (
            <div key={size.slug} className="flex flex-col gap-1 rounded-lg border border-border p-2">
              <label className="flex min-h-11 items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(sizeEnabled[size.slug])}
                  onChange={(e) =>
                    onSizeEnabledChange({ ...sizeEnabled, [size.slug]: e.target.checked })
                  }
                />
                {size.label}
              </label>
              <Input aria-label={`${size.label} price`}
                type="number"
                min="0"
                step="0.01"
                className="min-h-11"
                disabled={!sizeEnabled[size.slug]}
                value={sizePrices[size.slug] ?? ''}
                onChange={(e) => {
                  if (size.slug === 'medium') {
                    onPricesChange(suggestSizedPricePesos(e.target.value))
                    return
                  }
                  onPricesChange({ ...sizePrices, [size.slug]: e.target.value })
                }}
                placeholder="0.00"
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function PackageIncludesField({ services, value, onChange, selfId }) {
  const options = (services || []).filter(
    (s) =>
      s.id !== selfId &&
      s.is_active &&
      !s.is_archived &&
      serviceKindFromPayCategory(s.pay_category) === 'service',
  )
  const selected = new Set(value || [])
  return (
    <div className="md:col-span-2 space-y-2">
      <Label>Included services (packages)</Label>
      <p className="text-xs text-muted-foreground">
        Mixed bundle of bay services. Leave empty for a custom package with its own price.
      </p>
      <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-border p-3 sm:grid-cols-2">
        {options.map((svc) => (
          <label key={svc.id} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.has(svc.id)}
              onChange={(e) => {
                const next = new Set(selected)
                if (e.target.checked) next.add(svc.id)
                else next.delete(svc.id)
                onChange([...next])
              }}
            />
            {svc.name}
          </label>
        ))}
        {!options.length ? (
          <p className="text-xs text-muted-foreground">Create bay services first, then attach them here.</p>
        ) : null}
      </div>
    </div>
  )
}

function sizePayloadFromForm(form) {
  if (!form.use_size_pricing) return {}
  const out = {}
  for (const size of PRICING_SIZES) {
    if (!form.size_enabled?.[size.slug]) continue
    out[size.slug] = form.size_prices?.[size.slug] ?? ''
  }
  return out
}

function formFromService(row) {
  const sized = serviceHasSizePricing(row)
  const prices = sizePricesFromService(row)
  const size_enabled = Object.fromEntries(
    PRICING_SIZES.map((sz) => [sz.slug, sized && prices[sz.slug] !== '']),
  )
  return {
    ...row,
    price: String(Number(row.price_minor || 0) / 100),
    description: row.description || '',
    salary_pct: row.salary_pct == null || row.salary_pct === '' ? '' : String(row.salary_pct),
    duration_minutes: row.duration_minutes != null ? String(row.duration_minutes) : '60',
    sla_minutes: row.sla_minutes != null && row.sla_minutes !== '' ? String(row.sla_minutes) : '',
    use_size_pricing: sized,
    size_prices: prices,
    size_enabled,
    included_service_ids: row.included_service_ids || [],
    pay_category: row.pay_category || 'general',
    points_award: row.points_award == null ? '' : String(row.points_award),
    parent_service_id: row.parent_service_id || '',
  }
}

const LOCKED_MSG = 'Inventory is locked. Ask Super Admin to unlock.'

export default function ServicesManagePage({
  embedded = false,
  catalogScope = 'all',
  onScopeChange = null,
  crudLocked = false,
  canMutate = true,
} = {}) {
  const { profile } = useAuth()
  const [services, setServices] = useState([])
  const [form, setForm] = useState(() => emptyForm(catalogScope))
  const [editing, setEditing] = useState(null)
  // Refer a friend: null until the database has the column.
  const [referralEligible, setReferralEligible] = useState(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [archiveTargetId, setArchiveTargetId] = useState(null)
  const [query, setQuery] = useUrlQueryState()

  const categoryOptions = useMemo(
    () => payCategoryOptionsForCatalogScope(catalogScope),
    [catalogScope],
  )

  const load = useCallback(async () => {
    try {
      setServices(await listServices({ includeArchived: false }))
      listServiceReferralEligibility().then(setReferralEligible).catch(() => setReferralEligible(null))
    } catch (err) {
      toast.error(err.message)
    }
  }, [])

  useEffect(() => {
    if (canManageServices(profile)) load()
  }, [load, profile])

  useEffect(() => {
    setForm(emptyForm(catalogScope))
    setEditing(null)
  }, [catalogScope])

  const scopeCounts = useMemo(() => {
    const allRows = services || []
    return {
      all: allRows.length,
      bay: filterPosBayCatalog(allRows).length,
      detailing: filterPosDetailingCatalog(allRows).length,
    }
  }, [services])

  const scopedRows = useMemo(() => {
    const base =
      catalogScope === 'bay'
        ? filterPosBayCatalog(services)
        : catalogScope === 'detailing'
          ? filterPosDetailingCatalog(services)
          : services || []
    const needle = query.trim().toLowerCase()
    if (!needle) return base
    return base.filter((s) =>
      `${s.name || ''} ${s.slug || ''} ${s.pay_category || ''}`.toLowerCase().includes(needle),
    )
  }, [services, catalogScope, query])

  const nameById = useMemo(() => Object.fromEntries((services || []).map((s) => [s.id, s.name])), [services])

  if (!canManageServices(profile)) {
    if (embedded) return null
    return <Navigate to="/operations/access-denied" replace />
  }

  function assertCanMutate() {
    if (canMutate) return true
    toast.error(LOCKED_MSG)
    return false
  }

  async function onCreate(event) {
    event.preventDefault()
    if (!assertCanMutate()) return
    setSaving(true)
    try {
      const size_prices = sizePayloadFromForm(form)
      await createService({
        ...form,
        price: form.price,
        size_prices,
        included_service_ids:
          serviceKindFromPayCategory(form.pay_category) === 'package' ? form.included_service_ids : [],
      })
      toast.success('Catalog item created')
      setForm(emptyForm(catalogScope))
      setCreateOpen(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function onSaveEdit(event) {
    event.preventDefault()
    if (!editing) return
    if (!assertCanMutate()) return
    setSaving(true)
    try {
      const size_prices = sizePayloadFromForm(editing)
      await updateService(editing.id, {
        name: editing.name,
        slug: editing.slug,
        description: editing.description,
        price: editing.price,
        size_prices,
        pay_category: editing.pay_category,
        display_order: editing.display_order,
        is_active: editing.is_active,
        salary_pct: editing.salary_pct,
        duration_minutes: editing.duration_minutes,
        sla_minutes: editing.sla_minutes,
        points_award: editing.points_award,
        parent_service_id: editing.parent_service_id,
        included_service_ids:
          serviceKindFromPayCategory(editing.pay_category) === 'package'
            ? editing.included_service_ids || []
            : [],
      })
      if (referralEligible && typeof editing.referral_eligible === 'boolean' && editing.referral_eligible !== Boolean(referralEligible[editing.id])) {
        await setServiceReferralEligible(editing.id, editing.referral_eligible)
      }
      toast.success('Updated')
      setEditing(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(row) {
    if (!assertCanMutate()) return
    setSaving(true)
    try {
      const edit = formFromService(row)
      await updateService(row.id, {
        name: row.name,
        slug: row.slug,
        description: row.description,
        price: edit.price,
        size_prices: sizePayloadFromForm(edit),
        pay_category: row.pay_category || 'general',
        display_order: row.display_order,
        is_active: !row.is_active,
        salary_pct: row.salary_pct,
        duration_minutes: row.duration_minutes,
        sla_minutes: row.sla_minutes,
        points_award: row.points_award,
        parent_service_id: row.parent_service_id,
        included_service_ids: row.included_service_ids || [],
      })
      toast.success(row.is_active ? 'Deactivated' : 'Activated')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function performArchive(id) {
    if (!id || !assertCanMutate()) return
    setSaving(true)
    try {
      await archiveService(id)
      toast.success('Archived')
      setArchiveTargetId(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  function onArchive(id) {
    if (!assertCanMutate()) return
    setArchiveTargetId(id)
  }

  const isPackage = serviceKindFromPayCategory(form.pay_category) === 'package'
  const editingIsPackage = editing && serviceKindFromPayCategory(editing.pay_category) === 'package'
  const scopeTitle =
    catalogScope === 'detailing'
      ? 'Detailing packages'
      : catalogScope === 'bay'
        ? 'Services & packages'
        : 'Services & detailing'
  const createLabel =
    catalogScope === 'detailing'
      ? 'Add detailing service'
      : catalogScope === 'bay'
        ? 'Add service or package'
        : 'Add catalog item'

  return (
    <section className="flex flex-col gap-6">
      {crudLocked && !canMutate ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground" role="status">
          {LOCKED_MSG}
        </p>
      ) : null}
      {!embedded && (
        <div>
          <p className="mb-2 text-xs font-bold tracking-[0.22em] text-primary uppercase">Catalog</p>
          <h1 className="text-3xl font-semibold tracking-tight">Service management</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Services and packages share the POS bay tab. Detailing is separate (multi-day). Size pricing is
            optional per item.
          </p>
        </div>
      )}
      {embedded && (
        <p className="text-sm text-muted-foreground">
          {catalogScope === 'detailing'
            ? 'Multi-day jobs (Ceramic, Tint, PPF, Paint Maintenance). Optional size pricing when rates differ by car size.'
            : catalogScope === 'bay'
              ? 'Same-day bay work. Packages can bundle services or use a custom price. Flat price by default; size pricing optional.'
              : 'All same-day wash services, packages, and multi-day detailing tiers in one place.'}
        </p>
      )}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{createLabel}</DialogTitle>
            <DialogDescription>
              {catalogScope === 'detailing'
                ? 'Creates rows on the POS Detailing tab and Bookings board.'
                : 'Creates rows on the POS Services & packages tab. Packages = mixed services or custom price.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreate} className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label>Name</Label>
              <Input aria-label="Name" required minLength={2} className="min-h-11" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Slug</Label>
              <Input aria-label="Service slug" className="min-h-11" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} placeholder="auto-from-name" />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Category</Label>
              <Select value={form.pay_category} onValueChange={(pay_category) => setForm({ ...form, pay_category })}>
                <SelectTrigger aria-label="Category" className="min-h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Catalog price (₱)</Label>
              <Input aria-label="Catalog price (₱)"
                required
                type="number"
                min="0"
                step="0.01"
                className="min-h-11"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                disabled={form.use_size_pricing}
              />
              {form.use_size_pricing ? (
                <p className="text-xs text-muted-foreground">Uses Medium (or first enabled size) as catalog price.</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Salary % (optional)</Label>
              <Input aria-label="Salary percent (optional)"
                type="number"
                min="0"
                max="100"
                step="0.1"
                className="min-h-11"
                value={form.salary_pct}
                onChange={(e) => setForm({ ...form, salary_pct: e.target.value })}
                placeholder="Blank = global wash pool"
              />
              <p className="text-xs text-muted-foreground">
                Paid through the Daily Sheet crew pay (replaces the global wash-pool % for this SKU). Blank = company wash pool.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Duration (minutes)</Label>
              <Input aria-label="Duration (minutes)"
                type="number"
                min="1"
                step="1"
                className="min-h-11"
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>SLA (minutes, optional)</Label>
              <Input aria-label="SLA in minutes (optional)"
                type="number"
                min="1"
                step="1"
                className="min-h-11"
                value={form.sla_minutes}
                onChange={(e) => setForm({ ...form, sla_minutes: e.target.value })}
                placeholder="Red in queue/KPI if over"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="svc-points">Points earned</Label>
              <Input
                id="svc-points"
                type="number"
                min="0"
                max="1000"
                className="min-h-11"
                value={form.points_award}
                onChange={(e) => setForm({ ...form, points_award: e.target.value })}
                placeholder="Blank uses the shop default"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Package of</Label>
              <Select
                value={form.parent_service_id || 'none'}
                onValueChange={(parent_service_id) =>
                  setForm({
                    ...form,
                    parent_service_id: parent_service_id === 'none' ? '' : parent_service_id,
                    pay_category: parent_service_id === 'none' ? form.pay_category : 'detailing',
                  })
                }
              >
                <SelectTrigger aria-label="Package of" className="min-h-11 w-full"><SelectValue placeholder="Not a package" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not a package</SelectItem>
                  {services
                    .filter((row) => !row.parent_service_id && (row.pay_category === 'detailing' || ['ceramic-coating', 'paint-maintenance', 'nano-ceramic-tint', 'paint-protection-film'].includes(row.slug)))
                    .map((row) => (
                      <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-2 flex flex-col gap-2">
              <Label>Description</Label>
              <Input aria-label="Description"
                className="min-h-11"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Shown on packages / custom notes"
              />
            </div>
            {isPackage ? (
              <PackageIncludesField
                services={services}
                value={form.included_service_ids}
                onChange={(included_service_ids) => setForm({ ...form, included_service_ids })}
              />
            ) : null}
            <OptionalSizePriceFields
              enabled={form.use_size_pricing}
              sizeEnabled={form.size_enabled}
              sizePrices={form.size_prices}
              onEnabledChange={(use_size_pricing) => {
                if (!use_size_pricing) {
                  setForm({ ...form, use_size_pricing: false })
                  return
                }
                const mid = form.size_prices?.medium || form.price
                setForm({
                  ...form,
                  use_size_pricing: true,
                  size_enabled: { small: true, medium: true, large: true, extra_large: true },
                  size_prices: mid ? suggestSizedPricePesos(mid) : emptySizePriceForm(''),
                })
              }}
              onSizeEnabledChange={(size_enabled) => setForm({ ...form, size_enabled })}
              onPricesChange={(size_prices) => setForm({ ...form, size_prices, price: size_prices.medium || form.price })}
            />
            <DialogFooter className="md:col-span-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="min-h-11" disabled={saving}>
                {saving ? 'Saving…' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <CardTitle>{scopeTitle}</CardTitle>
              <CardDescription>
                {scopedRows.length} active item{scopedRows.length === 1 ? '' : 's'}
                {query.trim() ? ` matching “${query.trim()}”` : ' in this view'}
              </CardDescription>
            </div>
            <Button type="button" className="min-h-11 shrink-0" onClick={() => setCreateOpen(true)} disabled={!canMutate}>
              <Plus size={16} className="mr-1.5" aria-hidden />
              {createLabel}
            </Button>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {onScopeChange ? (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter catalog scope">
                {[
                  { id: 'all', label: 'All services', count: scopeCounts.all },
                  { id: 'bay', label: 'Services & packages', count: scopeCounts.bay },
                  { id: 'detailing', label: 'Detailing', count: scopeCounts.detailing },
                ].map((opt) => {
                  const selected = catalogScope === opt.id
                  return (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={selected ? 'default' : 'outline'}
                      aria-pressed={selected}
                      className="min-h-11 rounded-full px-3.5 transition-transform duration-150 active:scale-[0.97]"
                      onClick={() => onScopeChange(opt.id)}
                    >
                      {opt.label}{' '}
                      <span className="ml-1 font-mono text-xs tabular-nums opacity-80">({opt.count})</span>
                    </Button>
                  )
                })}
              </div>
            ) : <div />}

            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search service, package, slug…"
              aria-label="Search services and detailing"
              className="min-h-11 sm:max-w-xs"
            />
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Duration / SLA</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!scopedRows.length ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-sm text-muted-foreground">
                    Nothing here yet — use {createLabel} to create the first item.
                  </TableCell>
                </TableRow>
              ) : (
                scopedRows.map((s) => {
                  const kind = serviceKindFromPayCategory(s.pay_category)
                  const includes = (s.included_service_ids || []).map((id) => nameById[id] || id.slice(0, 6))
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-muted-foreground">{s.slug}</div>
                        {s.parent_service_id ? (
                          <div className="mt-1 text-[10px] text-muted-foreground">Package of {nameById[s.parent_service_id] || 'service'}</div>
                        ) : null}
                        {s.points_award > 0 ? (
                          <div className="text-[10px] text-muted-foreground">{s.points_award} points</div>
                        ) : null}
                        {kind === 'package' && includes.length ? (
                          <div className="mt-1 text-[10px] text-muted-foreground">Includes: {includes.join(' · ')}</div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <Badge variant="outline">
                            {PAY_CATEGORY_OPTIONS.find((c) => c.value === (s.pay_category || 'general'))?.label
                              || s.pay_category}
                          </Badge>
                          <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{kind}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm tabular-nums">{formatSizePriceRange(s, formatMoney)}</div>
                        {serviceHasSizePricing(s) ? (
                          <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-muted-foreground">
                            {availablePricingSizes(s).map((sz) => (
                              <span key={sz.slug}>
                                {sz.label[0]} {formatMoney(s.size_prices?.[sz.slug])}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[10px] text-muted-foreground">Flat</div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm tabular-nums text-muted-foreground">
                        {s.duration_minutes != null ? `${s.duration_minutes}m` : '—'}
                        {s.sla_minutes != null ? ` / SLA ${s.sla_minutes}m` : ''}
                      </TableCell>
                      <TableCell>{s.is_active ? <Badge>Active</Badge> : <Badge variant="secondary">Inactive</Badge>}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" className="min-h-11" disabled={saving} onClick={() => setEditing(formFromService(s))}>
                            Edit
                          </Button>
                          <Button size="sm" variant="ghost" className="min-h-11" disabled={!canMutate || saving} onClick={() => toggleActive(s)}>
                            {s.is_active ? 'Deactivate' : 'Activate'}
                          </Button>
                          <Button size="sm" variant="ghost" className="min-h-11" disabled={!canMutate || saving} onClick={() => onArchive(s.id)}>
                            Archive
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {catalogScope !== 'detailing' ? <VehicleSizesPanel /> : null}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit {catalogScope === 'detailing' ? 'detailing' : 'catalog'} item</DialogTitle>
            {canAccessAudit(profile) ? (
              <Link className="text-sm text-primary underline underline-offset-2" to={auditRecordLink('service', editing?.id)}>
                See changes
              </Link>
            ) : null}
          </DialogHeader>
          {editing && (
            <form onSubmit={onSaveEdit} className="flex flex-col gap-4">
              <fieldset disabled={!canMutate} className="contents">
              <div className="flex flex-col gap-2">
                <Label>Name</Label>
                <Input aria-label="Name" required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Category</Label>
                <Select
                  value={editing.pay_category || defaultPayCategoryForCatalogScope(catalogScope)}
                  onValueChange={(pay_category) => setEditing({ ...editing, pay_category })}
                >
                  <SelectTrigger aria-label="Category" className="min-h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categoryOptions.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {referralEligible ? (
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={typeof editing.referral_eligible === 'boolean' ? editing.referral_eligible : Boolean(referralEligible[editing.id])}
                    onChange={(e) => setEditing({ ...editing, referral_eligible: e.target.checked })}
                  />
                  <span className="text-sm">
                    <span className="font-medium">Counts for refer a friend</span>
                    <span className="block text-muted-foreground">Detailing and up only — leave carwash off.</span>
                  </span>
                </label>
              ) : null}
              <div className="flex flex-col gap-2">
                <Label>Catalog price (₱)</Label>
                <Input aria-label="Catalog price (₱)"
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  className="min-h-11"
                  value={editing.price}
                  onChange={(e) => setEditing({ ...editing, price: e.target.value })}
                  disabled={editing.use_size_pricing}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Salary % (optional)</Label>
                <Input aria-label="Salary percent (optional)"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  className="min-h-11"
                  value={editing.salary_pct ?? ''}
                  onChange={(e) => setEditing({ ...editing, salary_pct: e.target.value })}
                  placeholder="Blank = global wash pool"
                />
                <p className="text-xs text-muted-foreground">
                  Paid through the Daily Sheet crew pay (replaces the global wash-pool % for this SKU).
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label>Duration (minutes)</Label>
                  <Input aria-label="Duration (minutes)"
                    type="number"
                    min="1"
                    step="1"
                    className="min-h-11"
                    value={editing.duration_minutes ?? ''}
                    onChange={(e) => setEditing({ ...editing, duration_minutes: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label>SLA (minutes)</Label>
                  <Input aria-label="SLA in minutes"
                    type="number"
                    min="1"
                    step="1"
                    className="min-h-11"
                    value={editing.sla_minutes ?? ''}
                    onChange={(e) => setEditing({ ...editing, sla_minutes: e.target.value })}
                    placeholder="Optional"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="edit-points">Points earned</Label>
                  <Input
                    id="edit-points"
                    type="number"
                    min="0"
                    max="1000"
                    className="min-h-11"
                    value={editing.points_award ?? ''}
                    onChange={(e) => setEditing({ ...editing, points_award: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Package of</Label>
                  <Select
                    value={editing.parent_service_id || 'none'}
                    onValueChange={(parent_service_id) =>
                      setEditing({
                        ...editing,
                        parent_service_id: parent_service_id === 'none' ? '' : parent_service_id,
                      })
                    }
                  >
                    <SelectTrigger aria-label="Package of" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not a package</SelectItem>
                      {services
                        .filter((row) => row.id !== editing.id && !row.parent_service_id)
                        .map((row) => (
                          <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Description</Label>
                <Input aria-label="Description"
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>
              {editingIsPackage ? (
                <PackageIncludesField
                  services={services}
                  selfId={editing.id}
                  value={editing.included_service_ids}
                  onChange={(included_service_ids) => setEditing({ ...editing, included_service_ids })}
                />
              ) : null}
              <OptionalSizePriceFields
                enabled={editing.use_size_pricing}
                sizeEnabled={editing.size_enabled}
                sizePrices={editing.size_prices}
                onEnabledChange={(use_size_pricing) => {
                  if (!use_size_pricing) {
                    setEditing({ ...editing, use_size_pricing: false })
                    return
                  }
                  const mid = editing.size_prices?.medium || editing.price
                  setEditing({
                    ...editing,
                    use_size_pricing: true,
                    size_enabled: { small: true, medium: true, large: true, extra_large: true },
                    size_prices: mid ? suggestSizedPricePesos(mid) : emptySizePriceForm(''),
                  })
                }}
                onSizeEnabledChange={(size_enabled) => setEditing({ ...editing, size_enabled })}
                onPricesChange={(size_prices) => setEditing({ ...editing, size_prices, price: size_prices.medium || editing.price })}
              />
              </fieldset>
              <DialogFooter>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" className="min-h-11" disabled={saving || !canMutate}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveTargetId)}
        onOpenChange={(open) => {
          if (!open && !saving) setArchiveTargetId(null)
        }}
        title="Archive catalog item?"
        description="Archived services stay on old tickets and receipts but are hidden from POS and booking."
        confirmLabel={saving ? 'Archiving…' : 'Archive'}
        pending={saving}
        onConfirm={() => performArchive(archiveTargetId)}
      />
    </section>
  )
}
