import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Crown, Gift, Pencil, Plus, Settings2, Sparkles } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { isOwnerLevel, canAccessMemberships } from '@/auth/permissions'
import {
  assignCustomerMembership,
  createLoyaltyMilestone,
  createMembershipTier,
  getLoyaltyProgramSettings,
  listActiveCustomerMemberships,
  listCustomersForMembership,
  listLoyaltyMilestones,
  listMembershipTiers,
  listServices,
  revokeCustomerMembership,
  updateLoyaltyMilestone,
  updateLoyaltyProgramSettings,
  updateMembershipTier,
  updateServiceLoyaltyWeight,
  updateServicePointsAward,
} from '@/lib/adminApi'
import { LOYALTY_PAY_CATEGORIES } from '@/lib/loyaltyLogic'
import { formatMoney } from '@/queue/queueApi'
import { formatSizePriceRange } from '@/lib/servicePricing'
import OpsGuideCard from '@/components/ops/OpsGuideCard'
import OpsPageShell from '@/components/ops/OpsPageShell'
import ConfirmDialog from '@/components/ops/ConfirmDialog'
import ReferralSettingsCard from '@/components/ops/ReferralSettingsCard'
import OpsTabList from '@/components/ops/OpsTabBar'
import { MEMBERSHIPS_WORKFLOW_STEPS } from '@/components/ops/opsGuideCopy'
import { opsTabSearchParams, resolveOpsTab } from '@/lib/opsShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

const MEMBERSHIP_TAB_IDS = ['program', 'tiers', 'loyalty', 'scoring', 'assign']

/** Source-scan contract — keep literal ids for ops shell tests. */
const MEMBERSHIPS_SHELL_TABS = Object.freeze([
  { id: 'program', label: 'Program', icon: Settings2 },
  { id: 'tiers', label: 'Loyalty tiers', icon: Crown },
  { id: 'loyalty', label: 'Stamp thresholds', icon: Gift },
  { id: 'scoring', label: 'Service scoring', icon: Sparkles },
  { id: 'assign', label: 'Assign members', icon: Plus },
])

const emptyTier = {
  name: '',
  min_visits: '1',
  max_visits: '',
  starting_price: '0',
  discount_percent: '0',
  loyalty_multiplier: '1',
  benefits: '',
  included_services: '',
}

const emptyMilestone = {
  threshold_points: '',
  reward_label: '',
  reward_description: '',
  sort_order: '0',
}

const emptyProgramForm = {
  card_slots: '15',
  stamps_enabled: true,
  points_enabled: true,
  memberships_enabled: true,
  stamp_earn_mode: 'all_weighted',
  stamp_pay_categories: ['wash'],
  apply_membership_multiplier_to_stamps: false,
  wrap_stamps_at_card: false,
}

function settingsToProgramForm(row) {
  return {
    card_slots: String(row?.card_slots || 15),
    stamps_enabled: row?.stamps_enabled !== false,
    points_enabled: row?.points_enabled !== false,
    memberships_enabled: row?.memberships_enabled !== false,
    stamp_earn_mode: row?.stamp_earn_mode || 'all_weighted',
    stamp_pay_categories: Array.isArray(row?.stamp_pay_categories) && row.stamp_pay_categories.length
      ? [...row.stamp_pay_categories]
      : ['wash'],
    apply_membership_multiplier_to_stamps: !!row?.apply_membership_multiplier_to_stamps,
    wrap_stamps_at_card: !!row?.wrap_stamps_at_card,
  }
}

export default function MembershipsPage({ embedded = false } = {}) {
  const { profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  // The loyalty program: the Owner or an assistant owner with memberships (the referral card: crm).
  const superAdmin = isOwnerLevel(profile, 'memberships')
  const canEditReferrals = isOwnerLevel(profile, 'crm')
  const defaultTab = superAdmin ? 'program' : 'tiers'
  const allowedTabs = superAdmin ? MEMBERSHIP_TAB_IDS : MEMBERSHIP_TAB_IDS.filter((id) => id !== 'program')
  const tab = resolveOpsTab(searchParams.get(embedded ? 'mtab' : 'tab'), allowedTabs, defaultTab)
  const visibleTabs = MEMBERSHIPS_SHELL_TABS.filter((item) => allowedTabs.includes(item.id))
  const [tiers, setTiers] = useState([])
  const [milestones, setMilestones] = useState([])
  const [services, setServices] = useState([])
  const [customers, setCustomers] = useState([])
  const [activeMemberships, setActiveMemberships] = useState([])
  const [settings, setSettings] = useState({ card_slots: 15 })
  const [programForm, setProgramForm] = useState(emptyProgramForm)
  const [tierForm, setTierForm] = useState(emptyTier)
  const [milestoneForm, setMilestoneForm] = useState(emptyMilestone)
  const [assignForm, setAssignForm] = useState({ customer_id: '', tier_id: '', starts_at: '', ends_at: '' })
  const [customerSearch, setCustomerSearch] = useState('')
  const [createOpen, setCreateOpen] = useState('')
  const [editingTier, setEditingTier] = useState(null)
  const [editingMilestone, setEditingMilestone] = useState(null)
  const [weightDrafts, setWeightDrafts] = useState({})
  const [pointsDrafts, setPointsDrafts] = useState({})
  const [saving, setSaving] = useState(false)
  const [revokeTarget, setRevokeTarget] = useState(null)

  const load = useCallback(async () => {
    const [tierRows, milestoneRows, serviceRows, settingsRow, customerRows, membershipRows] = await Promise.all([
      listMembershipTiers(),
      listLoyaltyMilestones({ includeInactive: true }),
      listServices({ includeArchived: false }),
      getLoyaltyProgramSettings(),
      listCustomersForMembership(),
      listActiveCustomerMemberships(),
    ])
    setTiers(tierRows)
    setMilestones(milestoneRows)
    setServices(serviceRows)
    setSettings(settingsRow)
    setProgramForm(settingsToProgramForm(settingsRow))
    setCustomers(customerRows)
    setActiveMemberships(membershipRows)
    setWeightDrafts(Object.fromEntries(serviceRows.map((s) => [s.id, String(s.loyalty_weight ?? 1)])))
    setPointsDrafts(Object.fromEntries(serviceRows.map((s) => [s.id, String(s.points_award ?? 0)])))
  }, [])

  useEffect(() => {
    if (canAccessMemberships(profile)) load().catch((e) => toast.error(e.message))
  }, [load, profile])

  const activeTiers = useMemo(() => tiers.filter((t) => t.is_active), [tiers])
  const filteredAssignCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) =>
      [c.full_name, c.phone, c.email].filter(Boolean).join(' ').toLowerCase().includes(q),
    )
  }, [customers, customerSearch])

  if (!canAccessMemberships(profile)) return <Navigate to="/operations/access-denied" replace />

  function setShellTab(next) {
    if (!embedded) {
      setSearchParams(opsTabSearchParams(next, defaultTab), { replace: true })
      return
    }
    setSearchParams((prev) => {
      const n = new URLSearchParams(prev)
      if (next === defaultTab) n.delete('mtab')
      else n.set('mtab', next)
      return n
    }, { replace: true })
  }

  const membershipStepIcons = {
    program: Settings2,
    tiers: Crown,
    loyalty: Gift,
    scoring: Sparkles,
    assign: Plus,
  }

  async function onCreateTier(event) {
    event.preventDefault()
    setSaving(true)
    try {
      await createMembershipTier(tierForm)
      toast.success('Membership tier created')
      setTierForm(emptyTier)
      setCreateOpen('')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function onSaveTier(event) {
    event.preventDefault()
    if (!editingTier) return
    setSaving(true)
    try {
      await updateMembershipTier(editingTier.id, editingTier)
      toast.success('Tier updated')
      setEditingTier(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleTierActive(tier) {
    try {
      await updateMembershipTier(tier.id, {
        name: tier.name,
        min_visits: tier.min_visits,
        max_visits: tier.max_visits,
        starting_price: Number(tier.starting_price_minor || 0) / 100,
        discount_percent: tier.discount_percent,
        loyalty_multiplier: tier.loyalty_multiplier,
        benefits: tier.benefits,
        included_services: tier.included_services,
        is_active: !tier.is_active,
      })
      toast.success(tier.is_active ? 'Tier deactivated' : 'Tier activated')
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  async function onCreateMilestone(event) {
    event.preventDefault()
    setSaving(true)
    try {
      await createLoyaltyMilestone(milestoneForm)
      toast.success('Milestone created')
      setMilestoneForm(emptyMilestone)
      setCreateOpen('')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function onSaveMilestone(event) {
    event.preventDefault()
    if (!editingMilestone) return
    setSaving(true)
    try {
      await updateLoyaltyMilestone(editingMilestone.id, editingMilestone)
      toast.success('Milestone updated')
      setEditingMilestone(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function onSaveProgram(event) {
    event.preventDefault()
    if (!superAdmin) {
      toast.error('Only the Owner or an assistant owner can change loyalty program settings.')
      return
    }
    setSaving(true)
    try {
      await updateLoyaltyProgramSettings(programForm)
      toast.success('Loyalty program settings saved')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  function togglePayCategory(value) {
    setProgramForm((f) => {
      const has = f.stamp_pay_categories.includes(value)
      const next = has
        ? f.stamp_pay_categories.filter((c) => c !== value)
        : [...f.stamp_pay_categories, value]
      return { ...f, stamp_pay_categories: next }
    })
  }

  async function saveServiceWeight(serviceId) {
    if (!superAdmin || !isOwnerLevel(profile, 'services_merch')) {
      toast.error('Only the Owner or an assistant owner can edit service loyalty scores.')
      return
    }
    try {
      await updateServiceLoyaltyWeight(serviceId, weightDrafts[serviceId])
      await updateServicePointsAward(serviceId, pointsDrafts[serviceId])
      toast.success('Service score updated')
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  async function onAssignMembership(event) {
    event.preventDefault()
    if (assignForm.starts_at && assignForm.ends_at && assignForm.ends_at < assignForm.starts_at) {
      toast.error('End date must be on or after start date')
      return
    }
    setSaving(true)
    try {
      await assignCustomerMembership(assignForm)
      toast.success('Membership assigned')
      setAssignForm((f) => ({ ...f, customer_id: '', starts_at: '', ends_at: '' }))
      setCustomerSearch('')
      setCreateOpen('')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function confirmRevokeMembership() {
    if (!revokeTarget) return
    setSaving(true)
    try {
      await revokeCustomerMembership(revokeTarget.id)
      toast.success('Membership revoked')
      setRevokeTarget(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const inner = (
    <>
      {!embedded ? (
        <OpsGuideCard
          title="How memberships work"
          description="Program toggles, tiers, stamp milestones, and service weights feed POS and CRM on the next checkout."
          steps={MEMBERSHIPS_WORKFLOW_STEPS.filter((step) => step.id !== 'program' || superAdmin)}
          stepIcons={membershipStepIcons}
        />
      ) : null}

      <Tabs value={tab} onValueChange={setShellTab}>
        <OpsTabList tabs={visibleTabs} aria-label="Membership sections" />

        {superAdmin ? (
          <TabsContent value="program" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Loyalty program controls</CardTitle>
                <CardDescription>
                  Kill-switches and earn rules for stamps, spend points, and paid memberships. Changes apply on the next POS checkout.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={onSaveProgram} className="flex flex-col gap-6">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      ['stamps_enabled', 'Stamp card', 'Customers earn stamps on paid services'],
                      ['points_enabled', 'Spend points', '₱1 of service spend ≈ 1 point × membership multiplier'],
                      ['memberships_enabled', 'Memberships', 'Paid tiers and multipliers stay active'],
                    ].map(([key, label, hint]) => (
                      <label key={key} className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
                        <span className="flex items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={!!programForm[key]}
                            onChange={(e) => setProgramForm({ ...programForm, [key]: e.target.checked })}
                          />
                          {label}
                        </span>
                        <span className="text-xs text-muted-foreground">{hint}</span>
                      </label>
                    ))}
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="card-slots">Stamp card slots</Label>
                      <Input
                        id="card-slots"
                        type="number"
                        min="5"
                        max="50"
                        className="w-32"
                        value={programForm.card_slots}
                        onChange={(e) => setProgramForm({ ...programForm, card_slots: e.target.value })}
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label>Stamp earn mode</Label>
                      <Select
                        value={programForm.stamp_earn_mode}
                        onValueChange={(v) => setProgramForm({ ...programForm, stamp_earn_mode: v })}
                      >
                        <SelectTrigger aria-label="Stamp earn mode"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all_weighted">All services with score &gt; 0</SelectItem>
                          <SelectItem value="pay_categories">Only selected categories (e.g. carwash)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {programForm.stamp_earn_mode === 'pay_categories' ? (
                    <div className="flex flex-col gap-2">
                      <Label>Categories that earn stamps</Label>
                      <div className="flex flex-wrap gap-3">
                        {LOYALTY_PAY_CATEGORIES.map((c) => (
                          <label key={c.value} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={programForm.stamp_pay_categories.includes(c.value)}
                              onChange={() => togglePayCategory(c.value)}
                            />
                            {c.label}
                          </label>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Tip: select Wash only for carwash-stamp programs. Per-service scores still apply inside those categories.
                      </p>
                    </div>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={programForm.apply_membership_multiplier_to_stamps}
                        onChange={(e) =>
                          setProgramForm({ ...programForm, apply_membership_multiplier_to_stamps: e.target.checked })
                        }
                      />
                      <span>
                        <span className="font-medium">Multiply stamps by membership</span>
                        <span className="block text-xs text-muted-foreground">
                          Uses the member tier loyalty multiplier on stamp awards (not only spend points).
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={programForm.wrap_stamps_at_card}
                        onChange={(e) => setProgramForm({ ...programForm, wrap_stamps_at_card: e.target.checked })}
                      />
                      <span>
                        <span className="font-medium">Wrap stamp card when full</span>
                        <span className="block text-xs text-muted-foreground">
                          After a full card, balance rolls to stamps % slots (new card cycle).
                        </span>
                      </span>
                    </label>
                  </div>

                  <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save program settings'}</Button>
                </form>
              </CardContent>
            </Card>
            <ReferralSettingsCard canEdit={canEditReferrals} />
          </TabsContent>
        ) : null}

        <TabsContent value="tiers" className="mt-6 flex flex-col gap-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-foreground">Customer loyalty tiers</h2>
              <p className="text-sm text-muted-foreground">
                Customer tiers based on accumulated total visits (Basic, Deluxe, Premium, Platinum) with discounts and POS multipliers.
              </p>
            </div>
            <Button type="button" className="min-h-11 shrink-0" onClick={() => setCreateOpen('tier')}>
              <Plus size={16} className="mr-1.5" aria-hidden />
              Add loyalty tier
            </Button>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {tiers.map((tier) => (
              <Card key={tier.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <CardTitle>{tier.name}</CardTitle>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-semibold text-primary">
                        {tier.max_visits != null && tier.max_visits !== ''
                          ? `${tier.min_visits}–${tier.max_visits} visits`
                          : `${tier.min_visits}+ visits`}
                      </Badge>
                      {tier.is_active ? <Badge>Active</Badge> : <Badge variant="secondary">Inactive</Badge>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="icon-sm" className="max-xl:size-11" onClick={() => setEditingTier({
                      ...tier,
                      min_visits: String(tier.min_visits ?? 0),
                      max_visits: tier.max_visits != null ? String(tier.max_visits) : '',
                      starting_price: String(Number(tier.starting_price_minor || 0) / 100),
                      discount_percent: String(tier.discount_percent ?? 0),
                      loyalty_multiplier: String(tier.loyalty_multiplier ?? 1),
                      benefits: (tier.benefits || []).join('\n'),
                      included_services: (tier.included_services || []).join('\n'),
                    })} aria-label={`Edit ${tier.name}`}>
                      <Pencil />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="text-2xl font-bold tracking-tight text-foreground">
                      {tier.max_visits != null && tier.max_visits !== ''
                        ? `${tier.min_visits}–${tier.max_visits} visits`
                        : `${tier.min_visits}+ visits`}
                    </p>
                    {Number(tier.starting_price_minor) > 0 ? (
                      <span className="text-xs text-muted-foreground">· Optional fee: {formatMoney(tier.starting_price_minor)}</span>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted-foreground">Loyalty multiplier ×{tier.loyalty_multiplier} · {tier.discount_percent}% off</p>
                  {(tier.benefits || []).length > 0 ? (
                    <ul className="list-disc pl-5 text-sm text-muted-foreground">
                      {tier.benefits.map((b) => <li key={b}>{b}</li>)}
                    </ul>
                  ) : null}
                  <p className="text-xs text-muted-foreground">Includes: {(tier.included_services || []).join(', ') || '—'}</p>
                  <Button variant="outline" size="sm" className="max-xl:min-h-11" onClick={() => toggleTierActive(tier)}>
                    {tier.is_active ? 'Deactivate' : 'Activate'}
                  </Button>
                </CardContent>
              </Card>
            ))}
            {!tiers.length && <p className="text-sm text-muted-foreground">No loyalty tiers yet — use Add loyalty tier to create your first tier.</p>}
          </div>
        </TabsContent>

        <TabsContent value="loyalty" className="mt-6 flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Stamp card</CardTitle>
              <CardDescription>
                {superAdmin
                  ? `Card capacity is ${settings.card_slots} slots — change it under Program.`
                  : `Card capacity: ${settings.card_slots} weighted stamps (Super Admin sets this under Program).`}
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle>Active thresholds</CardTitle>
              <Button type="button" className="min-h-11" onClick={() => setCreateOpen('milestone')}>
                <Plus size={16} className="mr-1.5" aria-hidden />
                Add stamp threshold
              </Button>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Stamps</TableHead>
                    <TableHead>Reward</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {milestones.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.threshold_points}</TableCell>
                      <TableCell>{row.reward_label}</TableCell>
                      <TableCell className="text-muted-foreground">{row.reward_description || '—'}</TableCell>
                      <TableCell>{row.is_active ? <Badge>Active</Badge> : <Badge variant="secondary">Off</Badge>}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" className="max-xl:min-h-11" onClick={() => setEditingMilestone({
                          ...row,
                          threshold_points: String(row.threshold_points),
                          sort_order: String(row.sort_order ?? 0),
                        })}>
                          <Pencil data-icon="inline-start" /> Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!milestones.length && (
                    <TableRow><TableCell colSpan={5} className="text-muted-foreground">No milestones — add thresholds like “10 points = free wash”.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="scoring" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Service loyalty scores</CardTitle>
              <CardDescription>
                {superAdmin
                  ? 'Stamp score is the loyalty card. Visit points are the customer balance: carwash 1, express 2, tint and other detailing 3, ceramic 5, PPF 10. Change any row.'
                  : 'Only the Owner can edit scores. You can review current weights below.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Service</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Loyalty score</TableHead>
                    <TableHead>Visit points</TableHead>
                    {superAdmin ? <TableHead className="text-right">Save</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {services.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell className="capitalize text-muted-foreground">{row.pay_category || 'general'}</TableCell>
                      <TableCell>{formatSizePriceRange(row, formatMoney)}</TableCell>
                      <TableCell>
                        <Input
                          aria-label={`Loyalty score for ${row.name}`}
                          type="number"
                          min="0"
                          max="100"
                          className="w-24"
                          disabled={!superAdmin}
                          readOnly={!superAdmin}
                          value={weightDrafts[row.id] ?? '1'}
                          onChange={(e) => setWeightDrafts((d) => ({ ...d, [row.id]: e.target.value }))}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min="0"
                          max="1000"
                          className="w-24"
                          aria-label={`Visit points for ${row.name}`}
                          disabled={!superAdmin}
                          readOnly={!superAdmin}
                          value={pointsDrafts[row.id] ?? '0'}
                          onChange={(e) => setPointsDrafts((d) => ({ ...d, [row.id]: e.target.value }))}
                        />
                      </TableCell>
                      {superAdmin ? (
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => saveServiceWeight(row.id)}>Save</Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                  {!services.length && (
                    <TableRow>
                      <TableCell colSpan={superAdmin ? 6 : 5} className="text-muted-foreground">
                        No active services — add services first.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assign" className="mt-6 flex flex-col gap-6">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1.5">
                <CardTitle>Active memberships</CardTitle>
                <CardDescription>
                  Revoke to stop multipliers immediately on the next sale
                  {settings.memberships_enabled === false ? ' (memberships are currently disabled in Program).' : '.'}
                </CardDescription>
              </div>
              <Button type="button" className="min-h-11" onClick={() => setCreateOpen('assign')}>
                <Plus size={16} className="mr-1.5" aria-hidden />
                Assign membership
              </Button>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Tier</TableHead>
                    <TableHead>Starts</TableHead>
                    <TableHead>Ends</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeMemberships.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        {row.customers?.full_name || row.customers?.email || row.customers?.phone || row.customer_id}
                      </TableCell>
                      <TableCell>{row.membership_tiers?.name || '—'}</TableCell>
                      <TableCell>{row.starts_at || '—'}</TableCell>
                      <TableCell>{row.ends_at || 'Open'}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="max-xl:min-h-11"
                          disabled={saving}
                          onClick={() => setRevokeTarget(row)}
                        >
                          Revoke
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!activeMemberships.length && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-muted-foreground">No active memberships.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={createOpen === 'tier'} onOpenChange={(open) => !open && setCreateOpen('')}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add loyalty tier</DialogTitle>
            <DialogDescription>Customer loyalty tiers based on accumulated total visits with discounts and points multipliers.</DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreateTier} className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="tier-name">Name</Label>
              <Input id="tier-name" required className="min-h-11" placeholder="e.g. Hakum Basic Member" value={tierForm.name} onChange={(e) => setTierForm({ ...tierForm, name: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="tier-min-visits">Min visits</Label>
              <Input id="tier-min-visits" required type="number" min="0" step="1" className="min-h-11" placeholder="1" value={tierForm.min_visits} onChange={(e) => setTierForm({ ...tierForm, min_visits: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="tier-max-visits">Max visits (leave blank for unlimited)</Label>
              <Input id="tier-max-visits" type="number" min="0" step="1" className="min-h-11" placeholder="e.g. 29" value={tierForm.max_visits} onChange={(e) => setTierForm({ ...tierForm, max_visits: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="tier-discount">Discount %</Label>
              <Input id="tier-discount" type="number" min="0" max="100" step="0.1" className="min-h-11" value={tierForm.discount_percent} onChange={(e) => setTierForm({ ...tierForm, discount_percent: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="tier-mult">Loyalty multiplier</Label>
              <Input id="tier-mult" type="number" min="0" max="10" step="0.1" className="min-h-11" value={tierForm.loyalty_multiplier} onChange={(e) => setTierForm({ ...tierForm, loyalty_multiplier: e.target.value })} />
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="tier-price">Starting price (₱) (optional)</Label>
              <Input id="tier-price" type="number" min="0" step="0.01" className="min-h-11" value={tierForm.starting_price} onChange={(e) => setTierForm({ ...tierForm, starting_price: e.target.value })} placeholder="0" />
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="tier-benefits">Benefits (one per line)</Label>
              <Textarea id="tier-benefits" rows={3} value={tierForm.benefits} onChange={(e) => setTierForm({ ...tierForm, benefits: e.target.value })} placeholder={'Priority booking\nMember-only promos'} />
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="tier-included">Included services (one per line)</Label>
              <Textarea id="tier-included" rows={2} value={tierForm.included_services} onChange={(e) => setTierForm({ ...tierForm, included_services: e.target.value })} placeholder="Premium Car Wash" />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateOpen('')}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={saving}>{saving ? 'Saving…' : 'Create tier'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen === 'milestone'} onOpenChange={(open) => !open && setCreateOpen('')}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add stamp threshold</DialogTitle>
            <DialogDescription>When a customer reaches this stamp total on their card, they unlock the reward. Spend points are separate — toggled under Program.</DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreateMilestone} className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2"><Label htmlFor="ms-threshold">Threshold stamps</Label><Input id="ms-threshold" required type="number" min="1" step="1" className="min-h-11" value={milestoneForm.threshold_points} onChange={(e) => setMilestoneForm({ ...milestoneForm, threshold_points: e.target.value })} placeholder="10" /></div>
            <div className="flex flex-col gap-2"><Label htmlFor="ms-sort">Sort order</Label><Input id="ms-sort" type="number" min="0" className="min-h-11" value={milestoneForm.sort_order} onChange={(e) => setMilestoneForm({ ...milestoneForm, sort_order: e.target.value })} /></div>
            <div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="ms-label">Reward label</Label><Input id="ms-label" required className="min-h-11" value={milestoneForm.reward_label} onChange={(e) => setMilestoneForm({ ...milestoneForm, reward_label: e.target.value })} placeholder="Free wash" /></div>
            <div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="ms-desc">Description</Label><Input id="ms-desc" className="min-h-11" value={milestoneForm.reward_description} onChange={(e) => setMilestoneForm({ ...milestoneForm, reward_description: e.target.value })} placeholder="Complimentary standard wash" /></div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateOpen('')}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={saving}>Add threshold</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen === 'assign'} onOpenChange={(open) => !open && setCreateOpen('')}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign premium membership</DialogTitle>
            <DialogDescription>Link a customer to a paid tier for POS loyalty multipliers.</DialogDescription>
          </DialogHeader>
          <form onSubmit={onAssignMembership} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="assign-cust-search">Find customer</Label>
              <Input
                id="assign-cust-search"
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer by name or phone…"
                className="min-h-10"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Customer ({filteredAssignCustomers.length})</Label>
              <Select value={assignForm.customer_id} onValueChange={(v) => setAssignForm({ ...assignForm, customer_id: v })}>
                <SelectTrigger aria-label="Customer" className="min-h-11 w-full"><SelectValue placeholder="Select customer" /></SelectTrigger>
                <SelectContent>
                  {filteredAssignCustomers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.full_name || c.phone || 'Customer'} · {c.loyalty_stamps ?? 0} stamps
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Tier</Label>
              <Select value={assignForm.tier_id} onValueChange={(v) => setAssignForm({ ...assignForm, tier_id: v })}>
                <SelectTrigger aria-label="Tier" className="min-h-11 w-full"><SelectValue placeholder="Select tier" /></SelectTrigger>
                <SelectContent>
                  {activeTiers.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="assign-starts">Starts</Label>
                <Input
                  id="assign-starts"
                  type="date"
                  className="min-h-10"
                  value={assignForm.starts_at}
                  onChange={(e) => setAssignForm({ ...assignForm, starts_at: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="assign-ends">Ends (optional)</Label>
                <Input
                  id="assign-ends"
                  type="date"
                  className="min-h-10"
                  value={assignForm.ends_at}
                  onChange={(e) => setAssignForm({ ...assignForm, ends_at: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateOpen('')}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={saving || !assignForm.customer_id || !assignForm.tier_id}>
                Assign membership
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingTier} onOpenChange={(open) => !open && setEditingTier(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Edit loyalty tier</DialogTitle></DialogHeader>
          {editingTier && (
            <form onSubmit={onSaveTier} className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label>Tier name</Label>
                <Input aria-label="Tier name" required value={editingTier.name} onChange={(e) => setEditingTier({ ...editingTier, name: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Min visits</Label>
                <Input aria-label="Min visits" required type="number" min="0" step="1" value={editingTier.min_visits} onChange={(e) => setEditingTier({ ...editingTier, min_visits: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Max visits (blank for unlimited)</Label>
                <Input aria-label="Max visits (blank for unlimited)" type="number" min="0" step="1" placeholder="Leave empty for 100+" value={editingTier.max_visits} onChange={(e) => setEditingTier({ ...editingTier, max_visits: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Discount %</Label>
                <Input aria-label="Discount %" type="number" min="0" max="100" step="0.1" value={editingTier.discount_percent} onChange={(e) => setEditingTier({ ...editingTier, discount_percent: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Loyalty multiplier</Label>
                <Input aria-label="Loyalty multiplier" type="number" min="0" max="10" step="0.1" value={editingTier.loyalty_multiplier} onChange={(e) => setEditingTier({ ...editingTier, loyalty_multiplier: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label>Starting price (₱) (optional)</Label>
                <Input aria-label="Starting price (₱) (optional)" type="number" min="0" step="0.01" value={editingTier.starting_price} onChange={(e) => setEditingTier({ ...editingTier, starting_price: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label>Benefits (one per line)</Label>
                <Textarea aria-label="Benefits (one per line)" rows={3} value={editingTier.benefits} onChange={(e) => setEditingTier({ ...editingTier, benefits: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label>Included services (one per line)</Label>
                <Textarea aria-label="Included services (one per line)" rows={2} value={editingTier.included_services} onChange={(e) => setEditingTier({ ...editingTier, included_services: e.target.value })} />
              </div>
              <label className="flex items-center gap-3 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  checked={!!editingTier.is_active}
                  onChange={(e) => setEditingTier({ ...editingTier, is_active: e.target.checked })}
                />
                Active
              </label>
              <DialogFooter className="sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setEditingTier(null)}>Cancel</Button>
                <Button type="submit" disabled={saving}>Save changes</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingMilestone} onOpenChange={(open) => !open && setEditingMilestone(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit milestone</DialogTitle></DialogHeader>
          {editingMilestone && (
            <form onSubmit={onSaveMilestone} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2"><Label>Threshold stamps</Label><Input aria-label="Threshold stamps" required type="number" min="1" value={editingMilestone.threshold_points} onChange={(e) => setEditingMilestone({ ...editingMilestone, threshold_points: e.target.value })} /></div>
              <div className="flex flex-col gap-2"><Label>Reward label</Label><Input aria-label="Reward label" required value={editingMilestone.reward_label} onChange={(e) => setEditingMilestone({ ...editingMilestone, reward_label: e.target.value })} /></div>
              <div className="flex flex-col gap-2"><Label>Description</Label><Input aria-label="Description" value={editingMilestone.reward_description || ''} onChange={(e) => setEditingMilestone({ ...editingMilestone, reward_description: e.target.value })} /></div>
              <div className="flex flex-col gap-2"><Label>Sort order</Label><Input aria-label="Sort order" type="number" min="0" value={editingMilestone.sort_order} onChange={(e) => setEditingMilestone({ ...editingMilestone, sort_order: e.target.value })} /></div>
              <label className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={!!editingMilestone.is_active}
                  onChange={(e) => setEditingMilestone({ ...editingMilestone, is_active: e.target.checked })}
                />
                Active
              </label>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingMilestone(null)}>Cancel</Button>
                <Button type="submit" disabled={saving}>Save changes</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null)
        }}
        title={`Revoke ${revokeTarget?.customers?.full_name || 'customer'} membership?`}
        description="Loyalty tier multipliers and member discounts will stop applying at POS immediately."
        confirmLabel="Revoke"
        destructive
        pending={saving}
        onConfirm={confirmRevokeMembership}
      />
    </>
  )

  if (embedded) return <div className="hakum-memberships flex flex-col gap-5">{inner}</div>

  return (
    <OpsPageShell
      className="hakum-memberships"
      eyebrow="Membership"
      title="Plans and loyalty"
      description="Super Admin controls the whole loyalty program — stamps, points, memberships, carwash-only earn, and per-service scores. POS honors these settings live."
    >
      {inner}
    </OpsPageShell>
  )
}
