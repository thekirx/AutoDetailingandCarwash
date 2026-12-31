import PointsShopPickup from '@/components/merch/PickupHandover'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Cake, CarFront, ClipboardList, Gift, History, Link2, Lock, MapPin, Minus, Pencil, Plus, Search, Settings2, ShoppingBag, ShoppingCart, Trash2, Undo2, Volume2, VolumeX, Wallet, X } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { canAccessPos, canChargePosSale, canDiscountPosSale, canModifyBookingServicePrice, canOverrideQueueStatus, canSeeAllBranches, canWriteFinance, canWritePosSettings, getBranchScopeList, isAdmin, isBranchAdmin, isInvestor } from '@/auth/permissions'
import { listBranches, getLoyaltyProgramSettings } from '@/lib/adminApi'
import { writeAudit } from '@/lib/audit'
import { createCoalescedReload } from '@/lib/coalesceReload'
import { getLocalCalendarDate } from '@/lib/localCalendarDate'
import {
  addLineToPosCart,
  applyAdHocDiscount,
  applyPosPromoVoucherToCart,
  applyReferralRewardToCart,
  assertBranchAdminCart,
  buildPosSalePayload,
  buildVisitHandoffCartLines,
  canChangePosCartLineQuantity,
  canRedeemLoyaltyAward,
  canRemovePosCartLine,
  cashTenderCoversTotal,
  clearPosDraft,
  clearPosPromoVoucherFromCart,
  detachHandoffFromCart,
  displayPosLineListMinor,
  isAllowedPosPaymentMethod,
  isValidPaymentRef,
  keepQueueHandoffWhenAdding,
  modifyServiceOptions,
  normalizePosLineItemType,
  openHandoffInCart,
  posCartBlocksCheckout,
  posChargeErrorMessage,
  priceCartForMembership,
  readPosDraft,
  referralRewardLineError,
  sanitizeBranchAdminCart,
  setPosCartLineQuantity,
  splitCashGcash,
  stepPosCartLineQuantity,
  summarizePosBreakdown,
  summarizePosCart,
  validatePosSaleCart,
  validateVisitHandoffIntegrity,
  writePosDraft,
  POS_MAX_LINE_QUANTITY,
  REFERRAL_DISCOUNT_REASON,
} from '@/lib/posSale'
import { PRICING_SIZES, resolveServicePriceMinor, formatSizePriceRange, availablePricingSizes, serviceHasSizePricing } from '@/lib/servicePricing'
import { productSizeRows } from '@/lib/productSizes'
import { filterPosBayCatalog, filterPosDetailingCatalog, serviceKindFromPayCategory } from '@/lib/serviceKinds'
import { supabase } from '@/lib/supabase'
import { filterBranchesForProfile, pickDefaultBranchSlug } from '@/queue/queueLogic'
import { adminOverrideTicketStatus, formatMoney, searchPosCustomer, updateTicketService } from '@/queue/queueApi'
import OpsPageShell from '@/components/ops/OpsPageShell'
import OpsTabList from '@/components/ops/OpsTabBar'
import ConfirmDialog from '@/components/ops/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { toast } from 'sonner'
import { PAYMENT_METHODS } from '@/lib/paymentMethods'
import { normalizePosSettings } from '@/lib/posSettings'
import { MERCH_FAMILIES, productIsPosSellable, productMatchesMerchFamily } from '@/lib/posSellables'
import { productShowsOnPos } from '@/lib/inventoryCatalog'
import { latestEarnedVisitReward, memberTier, nextVisitReward } from '@/lib/rewardsCatalog'
import { getAccessTokenFresh } from '@/lib/authToken'
import { announcePayment, announceTest, readAnnouncerOn, unlockAudio, useAnnouncerDevice, writeAnnouncerOn } from '@/lib/posAnnouncer'
import { BIRTHDAY_CODE_MISMATCH, BIRTHDAY_GIFT_LABEL, birthdayCodeShapeError, formatPerkDate, normalizeBirthdayCode } from '@/lib/birthdayPerk'
import { parsePesosToMinor } from '@/lib/shiftClose'
import { normalizeReferralSettings } from '@/lib/referral'
import {
  DEFAULT_COMPENSATION_RULES,
  normalizeCompensationSettings,
  detailingAmountMinor,
  buildCeramicCompensationExpenses,
  computeCeramicPay,
  effectiveCeramicToggles,
} from '@/lib/compensation'
import {
  POS_SETTINGS_TAB,
  combineBranchDayStats,
  formatQueueTicket,
  resolvePosShellTab,
  summarizePendingHandoffs,
  summarizeTodayPos,
} from '@/lib/posInsights'
import { canEditDailySheet } from '@/lib/dailySheet'
import PosSettingsPanel from '@/pages/pos/PosSettingsPanel'
import DailySheetPanel from '@/pages/pos/DailySheetPanel'
import PosCashAdvancePanel from '@/pages/pos/PosCashAdvancePanel'
import PosReadOnlyView from '@/pages/pos/PosReadOnlyView'
import PosSheetHistory from '@/pages/pos/PosSheetHistory'
// Loaded on demand: it carries the charts library (~109 KB), which the screens sharing this chunk never show (K08).
const PosTodayPanel = lazy(() => import('@/pages/pos/PosTodayPanel'))
import { PosGuideCard, PosOpenTickets, PosStatsBoard } from '@/pages/pos/PosPanels'
import PosTicketCustomer from '@/pages/pos/PosTicketCustomer'
import { useIdentityMatch } from '@/pages/pos/useIdentityMatch'
import { withBookingContacts } from '@/lib/bookingContacts'
import { customerFormError, customerFormValues, hasCustomerInput, ticketFormValues, ticketNeedsCustomer } from '@/lib/posTicketCustomer'
import { saveCustomerForSale } from '@/lib/posTicketCustomerApi'

/**
 * The order panel sits beside the catalogue from 1024px up. Below that the
 * cashier is on a phone, so it stays a sheet behind the Cart button.
 */
const POS_SPLIT_QUERY = '(min-width: 1024px)'

function uniquePendingHandoffs(rows) {
  const seen = new Set()
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const key = row?.booking_id ? `booking:${row.booking_id}` : row?.id ? `handoff:${row.id}` : null
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function usePosSplitView() {
  const [split, setSplit] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(POS_SPLIT_QUERY).matches
      : false,
  )
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mql = window.matchMedia(POS_SPLIT_QUERY)
    const onChange = (e) => setSplit(e.matches)
    setSplit(mql.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])
  return split
}

export default function PosPage() {
  const { profile } = useAuth()
  return isInvestor(profile) ? <PosReadOnlyView profile={profile} /> : <PosCounterPage />
}

function PosCounterPage() {
  const { profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const branchAdmin = isBranchAdmin(profile)
  const showSettingsTab = canWritePosSettings(profile)
  const canSheet = canEditDailySheet(profile)
  const shellTab = resolvePosShellTab(searchParams.get('tab'), { canSettings: showSettingsTab, canSheet })
  const scopeList = getBranchScopeList(profile)
  const canPickPosBranch = canSeeAllBranches(profile) || (Array.isArray(scopeList) && scopeList.length > 1)
  const branchLocked = !canPickPosBranch
  const assignedBranch = pickDefaultBranchSlug(profile, [])
  const canProvisionCustomer = isAdmin(profile)
  const canCharge = canChargePosSale(profile)
  const canDiscount = canDiscountPosSale(profile)
  const canModifyTicket = canModifyBookingServicePrice(profile)
  const canReturnToQueue = canOverrideQueueStatus(profile)

  const [services, setServices] = useState([])
  const [products, setProducts] = useState([])
  const [query, setQuery] = useState('')
  const [merchFamilyFilter, setMerchFamilyFilter] = useState('all')
  const [tab, setTab] = useState('bay')

  const [cart, setCart] = useState([])
  const [branch, setBranch] = useState(() => (canPickPosBranch ? 'all' : assignedBranch))
  const [branches, setBranches] = useState([])
  const [handoffVehicleSize, setHandoffVehicleSize] = useState('medium')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [splitOn, setSplitOn] = useState(false)
  const [splitCashText, setSplitCashText] = useState('')
  const [splitGcashText, setSplitGcashText] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [linkedCustomer, setLinkedCustomer] = useState(null)
  const [guestName, setGuestName] = useState('')
  const [guestFirstName, setGuestFirstName] = useState('')
  const [guestLastName, setGuestLastName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [customerSaving, setCustomerSaving] = useState(false)
  const [discountPercent, setDiscountPercent] = useState('')
  const [discountAmountPesos, setDiscountAmountPesos] = useState('')
  const [discountReason, setDiscountReason] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerHits, setCustomerHits] = useState([])
  const [searchingCustomer, setSearchingCustomer] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const posSplitView = usePosSplitView()
  const [cashTendered, setCashTendered] = useState('')
  const [paymentRef, setPaymentRef] = useState('')
  const [loyaltyStamps, setLoyaltyStamps] = useState(0)
  const [loyaltyPoints, setLoyaltyPoints] = useState(0)
  const [visitCount, setVisitCount] = useState(0)
  const [voucherCode, setVoucherCode] = useState('')
  const [voucherApplying, setVoucherApplying] = useState(false)
  const [appliedPosVoucher, setAppliedPosVoucher] = useState(null)
  const [loyaltyMilestones, setLoyaltyMilestones] = useState([])
  const [catalogReady, setCatalogReady] = useState(false)
  // State, not a ref: the save effect must wait until the restored draft has rendered.
  const [draftBranch, setDraftBranch] = useState('')
  const [saving, setSaving] = useState(false)
  const checkoutBusyRef = useRef(false)
  const [compToggles, setCompToggles] = useState({ freeShirt: false, cardPayment: false, crewAssisted: true, detailerAssigned: false })
  const [compRules, setCompRules] = useState(DEFAULT_COMPENSATION_RULES)
  const [paymentOptions, setPaymentOptions] = useState(() => PAYMENT_METHODS.map((m) => ({ ...m })))
  useEffect(() => {
    if (!paymentOptions.length) return
    if (!isAllowedPosPaymentMethod(paymentMethod, paymentOptions)) {
      setPaymentMethod(paymentOptions[0].value)
    }
  }, [paymentOptions, paymentMethod])
  const [todayStats, setTodayStats] = useState(null)
  const [handoffs, setHandoffs] = useState([])
  const [otherBranchPending, setOtherBranchPending] = useState([])
  const [activeHandoff, setActiveHandoff] = useState(null)
  const [handoffIntegrityError, setHandoffIntegrityError] = useState('')
  const [modifyHandoffOpen, setModifyHandoffOpen] = useState(false)
  const [modifyServiceId, setModifyServiceId] = useState('')
  const [visitServices, setVisitServices] = useState([])
  const [modifyLineId, setModifyLineId] = useState('')
  const [modifyPriceText, setModifyPriceText] = useState('')
  const [modifyingTicket, setModifyingTicket] = useState(false)
  const [returningToQueue, setReturningToQueue] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [pendingHandoff, setPendingHandoff] = useState(null)
  const [announcerOn, setAnnouncerOn] = useState(readAnnouncerOn)
  const announcerOnRef = useRef(announcerOn)
  announcerOnRef.current = announcerOn
  const seenHandoffsRef = useRef({ branch: null, ids: new Set() })
  useAnnouncerDevice(announcerOn)
  const [activeMembership, setActiveMembership] = useState(null)
  const [birthdayPerk, setBirthdayPerk] = useState(null)
  const [birthdayCode, setBirthdayCode] = useState('')
  const [referralRewards, setReferralRewards] = useState([])
  const [referralSettings, setReferralSettings] = useState(null)
  const [referralEligibleIds, setReferralEligibleIds] = useState(() => new Set())
  const [membershipsEnabled, setMembershipsEnabled] = useState(true)

  const membershipContext = useMemo(
    () => ({
      membershipsEnabled: membershipsEnabled && !!activeMembership,
      discountPercent: Number(activeMembership?.discount_percent) || 0,
      includedServices: activeMembership?.included_services || [],
    }),
    [activeMembership, membershipsEnabled],
  )

  const branchLabel = useMemo(
    () =>
      branch === 'all'
        ? canSeeAllBranches(profile)
          ? 'All branches'
          : 'All my branches'
        : branches.find((b) => b.slug === branch)?.name || branch || '—',
    [branches, branch, profile],
  )

  // Stock, daily sheet and reports need one branch: the ticket's, then the home branch, then the first allowed.
  const homeBranch = branches.some((b) => b.slug === assignedBranch) ? assignedBranch : branches[0]?.slug || ''
  const concreteBranch = branch === 'all' ? activeHandoff?.branch || homeBranch : branch
  // A sale without a ticket must name its branch, never default to one.
  const saleBranch = activeHandoff?.branch || (branch === 'all' ? '' : branch)
  const concreteBranchLabel = useMemo(
    () => branches.find((b) => b.slug === concreteBranch)?.name || concreteBranch || '—',
    [branches, concreteBranch],
  )

  const todaySummary = useMemo(() => summarizeTodayPos({ todayStats, handoffs }), [todayStats, handoffs])

  const pendingSummary = useMemo(() => summarizePendingHandoffs(handoffs), [handoffs])

  // Another counter (or a stale draft) may have settled the open ticket — never charge it twice.
  useEffect(() => {
    if (!catalogReady || saving || !activeHandoff) return
    if (handoffs.some((row) => row.id === activeHandoff.id)) return
    setActiveHandoff(null)
    setCart((current) => detachHandoffFromCart(current))
    toast.message(`${formatQueueTicket(activeHandoff.bookings)} is already settled — it was taken off the order.`)
  }, [catalogReady, saving, handoffs, activeHandoff])

  const load = useCallback(async () => {
    if (!branch) {
      setCatalogReady(true)
      return
    }
    setCatalogReady(false)
    const today = getLocalCalendarDate()
    const isAllBranches = branch === 'all'
    const scopedSlugs = Array.isArray(scopeList) && scopeList.length ? scopeList : null
    let handoffQuery = supabase
      .from('pos_handoffs')
      .select('id, booking_id, branch, status, amount_minor, created_at, bookings!inner(id, customer_id, customer_name, vehicle_plate, vehicle_make, vehicle_model, service_id, final_price_minor, price_minor, vehicle_type, status, queue_number, visit_group_id, promo_voucher_id, promo_discount_minor, services(id, name, slug, pay_category, price_minor, included_service_ids))')
      .eq('status', 'pending')
      .eq('bookings.status', 'for_payment')
      .order('created_at', { ascending: true })
    if (!isAllBranches) {
      handoffQuery = handoffQuery.eq('branch', branch)
    } else if (!canSeeAllBranches(profile) && scopedSlugs) {
      handoffQuery = handoffQuery.in('branch', scopedSlugs)
    }
    const statsQuery = isAllBranches
      ? supabase.from('daily_sales_summary').select('*').eq('sale_date', today)
      : supabase.from('daily_sales_summary').select('*').eq('sale_date', today).eq('branch', branch).maybeSingle()
    let otherHandoffsPromise = Promise.resolve({ data: [], error: null })
    if (!isAllBranches && canPickPosBranch) {
      let otherQ = supabase
        .from('pos_handoffs')
        .select('id, branch')
        .eq('status', 'pending')
        .neq('branch', branch)
      if (!canSeeAllBranches(profile) && scopedSlugs) {
        otherQ = otherQ.in('branch', scopedSlugs)
      }
      otherHandoffsPromise = otherQ
    }

    const [svc, prod, stats, handoffRes, otherHandoffRes, compRes, posSettingsRes] = await Promise.all([
      supabase
        .from('services')
        .select('id, name, slug, description, pay_category, price_minor, included_service_ids, service_size_prices(size_slug, price_minor)')
        .eq('is_active', true)
        .eq('is_archived', false),
      supabase
        .from('products')
        .select('id, name, price_minor, category, stock_qty, sku, tags, usage_kind, size_options, stock_category, show_in_pos')
        .eq('is_active', true)
        .eq('is_archived', false),
      statsQuery,
      handoffQuery,
      otherHandoffsPromise,
      supabase
        .from('compensation_settings')
        .select(
          'wash_pool_pct, ceramic_shirt_deduction_minor, ceramic_card_fee_pct, ceramic_crew_solo_pct, ceramic_crew_split_pct, ceramic_detailer_split_pct',
        )
        .eq('id', 1)
        .maybeSingle(),
      supabase.from('ops_pos_settings').select('payment_methods, expense_kinds').eq('id', 1).maybeSingle(),
    ])
    if (svc.error) toast.error(svc.error.message)
    if (prod.error) toast.error(prod.error.message)
    if (stats.error) toast.error(stats.error.message)
    if (handoffRes.error) toast.error(handoffRes.error.message)
    if (compRes.error) toast.error(compRes.error.message)
    else setCompRules(normalizeCompensationSettings(compRes.data))
    if (!posSettingsRes.error && posSettingsRes.data) {
      const normalized = normalizePosSettings(posSettingsRes.data)
      setPaymentOptions(normalized.payment_methods)
    }
    setServices(
      (svc.data || []).map((row) => ({
        ...row,
        included_service_ids: Array.isArray(row.included_service_ids) ? row.included_service_ids : [],
        size_prices: Object.fromEntries((row.service_size_prices || []).map((p) => [p.size_slug, p.price_minor])),
      })),
    )
    const productRows = (prod.data || []).filter((p) => productShowsOnPos(p) && (branchAdmin ? productIsPosSellable(p) : true))
    let stockMap = {}
    const effectiveStockBranch = concreteBranch
    if (effectiveStockBranch && productRows.length) {
      const { data: branchStock, error: stockErr } = await supabase
        .from('product_branch_stock')
        .select('product_id, qty')
        .eq('branch_slug', effectiveStockBranch)
      if (stockErr) toast.error(stockErr.message)
      else {
        for (const row of branchStock || []) stockMap[row.product_id] = Number(row.qty) || 0
      }
    }
    setProducts(
      productRows
        .filter((p) => stockMap[p.id] != null)
        .map((p) => ({
          ...p,
          branch_stock_qty: stockMap[p.id],
          stock_qty: stockMap[p.id],
        })),
    )
    if (Array.isArray(stats.data)) {
      setTodayStats(combineBranchDayStats(stats.data))
    } else {
      setTodayStats(stats.data)
    }
    // The database has a unique pending-handoff guard, but stale/legacy joined
    // rows can still repeat a booking. Show one checkout ticket per booking.
    const handoffRows = uniquePendingHandoffs(handoffRes.data)
    const contacts = await withBookingContacts(supabase, handoffRows.map((row) => row.bookings))
    if (contacts.error) toast.error(contacts.error.message || 'Unable to load customer contacts')
    const bookingById = new Map(contacts.rows.filter(Boolean).map((b) => [b.id, b]))
    setHandoffs(handoffRows.map((row) => ({ ...row, bookings: bookingById.get(row.bookings?.id) || row.bookings })))
    if (!otherHandoffRes?.error) {
      const countsByBranch = {}
      for (const row of otherHandoffRes?.data || []) {
        if (!row?.branch) continue
        countsByBranch[row.branch] = (countsByBranch[row.branch] || 0) + 1
      }
      setOtherBranchPending(
        Object.entries(countsByBranch).map(([slug, count]) => ({
          branch: slug,
          name: branches.find((b) => b.slug === slug)?.name || slug,
          count,
        })),
      )
    } else {
      setOtherBranchPending([])
    }
    if (!handoffRes.error) {
      const rows = handoffRes.data || []
      const seen = seenHandoffsRef.current
      // First load of a branch is the baseline — only tickets that show up afterwards are announced.
      const fresh = seen.branch === branch ? rows.filter((row) => !seen.ids.has(row.id)) : []
      seenHandoffsRef.current = { branch, ids: new Set(rows.map((row) => row.id)) }
      if (announcerOnRef.current) fresh.forEach(announcePayment)
    }

    setCatalogReady(true)
  }, [branch, branchAdmin, branches, canPickPosBranch, concreteBranch, profile, scopeList])

  useEffect(() => {
    listBranches()
      .then((rows) => {
        const scoped = filterBranchesForProfile(rows, profile)
        const options = canSeeAllBranches(profile) ? rows : scoped
        setBranches(options)
        setBranch((current) => {
          if (current === 'all' && canPickPosBranch) return 'all'
          if (current && options.some((b) => b.slug === current)) return current
          if (branchLocked && assignedBranch) return assignedBranch
          if (canPickPosBranch) return 'all'
          return assignedBranch || options[0]?.slug || ''
        })
      })
      .catch((err) => toast.error(err.message))
  }, [assignedBranch, branchLocked, canPickPosBranch, profile])

  useEffect(() => {
    if (!branchLocked) return
    if (assignedBranch && branch !== assignedBranch) setBranch(assignedBranch)
  }, [assignedBranch, branchLocked, branch])

  useEffect(() => {
    const draft = branch ? readPosDraft(branch) : null
    setDraftBranch(branch)
    setActiveHandoff(draft?.cart?.length ? draft.activeHandoff || null : null)
    if (draft?.cart?.length) {
      // Locked ticket lines without their ticket would post unlinked — drop them.
      let next = draft.activeHandoff ? draft.cart : detachHandoffFromCart(draft.cart)
      if (branchAdmin) next = sanitizeBranchAdminCart(next)
      setCart(next)
      setCustomerId(draft.customerId || '')
      setLinkedCustomer(draft.linkedCustomer || null)
      if (draft.paymentMethod && draft.paymentMethod !== 'split') setPaymentMethod(draft.paymentMethod)
      setSplitOn(Boolean(draft.splitOn))
      setSplitCashText(draft.splitCash || '')
      setSplitGcashText(draft.splitGcash || '')
      setCashTendered(draft.cashTendered || '')
      setPaymentRef(draft.paymentRef || '')
      if (branchAdmin) {
        setDiscountPercent('')
        setDiscountAmountPesos('')
        setDiscountReason('')
      } else {
        setDiscountPercent(draft.discountPercent || '')
        setDiscountAmountPesos(draft.discountAmountPesos || '')
        setDiscountReason(draft.discountReason || '')
      }
    } else {
      setCart([])
    }
  }, [branch, branchAdmin])

  useEffect(() => {
    if (!branch || draftBranch !== branch) return
    writePosDraft(branch, {
      cart,
      customerId,
      linkedCustomer,
      activeHandoff,
      paymentMethod,
      splitOn,
      splitCash: splitCashText,
      splitGcash: splitGcashText,
      cashTendered,
      paymentRef,
      discountPercent,
      discountAmountPesos,
      discountReason,
    })
  }, [
    branch,
    draftBranch,
    cart,
    customerId,
    linkedCustomer,
    activeHandoff,
    paymentMethod,
    splitOn,
    splitCashText,
    splitGcashText,
    cashTendered,
    paymentRef,
    discountPercent,
    discountAmountPesos,
    discountReason,
  ])

  const loadRef = useRef(load)
  loadRef.current = load
  const scheduleReload = useMemo(() => createCoalescedReload(() => loadRef.current(), 400), [])

  useEffect(() => {
    if (branch) load()
  }, [load, branch])

  // D-112: the channel lives as long as the branch does. It used to be rebuilt every time load changed (branch list
  // arriving, a car picked), which re-joined Realtime and loaded twice; the live updates call the latest load.
  useEffect(() => {
    if (!branch) return
    // D-111: only published tables (src/lib/realtimeTables.js); one unpublished table refuses the whole channel.
    // B-005 (28 Dec): sales is published, so today's sales list also hears a sale or a void live.
    const channel =
      branch === 'all'
        ? supabase
            .channel(`pos-${branch}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_handoffs' }, scheduleReload)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, scheduleReload)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, scheduleReload)
            .subscribe()
        : supabase
            .channel(`pos-${branch}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_handoffs', filter: `branch=eq.${branch}` }, scheduleReload)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `branch=eq.${branch}` }, scheduleReload)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'sales', filter: `branch=eq.${branch}` }, scheduleReload)
            .subscribe()
    return () => {
      scheduleReload.cancel()
      supabase.removeChannel(channel)
    }
  }, [branch, scheduleReload])

  const bayItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    const nameById = Object.fromEntries((services || []).map((s) => [s.id, s.name]))
    return filterPosBayCatalog(services)
      .map((s) => {
        const kind = serviceKindFromPayCategory(s.pay_category)
        const sized = serviceHasSizePricing(s)
        const includes = (s.included_service_ids || [])
          .map((id) => nameById[id])
          .filter(Boolean)
        const price_minor = resolveServicePriceMinor(s, 'medium')
        return {
          key: `service-${s.id}`,
          item_type: 'service',
          catalog_kind: kind === 'package' ? 'package' : 'service',
          id: s.id,
          slug: s.slug,
          name: s.name,
          pay_category: s.pay_category,
          price_minor,
          size_options: sized ? availablePricingSizes(s) : [],
          size_prices: s.size_prices || {},
          meta: [
            kind === 'package' ? 'Package' : 'Service',
            sized ? `from ${formatSizePriceRange(s, formatMoney)}` : null,
            includes.length ? `Includes ${includes.join(' · ')}` : s.description || null,
          ]
            .filter(Boolean)
            .join(' · '),
        }
      })
      .filter((item) => !q || item.name.toLowerCase().includes(q) || (item.meta || '').toLowerCase().includes(q))
  }, [services, query])

  const detailingItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return filterPosDetailingCatalog(services)
      .map((s) => {
        const sized = serviceHasSizePricing(s)
        const price_minor = resolveServicePriceMinor(s, 'medium')
        return {
          key: `service-${s.id}`,
          item_type: 'service',
          catalog_kind: 'detailing',
          id: s.id,
          slug: s.slug,
          name: s.name,
          pay_category: s.pay_category,
          price_minor,
          size_options: sized ? availablePricingSizes(s) : [],
          size_prices: s.size_prices || {},
          meta: [
            'Detailing',
            sized ? formatSizePriceRange(s, formatMoney) : null,
            s.description || null,
          ]
            .filter(Boolean)
            .join(' · '),
        }
      })
      .filter((item) => !q || item.name.toLowerCase().includes(q) || (item.meta || '').toLowerCase().includes(q))
  }, [services, query])

  const merchItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (products || [])
      .filter((p) => productMatchesMerchFamily(p, merchFamilyFilter))
      .map((p) => {
        const sizes = productSizeRows(p)
        return {
          key: `product-${p.id}`,
          item_type: 'product',
          id: p.id,
          name: p.name,
          price_minor: sizes.length ? Math.min(...sizes.map((s) => s.price_minor)) : p.price_minor,
          size_options: sizes.map((s) => ({ slug: s.label, label: s.label, short: s.label })),
          size_prices: Object.fromEntries(sizes.map((s) => [s.label, s.price_minor])),
          meta: `Stock ${p.branch_stock_qty != null ? p.branch_stock_qty : p.stock_qty}${p.sku ? ` · ${p.sku}` : ''}`,
        }
      })
      .filter((item) => !q || item.name.toLowerCase().includes(q) || (item.meta || '').toLowerCase().includes(q))
  }, [products, query, merchFamilyFilter])

  /**
   * One flat category rail replaces the bay/detailing/merch tabs plus the merch
   * family toolbar — services, detailing and each merch family are peers.
   */
  const catalogCategories = useMemo(() => {
    const merch = MERCH_FAMILIES.map((fam) => ({
      id: `merch:${fam.id}`,
      label: fam.label,
      tab: 'merch',
      family: fam.id,
      count: (products || []).filter((p) => productMatchesMerchFamily(p, fam.id)).length,
    }))
    if (branchAdmin) return [{ id: 'bay', label: 'Services & packages', tab: 'bay', family: 'all', count: bayItems.length }, ...merch]
    return [
      { id: 'bay', label: 'Services & packages', tab: 'bay', family: 'all', count: bayItems.length },
      { id: 'detailing', label: 'Detailing', tab: 'detailing', family: 'all', count: detailingItems.length },
      ...merch,
    ]
  }, [branchAdmin, products, bayItems.length, detailingItems.length])

  const activeCategoryId = tab === 'merch' ? `merch:${merchFamilyFilter}` : tab
  const activeCategoryLabel =
    catalogCategories.find((c) => c.id === activeCategoryId)?.label || ''

  function selectCatalogCategory(id) {
    const next = catalogCategories.find((c) => c.id === id)
    if (!next) return
    setTab(next.tab)
    setMerchFamilyFilter(next.family)
  }

  const catalogItems = tab === 'detailing' ? detailingItems : tab === 'merch' ? merchItems : bayItems

  // Size choice lives on the page so the tile can badge the chosen price.
  const [sizeByKey, setSizeByKey] = useState({})
  function pickItemSize(itemKey, slug) {
    setSizeByKey((current) => ({ ...current, [itemKey]: slug }))
  }

  // Running quantity per catalog item, so a tile shows what is already in the order.
  const cartQuantityByItemKey = useMemo(() => {
    const out = {}
    for (const line of cart) {
      const base = String(line.catalog_item_key || line.key || '')
      if (!base) continue
      out[base] = (out[base] || 0) + Number(line.quantity || 0)
    }
    return out
  }, [cart])

  const cartCount = cart.reduce((sum, line) => sum + Number(line.quantity || 0), 0)

  const cartTotal = cart.reduce((sum, line) => sum + line.quantity * line.unit_price_minor, 0)
  const cartSummary = useMemo(() => summarizePosCart(cart), [cart])
  const ticketBooking = activeHandoff?.bookings || null
  const cartBreakdown = useMemo(
    () => summarizePosBreakdown(cart, { booking: ticketBooking }),
    [cart, ticketBooking],
  )
  // Team Leads no longer take name/contact: Branch Admin records them here, once per ticket.
  const ticketNeedsContact = Boolean(activeHandoff && ticketNeedsCustomer(ticketBooking))
  const needsCustomerForm = ticketNeedsContact && canProvisionCustomer
  // A ticket's real customer comes from the booking — keep the sale on that customer and plate.
  const customerLockedToTicket = Boolean(activeHandoff && ticketBooking?.customer_id && !needsCustomerForm)
  const captureEnabled = canProvisionCustomer && (needsCustomerForm || (!activeHandoff && !linkedCustomer))
  const identity = useIdentityMatch({
    phone: guestPhone,
    email: guestEmail,
    enabled: captureEnabled,
    scope: activeHandoff?.id || 'walk-in',
    onFound: (customer) => {
      const v = customerFormValues(customer)
      // A record can hold a phone with no name at all. The lookup lands ~400ms after the
      // first keystroke, so an unconditional fill would wipe a name the cashier is still
      // typing and the sale would be recorded with a phone and no customer name.
      // Phone and email are the identity, so a blank from the match never overwrites.
      setGuestFirstName((current) => v.first || current)
      setGuestLastName((current) => v.last || current)
      setGuestName((current) => [v.first, v.last].filter(Boolean).join(' ') || current)
      setGuestPhone((current) => v.phone || current)
      setGuestEmail((current) => v.email || current)
    },
  })
  const captureError = captureEnabled
    ? customerFormError({ first: guestFirstName, phone: guestPhone, email: guestEmail, matched: identity.status === 'found' })
    : ''

  // Cash tendered → change due, and the quick-cash chips a cashier reaches for.
  const cashTenderedMinor = parsePesosToMinor(cashTendered)
  const changeMinor = (Number.isFinite(cashTenderedMinor) ? cashTenderedMinor : 0) - cartTotal
  const splitCashMinor = parsePesosToMinor(splitCashText)
  const splitGcashMinor = parsePesosToMinor(splitGcashText)
  const splitCheck = splitOn
    ? splitCashGcash({ totalMinor: cartTotal, cashMinor: splitCashMinor ?? 0, gcashMinor: splitGcashMinor ?? 0 })
    : null
  const tenderMethod = splitOn ? 'split' : paymentMethod
  const quickCashAmounts = useMemo(() => {
    if (cartTotal <= 0) return []
    const notes = [20000, 50000, 100000, 200000, 500000, 1000000]
    return [cartTotal, ...notes.filter((n) => n > cartTotal)].slice(0, 4)
  }, [cartTotal])

  const chargeBlocked = posCartBlocksCheckout(cart)
  useEffect(() => {
    if (!activeHandoff) {
      setHandoffIntegrityError('')
      return
    }
    const booking = activeHandoff.bookings || {}
    const handoffLines = cart.filter((line) => line.from_handoff)
    const integrity = validateVisitHandoffIntegrity({
      hasVisitGroup: Boolean(booking.visit_group_id),
      lines: handoffLines,
      expectedTotalMinor: activeHandoff.amount_minor ?? booking.final_price_minor ?? booking.price_minor,
      hasPromoVoucher: Boolean(booking.promo_voucher_id),
    })
    setHandoffIntegrityError(integrity.ok ? '' : integrity.error)
  }, [activeHandoff, cart])
  const cashCovered = splitOn
    ? Boolean(splitCheck?.ok)
    : cashTenderCoversTotal(paymentMethod, cashTenderedMinor, cartTotal)
  const refReady = isValidPaymentRef(tenderMethod, paymentRef)
  const chargeDisabled =
    !canCharge || !cart.length || !saleBranch || saving || chargeBlocked || Boolean(handoffIntegrityError) || !cashCovered || !refReady
  const chargeHint = !cart.length
    ? 'Add an item to charge'
    : !saleBranch
      ? 'Choose a branch for this sale'
      : handoffIntegrityError
        ? handoffIntegrityError
        : chargeBlocked
          ? 'This queue ticket has no linked service'
          : !cashCovered
            ? (splitOn ? splitCheck?.error || 'Cash and GCash must add up to the ticket.' : 'Enter cash received that covers the total')
            : !refReady
              ? 'Enter the GCash / card reference'
              : ''
  const chargeLabel = saving
    ? 'Processing…'
    : handoffIntegrityError
      ? 'Fix ticket before charge'
      : chargeBlocked
        ? 'Ticket missing service'
        : cart.length
          ? `Charge ${formatMoney(cartTotal)}`
          : 'Charge'
  const loyaltyReady = canRedeemLoyaltyAward({
    customerId,
    stamps: loyaltyStamps,
    milestones: loyaltyMilestones,
    cart,
  })

  const ceramicPreview = useMemo(() => {
    const salesMinor = detailingAmountMinor(cart)
    if (!salesMinor) return null
    return computeCeramicPay({
      salesMinor,
      rules: compRules,
      toggles: effectiveCeramicToggles(compToggles, paymentMethod),
    })
  }, [cart, compRules, compToggles, paymentMethod])

  async function refreshMembershipForCustomer(cid) {
    if (!cid) {
      setActiveMembership(null)
      const ctx = { membershipsEnabled: false, discountPercent: 0, includedServices: [] }
      setCart((current) => priceCartForMembership(current, ctx))
      return
    }
    try {
      const [settings, memRes, visitsRes, tiersRes] = await Promise.all([
        getLoyaltyProgramSettings(),
        supabase
          .from('customer_memberships')
          .select(
            'id, ends_at, membership_tiers(name, discount_percent, loyalty_multiplier, included_services, is_active)',
          )
          .eq('customer_id', cid)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('customer_id', cid).eq('status', 'completed'),
        supabase.from('membership_tiers').select('name, min_visits, max_visits, discount_percent, loyalty_multiplier, included_services, is_active').eq('is_active', true).order('min_visits'),
      ])
      const enabled = settings?.memberships_enabled !== false
      setMembershipsEnabled(enabled)
      const tier = memRes.data?.membership_tiers
      const today = getLocalCalendarDate()
      const expired = memRes.data?.ends_at && memRes.data.ends_at < today
      let membership = null
      if (enabled && tier && tier.is_active !== false && !expired && !memRes.error) {
        membership = {
          name: tier.name,
          discount_percent: tier.discount_percent,
          loyalty_multiplier: tier.loyalty_multiplier,
          included_services: tier.included_services || [],
        }
      } else if (enabled) {
        const count = visitsRes.error ? 0 : Number(visitsRes.count) || 0
        const resolved = memberTier(count, tiersRes.data || null)
        if (resolved) {
          membership = {
            name: resolved.name,
            discount_percent: resolved.discount_percent,
            loyalty_multiplier: resolved.loyalty_multiplier,
            included_services: resolved.included_services || [],
          }
        }
      }
      setActiveMembership(membership)
      const ctx = {
        membershipsEnabled: enabled && !!membership,
        discountPercent: Number(membership?.discount_percent) || 0,
        includedServices: membership?.included_services || [],
      }
      setCart((current) => priceCartForMembership(current, ctx))
    } catch (err) {
      toast.warning(err.message || 'Could not load membership')
      setActiveMembership(null)
    }
  }

  async function refreshLoyaltyReady(customerIdValue) {
    if (!customerIdValue) {
      setLoyaltyStamps(0)
      setLoyaltyPoints(0)
      setVisitCount(0)
      setLoyaltyMilestones([])
      return
    }
    const [cust, miles, visits] = await Promise.all([
      supabase.from('customers').select('loyalty_stamps, loyalty_points').eq('id', customerIdValue).maybeSingle(),
      supabase.from('loyalty_milestones').select('threshold_points, is_active, reward_label'),
      supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('customer_id', customerIdValue).eq('status', 'completed'),
    ])
    setLoyaltyStamps(Number(cust.data?.loyalty_stamps) || 0)
    setLoyaltyPoints(Number(cust.data?.loyalty_points) || 0)
    setVisitCount(visits.error ? 0 : Number(visits.count) || 0)
    setLoyaltyMilestones(miles.data || [])
  }

  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('referral_program_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('services').select('id').eq('referral_eligible', true),
    ]).then(([cfg, ids]) => {
      if (!live) return
      setReferralSettings(cfg.error || !cfg.data ? null : normalizeReferralSettings(cfg.data))
      setReferralEligibleIds(new Set(ids.error ? [] : (ids.data || []).map((row) => row.id)))
    })
    return () => {
      live = false
    }
  }, [])

  function applyReferralReward(lineKey) {
    const result = applyReferralRewardToCart(cart, lineKey, {
      reward: referralRewards[0],
      settings: referralSettings,
      eligibleServiceIds: referralEligibleIds,
    })
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setCart(result.cart)
    toast.success(`${formatMoney(result.offMinor)} refer-a-friend reward applied`)
  }

  function removeReferralReward() {
    setCart((current) => priceCartForMembership(current, membershipContext))
  }

  async function refreshReferralRewards(customerIdValue) {
    if (!customerIdValue) {
      setReferralRewards([])
      return
    }
    const { data, error } = await supabase
      .from('customer_referral_rewards')
      .select('id, role, expires_at')
      .eq('customer_id', customerIdValue)
      .eq('status', 'available')
      .gt('expires_at', new Date().toISOString())
      .order('expires_at', { ascending: true })
    setReferralRewards(error ? [] : data || [])
  }

  async function refreshBirthdayPerk(customerIdValue) {
    refreshReferralRewards(customerIdValue)
    if (!customerIdValue) {
      setBirthdayPerk(null)
      setBirthdayCode('')
      return
    }
    const { data } = await supabase
      .from('customer_birthday_perks')
      .select('id, perk_year, status, expires_at')
      .eq('customer_id', customerIdValue)
      .eq('status', 'available')
      .gt('expires_at', new Date().toISOString())
      .order('perk_year', { ascending: false })
      .limit(1)
      .maybeSingle()
    setBirthdayPerk(data || null)
  }

  function clearCustomerLink() {
    setCustomerId('')
    setLinkedCustomer(null)
    setCustomerHits([])
    setCustomerSearch('')
    setActiveMembership(null)
    setBirthdayPerk(null)
    setBirthdayCode('')
    setReferralRewards([])
    setLoyaltyStamps(0)
    setLoyaltyPoints(0)
    setVisitCount(0)
    setLoyaltyMilestones([])
    setCart((current) =>
      priceCartForMembership(current, {
        membershipsEnabled: false,
        discountPercent: 0,
        includedServices: [],
      }),
    )
  }

  function resetCheckoutExtras() {
    clearCustomerLink()
    setGuestName('')
    setGuestFirstName('')
    setGuestLastName('')
    setGuestEmail('')
    setGuestPhone('')
    setDiscountPercent('')
    setDiscountAmountPesos('')
    setDiscountReason('')
    setPaymentMethod('cash')
    setSplitOn(false)
    setSplitCashText('')
    setSplitGcashText('')
    setCashTendered('')
    setVoucherCode('')
    setAppliedPosVoucher(null)
  }

  async function tryApplyBookingPromoVoucher(bookingIds, code) {
    let lastError = 'Voucher was not accepted'
    for (const candidateId of bookingIds) {
      const { data: applied, error: voucherErr } = await supabase.rpc('apply_booking_promo_voucher', {
        p_booking_id: candidateId,
        p_code: code,
      })
      if (!voucherErr && applied?.ok !== false) {
        return { ok: true, applied, bookingId: candidateId }
      }
      lastError = voucherErr?.message || applied?.error || lastError
      if (!/only\.|already has a voucher/i.test(lastError)) break
    }
    return { ok: false, error: lastError }
  }

  async function applyHandoffVoucher(code, currentCart, currentHandoff, silentSuccess) {
    const candidateIds = [
      ...new Set([
        currentHandoff.booking_id,
        ...(currentCart || []).filter((l) => l.from_handoff && l.booking_id).map((l) => l.booking_id),
      ].filter(Boolean)),
    ]
    const attempt = await tryApplyBookingPromoVoucher(candidateIds, code)
    if (!attempt.ok) {
      toast.error(attempt.error)
      return { ok: false, cart: currentCart, handoff: currentHandoff }
    }
    const { applied, bookingId: matchedBookingId } = attempt
    const next = Math.max(0, Math.floor(Number(applied?.final_price_minor) || 0))
    const promoAppliedMinor = Math.max(0, Math.floor(Number(applied?.discount_minor) || 0))
    let matchedOneLine = false
    const nextCart = (currentCart || []).map((line) => {
      if (!line.from_handoff) return line
      const isTargetLine = line.booking_id ? line.booking_id === matchedBookingId : !matchedOneLine
      if (!isTargetLine) return line
      matchedOneLine = true
      return {
        ...line,
        unit_price_minor: next,
        list_price_minor: next,
        price_minor: next,
        promo_voucher_id: applied?.voucher_id || true,
        promo_voucher_code: applied?.code || code,
        promo_discount_minor: promoAppliedMinor,
      }
    })
    const ticketTotal = nextCart
      .filter((line) => line.from_handoff)
      .reduce((sum, line) => sum + line.unit_price_minor * Math.max(1, Number(line.quantity) || 1), 0)
    const nextHandoff = {
      ...currentHandoff,
      amount_minor: ticketTotal,
      bookings: {
        ...(currentHandoff.bookings || {}),
        ...(matchedBookingId === currentHandoff.booking_id
          ? {
              final_price_minor: next,
              promo_voucher_id: applied?.voucher_id || true,
              promo_discount_minor: promoAppliedMinor,
            }
          : {}),
      },
    }
    setCart(nextCart)
    setVoucherCode('')
    setActiveHandoff(nextHandoff)
    setAppliedPosVoucher({
      code: applied?.code || code,
      title: applied?.title || '',
      discount_minor: promoAppliedMinor,
      voucher_id: applied?.voucher_id || null,
      mode: 'handoff',
    })
    if (!silentSuccess) toast.success(`Voucher ${applied?.code || code} applied (−${formatMoney(promoAppliedMinor)}).`)
    return { ok: true, cart: nextCart, handoff: nextHandoff, finalMinor: next, discountMinor: promoAppliedMinor }
  }

  async function applyWalkInVoucher(code, currentCart, currentHandoff, silentSuccess) {
    const eligibleLines = (currentCart || []).filter(
      (line) =>
        !line.from_handoff &&
        normalizePosLineItemType(line.item_type) === 'service' &&
        !line.is_loyalty_award &&
        !line.is_birthday_award &&
        !line.is_membership_included &&
        line.id,
    )
    if (!eligibleLines.length) {
      toast.error('Add an eligible service before applying a voucher code.')
      return { ok: false, cart: currentCart, handoff: currentHandoff }
    }
    const serviceIds = [...new Set(eligibleLines.map((l) => l.id))]
    const serviceSubtotalMinor = eligibleLines.reduce(
      (sum, l) =>
        sum +
        Math.max(0, Math.floor(Number(l.pre_promo_unit_price_minor ?? l.unit_price_minor) || 0)) *
          Math.max(1, Number(l.quantity) || 1),
      0,
    )
    const { data: preview, error: previewErr } = await supabase.rpc('preview_pos_promo_voucher', {
      p_code: code,
      p_service_ids: serviceIds,
      p_subtotal_minor: serviceSubtotalMinor,
      p_customer_id: customerId || null,
    })
    if (previewErr || preview?.ok === false) {
      toast.error(previewErr?.message || preview?.error || 'Voucher was not accepted')
      return { ok: false, cart: currentCart, handoff: currentHandoff }
    }
    const res = applyPosPromoVoucherToCart(currentCart, preview)
    if (!res.ok) {
      toast.error(res.error || 'Voucher could not be applied to this order.')
      return { ok: false, cart: currentCart, handoff: currentHandoff }
    }
    setCart(res.cart)
    setVoucherCode('')
    setAppliedPosVoucher({
      code: preview.code || code,
      title: preview.title || '',
      discount_minor: res.appliedMinor,
      voucher_id: preview.voucher_id || null,
      mode: 'walkin',
    })
    if (!silentSuccess) toast.success(`Voucher ${preview.code || code} applied (−${formatMoney(res.appliedMinor)}).`)
    return { ok: true, cart: res.cart, handoff: currentHandoff, discountMinor: res.appliedMinor }
  }

  async function applyPosVoucher(rawCode, { currentCart = cart, currentHandoff = activeHandoff, silentSuccess = false } = {}) {
    const code = String(rawCode ?? voucherCode ?? '').trim().toUpperCase()
    if (!code) {
      toast.error('Enter a voucher code first.')
      return { ok: false, cart: currentCart, handoff: currentHandoff }
    }
    setVoucherApplying(true)
    try {
      return currentHandoff?.booking_id
        ? await applyHandoffVoucher(code, currentCart, currentHandoff, silentSuccess)
        : await applyWalkInVoucher(code, currentCart, currentHandoff, silentSuccess)
    } finally {
      setVoucherApplying(false)
    }
  }

  function removeWalkInVoucher() {
    setCart((current) => clearPosPromoVoucherFromCart(current))
    setAppliedPosVoucher(null)
    toast.message('Voucher removed from order')
  }

  function applyCartDiscount() {
    if (!canDiscount) return
    const amountMinor = discountAmountPesos.trim()
      ? Math.round(Number(discountAmountPesos) * 100)
      : 0
    const result = applyAdHocDiscount(cart, {
      percent: Number(discountPercent) || 0,
      amountMinor,
      reason: discountReason,
    })
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setCart(result.cart)
    if (appliedPosVoucher?.mode === 'walkin') setAppliedPosVoucher(null)
    writeAudit({
      action: 'pos.discount',
      entityType: 'pos_cart',
      summary: `Ad-hoc discount: ${result.audit.reason}`,
      meta: result.audit,
    })
    toast.success('Discount applied')
  }

  function addToCart(item, { loyaltyAward = false, birthdayAward = false } = {}) {
    if (
      branchAdmin &&
      normalizePosLineItemType(item?.item_type) === 'service' &&
      !activeHandoff
    ) {
      toast.error('Open a car waiting to pay before adding services or packages.')
      return
    }
    if (branchAdmin) {
      const product = (products || []).find((p) => p.id === item?.id)
      if (
        normalizePosLineItemType(item?.item_type) === 'product' && (!product || !productShowsOnPos(product))
      ) {
        toast.error('This item is not available for POS sales.')
        return
      }
    }
    if (loyaltyAward && !canRedeemLoyaltyAward({
      customerId,
      stamps: loyaltyStamps,
      milestones: loyaltyMilestones,
      cart,
    })) {
      toast.error('Link a customer with a redeemable loyalty reward first.')
      return
    }
    if (birthdayAward && !birthdayPerk) {
      toast.error('No birthday perk available for this customer.')
      return
    }
    if (birthdayAward) {
      const shape = birthdayCodeShapeError(birthdayCode)
      if (shape) {
        toast.error(shape)
        return
      }
    }
    if (activeHandoff && !keepQueueHandoffWhenAdding(item)) {
      toast.message(`${formatQueueTicket(ticketBooking)} set aside — this is now a walk-in order.`)
      detachHandoff()
    }
    const listPrice = item.price_minor
    const free = loyaltyAward || birthdayAward
    const priced = priceCartForMembership(
      [
        {
          ...item,
          key: birthdayAward ? `${item.key}-birthday` : loyaltyAward ? `${item.key}-loyalty` : item.key,
          // Base catalog key (before size / award suffixes) so the tile can badge its running count.
          catalog_item_key: item.catalog_item_key || item.key,
          quantity: 1,
          list_price_minor: listPrice,
          unit_price_minor: listPrice,
          price_minor: listPrice,
          is_loyalty_award: free,
          is_birthday_award: birthdayAward,
          name: birthdayAward ? `${item.name} (birthday)` : loyaltyAward ? `${item.name} (loyalty award)` : item.name,
          from_handoff: false,
        },
      ],
      membershipContext,
    )[0]
    setCart((current) => {
      const added = addLineToPosCart(current, priced)
      if (!added.ok) {
        toast.info(added.error)
        return current
      }
      return added.cart
    })
  }

  /** Take the ticket off the order; merch rung up so far stays as a walk-in sale. */
  function detachHandoff() {
    setActiveHandoff(null)
    setAppliedPosVoucher(null)
    setHandoffIntegrityError('')
    setCart((current) => detachHandoffFromCart(current))
    clearCustomerLink()
    setGuestName('')
    setGuestFirstName('')
    setGuestLastName('')
    setGuestPhone('')
    setGuestEmail('')
  }

  function setGuestField(key, value) {
    if (key === 'first') {
      setGuestFirstName(value)
      setGuestName([value, guestLastName].filter(Boolean).join(' '))
    } else if (key === 'last') {
      setGuestLastName(value)
      setGuestName([guestFirstName, value].filter(Boolean).join(' '))
    } else if (key === 'phone') {
      setGuestPhone(value)
    } else if (key === 'email') {
      setGuestEmail(value)
    }
  }

  /**
   * Create-or-link the customer from the capture form and (for a queue ticket) move the ticket
   * onto them. Resolves { ok, customerId }; a blank form is a guest sale and is fine.
   */
  async function commitCustomer() {
    const values = { first: guestFirstName.trim(), last: guestLastName.trim(), phone: guestPhone.trim(), email: guestEmail.trim() }
    // A name alone is a guest sale (it goes in the sale note); an account needs a phone or email.
    if (!captureEnabled || !hasCustomerInput(values) || (!values.phone && !values.email)) return { ok: true, customerId }
    if (identity.status === 'checking') {
      toast.message('Still checking for an existing account — try again in a moment.')
      return { ok: false }
    }
    if (identity.status === 'conflict') {
      toast.error(identity.message)
      return { ok: false }
    }
    const problem = customerFormError({ ...values, matched: identity.status === 'found' })
    if (problem) {
      toast.error(`${problem} Or clear the customer fields to sell as a guest.`)
      return { ok: false }
    }
    setCustomerSaving(true)
    try {
      const saved = await saveCustomerForSale({ bookingId: activeHandoff?.booking_id || null, form: values })
      const id = saved.customer_id
      setCustomerId(id)
      setLinkedCustomer({
        id,
        full_name: saved.full_name,
        phone: saved.phone || values.phone,
        plate: ticketBooking?.vehicle_plate || '',
        source: activeHandoff ? 'handoff' : 'account',
      })
      if (activeHandoff) {
        setActiveHandoff((current) =>
          current
            ? {
                ...current,
                bookings: {
                  ...current.bookings,
                  customer_id: id,
                  customer_name: saved.full_name,
                  customer_phone: saved.phone || values.phone,
                  customer_email: saved.email || values.email || null,
                },
              }
            : current,
        )
      }
      refreshMembershipForCustomer(id)
      refreshBirthdayPerk(id)
      refreshLoyaltyReady(id)
      toast.success(saved.created ? `Account created · ${saved.full_name}` : `Linked · ${saved.full_name}`)
      return { ok: true, customerId: id }
    } catch (err) {
      toast.error(err.message || 'Could not save the customer.')
      return { ok: false }
    } finally {
      setCustomerSaving(false)
    }
  }

  /** Clear the walk-in lines; a queue handoff keeps its locked line. */
  function performClearCart() {
    setCart((current) => {
      const kept = current.filter((line) => !canRemovePosCartLine(line))
      return kept
    })
    setDiscountPercent('')
    setDiscountAmountPesos('')
    setDiscountReason('')
    setCashTendered('')
    setVoucherCode('')
    setSplitCashText('')
    setSplitGcashText('')
    setClearConfirmOpen(false)
  }

  function clearCart() {
    if (!cart.length) return
    setClearConfirmOpen(true)
  }

  function toggleAnnouncer() {
    const next = !announcerOn
    writeAnnouncerOn(next)
    setAnnouncerOn(next)
    if (next) {
      unlockAudio()
      announceTest()
      toast.success('Voice on for this device — cars ready for payment will be announced.')
    } else {
      toast.message('Voice off for this device.')
    }
  }

  async function notifyPosStaff(payload) {
    try {
      const token = await getAccessTokenFresh()
      if (!token) return
      await fetch('/api/notify-pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      })
    } catch {
      /* ponytail: durable POS write already succeeded */
    }
  }

  async function loadHandoff(row) {
    const booking = row.bookings || {}
    // One customer at a time: add-ons rung up for the open ticket must not slide onto another car.
    const carriedAddOns = cart.filter((line) => !line.from_handoff).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0)
    if (activeHandoff && activeHandoff.id !== row.id && carriedAddOns > 0) {
      setPendingHandoff(row)
      return
    }
    applyHandoffRow(row, booking)
  }

  async function applyHandoffRow(row, booking = row.bookings || {}) {
    const serviceId = booking.service_id
    const svc = serviceId ? services.find((s) => s.id === serviceId) : null
    if (booking.vehicle_type) setHandoffVehicleSize(booking.vehicle_type)
    const amount =
      row.amount_minor ??
      booking.final_price_minor ??
      resolveServicePriceMinor(svc, booking.vehicle_type || handoffVehicleSize) ??
      0
    setActiveHandoff(row)
    if (!branchLocked && branch !== 'all') setBranch(row.branch || branch)
    const cid = booking.customer_id || ''
    const needsContact = ticketNeedsCustomer(booking)
    setCustomerId(cid)
    setLinkedCustomer(
      cid && !needsContact
        ? {
            id: cid,
            full_name: booking.customer_name || 'Queue customer',
            phone: booking.customer_phone || '',
            plate: booking.vehicle_plate || '',
            source: 'handoff',
          }
        : null,
    )
    // Capture form starts from whatever the ticket already holds (usually nothing).
    const prefill = needsContact ? ticketFormValues(booking) : { first: '', last: '', phone: '', email: '' }
    setGuestFirstName(prefill.first)
    setGuestLastName(prefill.last)
    setGuestName([prefill.first, prefill.last].filter(Boolean).join(' '))
    setGuestPhone(prefill.phone)
    setGuestEmail(prefill.email)
    setCustomerSearch('')
    setCustomerHits([])
    setTab('bay')
    let siblings = []
    let siblingsError = null
    if (booking.visit_group_id) {
      const { data, error } = await supabase
        .from('bookings')
        .select('id, service_id, final_price_minor, price_minor, vehicle_plate, customer_id, customer_name, vehicle_type, status, promo_voucher_id, promo_discount_minor, services(id, name, slug, pay_category, price_minor, included_service_ids)')
        .eq('visit_group_id', booking.visit_group_id)
        .not('is_archived', 'is', true)
      siblingsError = error || null
      siblings = (data || []).filter((r) => !['completed', 'cancelled'].includes(String(r.status || '')))
    }
    setModifyHandoffOpen(false)
    setVisitServices(siblings)
    setModifyLineId(booking.id || row.booking_id)
    setModifyServiceId(booking.service_id || '')
    // Modify edits one service, so start from its own price, not the visit total.
    setModifyPriceText(((booking.final_price_minor ?? booking.price_minor ?? amount) / 100).toFixed(2))
    const lines = siblingsError
      ? []
      : buildVisitHandoffCartLines({
          handoff: { ...row, amount_minor: amount },
          siblings,
          services,
        })
    const integrity = validateVisitHandoffIntegrity({
      hasVisitGroup: Boolean(booking.visit_group_id),
      siblingsError,
      lines,
      expectedTotalMinor: amount,
      hasPromoVoucher: Boolean(booking.promo_voucher_id),
    })
    setHandoffIntegrityError(integrity.ok ? '' : integrity.error)
    if (!integrity.ok) {
      toast.error(integrity.error)
    }
    setCart((current) => openHandoffInCart(current, lines))
    if (lines.some((line) => line.missing_service)) {
      toast.message('Queue ticket has no linked service — checkout will record the amount without loyalty stamps.')
    }
    setCartOpen(true)
    if (cid && !needsContact) {
      refreshMembershipForCustomer(cid)
      refreshBirthdayPerk(cid)
      refreshLoyaltyReady(cid)
    } else {
      setActiveMembership(null)
      setBirthdayPerk(null)
      setBirthdayCode('')
      setReferralRewards([])
      setLoyaltyStamps(0)
      setLoyaltyPoints(0)
      setVisitCount(0)
      setLoyaltyMilestones([])
    }
  }

  async function runCustomerSearch() {
    const q = customerSearch.trim()
    if (q.length < 2) {
      toast.message('Type at least 2 characters (name, phone, or plate)')
      return
    }
    setSearchingCustomer(true)
    try {
      const hits = await searchPosCustomer(q, profile)
      setCustomerHits(hits)
      if (!hits.length) toast.message('No customer found — leave as walk-in or adjust search')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSearchingCustomer(false)
    }
  }

  function attachCustomer(hit) {
    setCustomerId(hit.id)
    setLinkedCustomer(hit)
    setGuestName(hit.full_name || '')
    setGuestPhone(hit.phone || '')
    setCustomerHits([])
    setCustomerSearch('')
    toast.success(`Linked · ${hit.full_name}`)
    refreshMembershipForCustomer(hit.id)
    refreshBirthdayPerk(hit.id)
    refreshLoyaltyReady(hit.id)
  }

  async function handleModifyHandoffService() {
    if (!activeHandoff?.booking_id || !modifyServiceId) {
      toast.error('Select a service first.')
      return
    }
    setModifyingTicket(true)
    try {
      const booking = activeHandoff.bookings || {}
      const lineId = modifyLineId || activeHandoff.booking_id
      const isFirstService = lineId === activeHandoff.booking_id
      const customPriceMinor = modifyPriceText.trim() ? parsePesosToMinor(modifyPriceText) : null
      const updated = await updateTicketService(
        {
          booking_id: activeHandoff.booking_id,
          status: booking.status || 'for_payment',
          vehicle_type: booking.vehicle_type || handoffVehicleSize || 'medium',
          branch: activeHandoff.branch || branch,
          queue_number: booking.queue_number,
        },
        modifyServiceId,
        {
          lineBookingId: lineId,
          priceMinor: customPriceMinor,
          servicesCatalog: services,
        },
      )
      const svc = services.find((s) => s.id === modifyServiceId)
      let nextAmountMinor = updated.final_price_minor
      if (booking.visit_group_id && activeHandoff?.id) {
        const { data: syncedHandoff } = await supabase
          .from('pos_handoffs')
          .select('amount_minor')
          .eq('id', activeHandoff.id)
          .maybeSingle()
        if (syncedHandoff?.amount_minor != null) {
          nextAmountMinor = syncedHandoff.amount_minor
        }
      }
      const nextHandoff = {
        ...activeHandoff,
        amount_minor: nextAmountMinor,
        bookings: isFirstService
          ? {
              ...booking,
              service_id: modifyServiceId,
              final_price_minor: updated.final_price_minor,
              price_minor: updated.final_price_minor,
              services: svc || booking.services,
            }
          : booking,
      }
      setModifyHandoffOpen(false)
      await applyHandoffRow(nextHandoff, nextHandoff.bookings)
      await load()
      toast.success(`Updated ticket service to ${svc?.name || 'selected service'}`)
    } catch (err) {
      toast.error(err.message || 'Could not modify ticket service')
    } finally {
      setModifyingTicket(false)
    }
  }

  async function handleReturnToQueue(targetStatus = 'final_checking') {
    if (!activeHandoff?.booking_id) return
    setReturningToQueue(true)
    try {
      const booking = activeHandoff.bookings || {}
      await adminOverrideTicketStatus(
        {
          booking_id: activeHandoff.booking_id,
          status: booking.status || 'for_payment',
          branch: activeHandoff.branch || booking.branch,
          queue_number: booking.queue_number,
          visit_group_id: booking.visit_group_id || null,
        },
        targetStatus,
        'Returned from POS to queue for service correction',
      )
      const label = formatQueueTicket(booking)
      detachHandoff()
      await load()
      toast.success(`${label} returned to Carwash Queue for correction.`)
    } catch (err) {
      toast.error(err.message || 'Could not return ticket to queue.')
    } finally {
      setReturningToQueue(false)
    }
  }

  async function checkout() {
    if (checkoutBusyRef.current) return
    if (!canCharge) {
      toast.error('Operations Lead can correct or return a ticket. An Admin takes the payment.')
      return
    }
    if (!cart.length) return
    if (!saleBranch) {
      toast.error('Choose a branch for this sale first.')
      return
    }
    if (!cashCovered) {
      toast.error(splitOn ? (splitCheck?.error || 'Cash and GCash must add up to the ticket.') : 'Enter cash received that covers the order total.')
      return
    }
    if (handoffIntegrityError) {
      toast.error(handoffIntegrityError)
      return
    }
    if (posCartBlocksCheckout(cart)) {
      toast.error('This queue ticket has no linked service. Ask a Team Lead to set the service on the booking, then send it to payment again.')
      return
    }
    if (!splitOn && !isAllowedPosPaymentMethod(paymentMethod, paymentOptions)) {
      toast.error('Choose a payment method from the list.')
      return
    }
    const baGate = assertBranchAdminCart(cart, {
      isBranchAdmin: branchAdmin,
      hasHandoff: Boolean(activeHandoff),
    })
    if (!baGate.ok) {
      toast.error(baGate.error)
      if (branchAdmin) setCart((c) => sanitizeBranchAdminCart(c))
      return
    }
    const gate = validatePosSaleCart(cart, {
      customerId,
      birthdayPerk,
      stamps: loyaltyStamps,
      milestones: loyaltyMilestones,
      paymentMethod: tenderMethod,
      paymentRef,
      catalog: { services, products },
      isHandoff: Boolean(activeHandoff),
    })
    if (!gate.ok) {
      toast.error(gate.error)
      return
    }
    checkoutBusyRef.current = true
    setSaving(true)
    const handoff = activeHandoff

    // Branch Admin / Admin: create-or-link the customer (phone / email dedupe) before the sale,
    // so the ticket, the sale and the customer's history all name the same person.
    const committed = await commitCustomer()
    if (!committed.ok) {
      checkoutBusyRef.current = false
    setSaving(false)
      return
    }
    const resolvedCustomerId = committed.customerId || customerId
    const typedBirthdayCode = normalizeBirthdayCode(birthdayCode)
    if (cart.some((l) => l.is_birthday_award)) {
      const shape = birthdayCodeShapeError(typedBirthdayCode)
      if (shape || !resolvedCustomerId) {
        toast.error(shape || 'Link the customer before using a birthday code.')
        checkoutBusyRef.current = false
    setSaving(false)
        return
      }
      const { data: matches, error: matchErr } = await supabase.rpc('birthday_code_matches', {
        p_customer_id: resolvedCustomerId,
        p_code: typedBirthdayCode,
      })
      if (matchErr || !matches) {
        toast.error(matchErr?.message || BIRTHDAY_CODE_MISMATCH)
        checkoutBusyRef.current = false
    setSaving(false)
        return
      }
    }

    const noteParts = []
    const walkInLabel = [
      [guestFirstName.trim(), guestLastName.trim()].filter(Boolean).join(' ') || guestName.trim(),
      guestPhone.trim(),
      guestEmail.trim(),
    ].filter(Boolean)
    if (!resolvedCustomerId && walkInLabel.length) {
      noteParts.push(`Walk-in: ${walkInLabel.join(' · ')}`)
    }
    if (cart.some((l) => l.adhoc_discount_applied)) {
      const reasons = [...new Set(cart.filter((l) => l.adhoc_discount_reason).map((l) => l.adhoc_discount_reason))]
      noteParts.push(`Discount: ${reasons.join('; ') || 'ad-hoc'}`)
    }
    if (linkedCustomer?.plate) noteParts.push(`Plate ${linkedCustomer.plate}`)
    if (cart.some((l) => l.is_loyalty_award && !l.is_birthday_award)) noteParts.push('Includes loyalty award line')
    if (cart.some((l) => l.is_birthday_award)) noteParts.push('Includes birthday free service')
    const typedVoucher = voucherCode.trim()
    let saleCart = cart
    let effectiveHandoff = handoff
    if (typedVoucher) {
      const voucherRes = await applyPosVoucher(typedVoucher, {
        currentCart: saleCart,
        currentHandoff: effectiveHandoff,
        silentSuccess: true,
      })
      if (!voucherRes.ok) {
        checkoutBusyRef.current = false
        setSaving(false)
        return
      }
      saleCart = voucherRes.cart
      effectiveHandoff = voucherRes.handoff
      const nextCartTotal = saleCart.reduce(
        (sum, l) => sum + Math.max(0, Math.floor(Number(l.unit_price_minor) || 0)) * Math.max(1, Number(l.quantity) || 1),
        0,
      )
      if (splitOn) {
        const nextSplit = splitCashGcash({
          totalMinor: nextCartTotal,
          cashMinor: splitCashMinor ?? 0,
          gcashMinor: splitGcashMinor ?? 0,
        })
        if (!nextSplit.ok) {
          toast.success(`Voucher applied. Order total is now ${formatMoney(nextCartTotal)}. Check the cash and GCash split, then charge.`)
          checkoutBusyRef.current = false
          setSaving(false)
          return
        }
      }
    }
    const finalBreakdown = summarizePosBreakdown(saleCart, {
      booking: effectiveHandoff?.bookings || null,
    })
    const walkInVoucherLine = saleCart.find((l) => !l.from_handoff && l.promo_voucher_code && Number(l.promo_discount_minor) > 0)
    const appliedPromoCode =
      walkInVoucherLine?.promo_voucher_code ||
      saleCart.find((l) => l.promo_voucher_code)?.promo_voucher_code ||
      appliedPosVoucher?.code ||
      ''
    if (saleCart.some((l) => l.is_membership_included)) noteParts.push('Includes membership service')
    if (saleCart.some((l) => l.membership_discount_applied) && activeMembership?.name) {
      noteParts.push(`Member ${activeMembership.name} ${activeMembership.discount_percent}% off`)
    }
    if (appliedPromoCode) noteParts.push(`Voucher ${appliedPromoCode}`)
    const activeCompKeys = Object.entries(compToggles).filter(([, v]) => v).map(([k]) => k)
    if (activeCompKeys.length) noteParts.push(`comp:${activeCompKeys.join(',')}`)
    const { data, error } = await supabase.rpc('complete_pos_sale', {
      payload: buildPosSalePayload({
        branch: saleBranch,
        customerId: resolvedCustomerId,
        paymentMethod: tenderMethod,
        cashMinor: splitCheck?.cashMinor,
        gcashMinor: splitCheck?.gcashMinor,
        paymentRef,
        discountReason: [
          saleCart.some((l) => l.adhoc_discount_applied && !l.referral_reward_id) ? discountReason : '',
          saleCart.some((l) => l.referral_reward_id) ? REFERRAL_DISCOUNT_REASON : '',
          finalBreakdown.memberMinor > 0 ? 'Membership discount' : '',
          finalBreakdown.promoMinor > 0 ? (appliedPromoCode ? `Promo voucher (${appliedPromoCode})` : 'Promo voucher') : '',
        ]
          .filter((part) => String(part || '').trim())
          .join(' · '),
        discountMinor:
          finalBreakdown.discountMinor + finalBreakdown.memberMinor + finalBreakdown.promoMinor,
        cart: saleCart,
        activeHandoff: effectiveHandoff,
        notes: noteParts.join(' · '),
      }),
    })
    if (error) {
      checkoutBusyRef.current = false
      setSaving(false)
      toast.error(posChargeErrorMessage(error))
      return
    }
    if (effectiveHandoff?.booking_id) {
      try {
        const token = await getAccessTokenFresh()
        if (token) {
          const res = await fetch('/api/notify-booking', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ booking_id: effectiveHandoff.booking_id, status: 'completed' }),
          })
          if (!res.ok) {
            const body = await res.json().catch(() => ({}))
            toast.warning(body.error || 'Sale saved — customer notify failed')
          }
        }
      } catch (err) {
        toast.warning(err.message || 'Sale saved — customer notify failed')
      }
    }
    const postSaleTasks = []
    const promoBookingIds = [...new Set([effectiveHandoff?.booking_id, ...saleCart.map((l) => l.booking_id)].filter(Boolean))]
    for (const promoBookingId of promoBookingIds) {
      postSaleTasks.push(
        supabase.rpc('consume_booking_promo_voucher', {
          p_booking_id: promoBookingId,
          p_sale_id: data?.sale_id || null,
        }).then(({ error: promoErr, data: promoData }) => {
          if (promoErr) toast.warning(promoErr.message || 'Voucher use not counted')
          else if (promoData && promoData.ok === false && promoData.error !== 'No voucher on this ticket.') {
            toast.warning(promoData.error || 'Voucher use not counted')
          }
        }),
      )
    }
    if (walkInVoucherLine && data?.sale_id) {
      postSaleTasks.push(
        supabase.rpc('consume_pos_sale_promo_voucher', {
          p_code: walkInVoucherLine.promo_voucher_code,
          p_sale_id: data.sale_id,
          p_customer_id: resolvedCustomerId || null,
          p_discount_minor: finalBreakdown.promoMinor,
        }).then(({ error: promoErr, data: promoData }) => {
          if (promoErr) toast.warning(promoErr.message || 'Voucher use not counted')
          else if (promoData && promoData.ok === false) {
            toast.warning(promoData.error || 'Voucher use not counted')
          }
        }),
      )
    }
    const referralLine = saleCart.find((l) => l.referral_reward_id)
    if (resolvedCustomerId && referralLine && data?.sale_id) {
      postSaleTasks.push(
        supabase
          .rpc('claim_referral_reward', {
            p_customer_id: resolvedCustomerId,
            p_reward_id: referralLine.referral_reward_id,
            p_sale_id: data.sale_id,
          })
          .then(({ data: claim, error: claimErr }) => {
            if (claimErr || claim?.ok === false) toast.warning(claimErr?.message || claim?.error || 'Refer-a-friend reward not marked used')
          }),
      )
    }
    if (resolvedCustomerId && data?.sale_id && referralSettings?.enabled) {
      postSaleTasks.push(
        getAccessTokenFresh()
          .then((token) =>
            token
              ? fetch('/api/referral', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ action: 'notify', sale_id: data.sale_id }),
                })
              : null,
          )
          .catch(() => {}),
      )
    }
    if (resolvedCustomerId && saleCart.some((l) => l.is_birthday_award)) {
      postSaleTasks.push(
        supabase.rpc('claim_birthday_perk', {
          p_customer_id: resolvedCustomerId,
          p_sale_id: data?.sale_id || null,
          p_code: typedBirthdayCode,
        }).then(({ error: claimErr, data: claimData }) => {
          if (claimData && claimData.ok === false) toast.warning(claimData.error || 'Birthday perk not marked claimed')
          if (claimErr) toast.warning(claimErr.message || 'Birthday perk not marked claimed')
        }),
      )
    }
    if (resolvedCustomerId && saleCart.some((l) => l.is_loyalty_award && !l.is_birthday_award)) {
      postSaleTasks.push(
        getAccessTokenFresh()
          .then((token) => {
            if (!token) return null
            return fetch('/api/lifecycle-sms', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ kind: 'loyalty_claim', customer_id: resolvedCustomerId, sale_id: data?.sale_id || '' }),
            })
          })
          .catch(() => {}),
      )
    }
    if (postSaleTasks.length) {
      await Promise.allSettled(postSaleTasks)
    }
    const loyalty = data?.loyalty_awarded || data?.stamps_awarded
    const saleId = data?.sale_id
    const detailingMinor = detailingAmountMinor(saleCart)
    if (saleId && detailingMinor && canWriteFinance(profile)) {
      const drafts = buildCeramicCompensationExpenses({
        saleId,
        date: getLocalCalendarDate(),
        branch: saleBranch,
        salesMinor: detailingMinor,
        rules: compRules,
        toggles: compToggles,
        paymentMethod,
      })
      if (drafts.length) {
        const { error: ceramicErr } = await supabase.from('expenses').insert(drafts)
        if (ceramicErr) toast.warning(`Sale saved — ceramic salary draft failed: ${ceramicErr.message}`)
      }
    }
    checkoutBusyRef.current = false
    setSaving(false)
    toast.success(
      handoff
        ? `Ticket paid · ${formatMoney(data?.total_minor || cartTotal)}`
        : `Sale complete · ${formatMoney(data?.total_minor || cartTotal)}${loyalty ? ' · loyalty updated' : ''}`,
    )
    if (!handoff) {
      notifyPosStaff({
        event: 'sale',
        branch: saleBranch,
        amount_minor: data?.total_minor || cartTotal,
        entity_id: saleId || '',
      })
    }
    setCart([])
    setActiveHandoff(null)
    setPaymentRef('')
    clearPosDraft()
    resetCheckoutExtras()
    setCompToggles({ freeShirt: false, cardPayment: false, crewAssisted: true, detailerAssigned: false })
    setCartOpen(false)
    load()
  }

  if (!canAccessPos(profile)) return <Navigate to="/operations/access-denied" replace />


  function setShellTab(next, extra = {}) {
    setSearchParams(next === 'checkout' ? {} : { tab: next, ...extra }, { replace: true })
  }

  /**
   * The order panel — lines, totals, tender and Charge. Rendered twice: pinned
   * beside the catalogue on large screens, and inside the sheet on phones.
   */
  /** One receipt row: ticket lines are locked; add-ons get a stepper. */
  function renderOrderLine(line) {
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
      <li key={line.key} className="py-2.5">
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

  const ticketLines = cart.filter((line) => line.from_handoff)
  const addOnLines = cart.filter((line) => !line.from_handoff)
  const referralOn = Boolean(!branchAdmin && referralSettings?.enabled && referralRewards.length)
  const referralApplied = cart.find((line) => line.referral_reward_id)
  const referralTargets = referralOn && !referralApplied
    ? cart.filter((line) => !referralRewardLineError(line, referralEligibleIds))
    : []
  const referralBlocked = referralOn && !referralApplied && !referralTargets.length
    ? cart.map((line) => referralRewardLineError(line, referralEligibleIds)).find((why) => why && !/not merch/.test(why)) ||
      'Add a detailing service or higher (not carwash) to use it.'
    : ''
  const referralPerk = referralOn ? (
    <div className="mt-1 text-xs">
      <p className="font-medium text-primary">
        <Gift className="mr-1 inline size-3.5" aria-hidden />
        Refer-a-friend reward: {referralSettings.reward_label} · use by {formatPerkDate(referralRewards[0].expires_at)}
      </p>
      {referralApplied ? (
        <p className="mt-1 text-muted-foreground">
          Applied to {referralApplied.name}.{' '}
          <button type="button" className="font-medium text-primary underline" onClick={removeReferralReward}>
            Remove
          </button>
        </p>
      ) : referralTargets.length ? (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {referralTargets.map((line) => (
            <Button key={line.key} type="button" size="sm" variant="outline" className="min-h-9" onClick={() => applyReferralReward(line.key)}>
              Use on {line.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-muted-foreground">{referralBlocked}</p>
      )}
    </div>
  ) : null
  const customerPerks =
    birthdayPerk || activeMembership || referralOn ? (
      <>
        {birthdayPerk ? (
          <label className="mt-1 block text-xs font-medium text-primary">
            Birthday {BIRTHDAY_GIFT_LABEL} available
            <Input
              value={birthdayCode}
              onChange={(e) => setBirthdayCode(e.target.value.toUpperCase())}
              placeholder="Birthday code"
              autoComplete="off"
              maxLength={8}
              className="mt-1 h-9 uppercase"
              aria-label="Birthday code"
            />
          </label>
        ) : null}
        {referralPerk}
        {activeMembership ? (
          <p className="mt-1 text-xs font-medium text-primary">
            {activeMembership.name}
            {activeMembership.discount_percent > 0 ? ` · ${activeMembership.discount_percent}% off services` : ''}
            {(activeMembership.included_services || []).length
              ? ` · ${(activeMembership.included_services || []).length} included`
              : ''}
          </p>
        ) : null}
      </>
    ) : null

  const orderPanelBody = (
    <>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {activeHandoff ? (
            <section aria-label="Queue ticket" className="shrink-0 overflow-hidden rounded-xl border border-border bg-card">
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
                  onClick={detachHandoff}
                  aria-label={`Set aside ${formatQueueTicket(ticketBooking)} — it stays waiting to pay`}
                >
                  Set aside
                </Button>
              </div>
              <ul className="divide-y divide-border px-3">{ticketLines.map(renderOrderLine)}</ul>
              {handoffIntegrityError ? (
                <div role="alert" className="mx-3 my-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  {handoffIntegrityError}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Lock className="size-3 shrink-0" aria-hidden />
                  {canModifyTicket ? 'Modify service/price or return to queue for Team Lead correction.' : 'Set by the Team Lead.'}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {canModifyTicket ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-8 gap-1 px-2.5 text-xs"
                      onClick={() => setModifyHandoffOpen((v) => !v)}
                    >
                      <Pencil className="size-3" aria-hidden />
                      Modify
                    </Button>
                  ) : null}
                  {canReturnToQueue ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-8 gap-1 px-2.5 text-xs"
                      disabled={returningToQueue || saving}
                      onClick={() => handleReturnToQueue('final_checking')}
                    >
                      <Undo2 className="size-3" aria-hidden />
                      {returningToQueue ? 'Returning…' : 'Return to Queue'}
                    </Button>
                  ) : null}
                </div>
              </div>
              {canModifyTicket && modifyHandoffOpen ? (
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
                    <Button type="button" variant="ghost" size="sm" onClick={() => setModifyHandoffOpen(false)}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={modifyingTicket || !modifyServiceId}
                      onClick={handleModifyHandoffService}
                    >
                      {modifyingTicket ? 'Saving…' : 'Save changes'}
                    </Button>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {needsCustomerForm ? (
            <section aria-label="Customer" className="shrink-0 space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
              <div>
                <p className="text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">Customer</p>
                <p className="text-sm font-semibold">Who is paying for {formatQueueTicket(ticketBooking)}?</p>
              </div>
              <PosTicketCustomer
                idPrefix="pos-ticket-cust"
                values={{ first: guestFirstName, last: guestLastName, phone: guestPhone, email: guestEmail }}
                onChange={setGuestField}
                match={identity}
                error={captureError}
                disabled={saving || customerSaving}
                saving={customerSaving}
                canSave={hasCustomerInput({ phone: guestPhone, email: guestEmail }) && !captureError && identity.status !== 'conflict' && identity.status !== 'checking'}
                onSave={commitCustomer}
              />
            </section>
          ) : null}

          {canCharge ? (
          <>
          <PointsShopPickup customerId={customerId || ticketBooking?.customer_id} branch={saleBranch} />

          <section aria-label={activeHandoff ? 'Add-ons' : 'Items'} className="flex flex-col">
            <p className="text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">
              {activeHandoff ? 'Add-ons on this ticket' : 'Items'}
            </p>
            {addOnLines.length ? (
              <ul className="divide-y divide-border">{addOnLines.map(renderOrderLine)}</ul>
            ) : (
              <div className="mt-2 flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
                <p className="max-w-[28ch]">
                  {activeHandoff
                    ? 'Selling merch or coffee too? Tap it in the catalogue and it joins this ticket.'
                    : 'Nothing rung up yet. Tap an item, or open a car that is waiting to pay.'}
                </p>
                {!posSplitView ? (
                  <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setCartOpen(false)}>
                    <ShoppingBag data-icon="inline-start" aria-hidden />
                    Browse catalogue
                  </Button>
                ) : null}
              </div>
            )}
          </section>
          </>
          ) : null}

          {canDiscount ? (
          <details className="rounded-xl border border-border bg-muted/20 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-foreground">
              Discount
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {cartSummary.discountMinor ? `−${formatMoney(cartSummary.discountMinor)}` : 'None'}
              </span>
            </summary>
            <div className="px-3 pt-1 pb-3">
            <div className="space-y-2 rounded-xl border border-dashed border-border bg-muted/20 p-3">
              <p className="text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">Ad-hoc discount</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pos-discount-pct" className="text-xs text-muted-foreground">Percent off</Label>
                  <Input
                    id="pos-discount-pct"
                    className="min-h-10"
                    placeholder="0"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pos-discount-peso" className="text-xs text-muted-foreground">₱ amount</Label>
                  <Input
                    id="pos-discount-peso"
                    className="min-h-10"
                    placeholder="0.00"
                    inputMode="decimal"
                    value={discountAmountPesos}
                    onChange={(e) => setDiscountAmountPesos(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pos-discount-reason" className="text-xs text-muted-foreground">Reason</Label>
                <Input
                  id="pos-discount-reason"
                  className="min-h-10"
                  placeholder="Required · 3+ characters"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                />
              </div>
              <Button type="button" variant="secondary" className="min-h-10 w-full" onClick={applyCartDiscount}>
                Apply discount
              </Button>
            </div>
            </div>
          </details>
          ) : null}

          {customerLockedToTicket ? null : (
          <details className="rounded-xl border border-border bg-muted/20 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-foreground">
              Customer
              <span className="inline-flex min-w-0 items-center gap-1 text-xs font-normal text-muted-foreground">
                {linkedCustomer ? <Link2 className="size-3 shrink-0" aria-hidden /> : null}
                <span className="truncate">{linkedCustomer ? linkedCustomer.full_name : 'Walk-in · optional'}</span>
              </span>
            </summary>
            <div className="space-y-3 px-3 pt-1 pb-3">
              {linkedCustomer ? (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{linkedCustomer.full_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {[linkedCustomer.phone, linkedCustomer.plate].filter(Boolean).join(' · ') || 'Account linked'}
                    </p>
                    {customerPerks}
                    <p className="text-xs font-medium tabular-nums text-foreground">
                      {loyaltyPoints} points
                      {visitCount > 0 ? ` · Visit level: ${memberTier(visitCount).name.replace(/^Hakum /, '').replace(/ Member$/, '')}` : ''}
                      {latestEarnedVisitReward(visitCount) ? ` · reached: ${latestEarnedVisitReward(visitCount).label}` : ''}
                      {nextVisitReward(visitCount) ? ` · next: ${nextVisitReward(visitCount).label}` : ''}
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="min-h-10 min-w-10 shrink-0" onClick={clearCustomerLink} aria-label="Unlink customer">
                    <X className="size-4" />
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        className="min-h-11 pl-9"
                        placeholder="Name, phone, or plate"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            runCustomerSearch()
                          }
                        }}
                        autoComplete="off"
                      />
                    </div>
                    <Button type="button" variant="secondary" className="min-h-11 shrink-0 px-4" disabled={searchingCustomer} onClick={runCustomerSearch}>
                      {searchingCustomer ? '…' : 'Search'}
                    </Button>
                  </div>
                  {customerHits.length > 0 && (
                    <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border bg-background p-1">
                      {customerHits.map((hit) => (
                        <li key={hit.id}>
                          <button
                            type="button"
                            className="flex w-full min-h-11 flex-col items-start rounded-md px-3 py-2 text-left hover:bg-accent"
                            onClick={() => attachCustomer(hit)}
                          >
                            <span className="font-medium">{hit.full_name}</span>
                            <span className="text-xs text-muted-foreground">
                              {[hit.phone, hit.plate, hit.source === 'plate' ? 'plate match' : null].filter(Boolean).join(' · ')}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {canProvisionCustomer ? (
                    <PosTicketCustomer
                      idPrefix="pos-guest"
                      values={{ first: guestFirstName, last: guestLastName, phone: guestPhone, email: guestEmail }}
                      onChange={setGuestField}
                      match={identity}
                      error={captureError}
                      disabled={saving || customerSaving}
                      saving={customerSaving}
                      canSave={hasCustomerInput({ phone: guestPhone, email: guestEmail }) && !captureError && identity.status !== 'conflict' && identity.status !== 'checking'}
                      onSave={commitCustomer}
                    />
                  ) : (
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Search to link an existing account. Only Admin or Super Admin can create a new customer.
                    </p>
                  )}
                </>
              )}
            </div>
          </details>
          )}

          {cart.length ? (
            <>
            {canCharge && cartBreakdown.promoMinor > 0 ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                <span>
                  Voucher{' '}
                  <strong className="font-mono">
                    {appliedPosVoucher?.code || cart.find((l) => l.promo_voucher_code)?.promo_voucher_code || 'applied'}
                  </strong>{' '}
                  · −{formatMoney(cartBreakdown.promoMinor)}
                </span>
                {appliedPosVoucher?.mode === 'walkin' || cart.some((l) => !l.from_handoff && l.promo_voucher_code) ? (
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={removeWalkInVoucher}>
                    Remove
                  </Button>
                ) : null}
              </div>
            ) : null}
            {canCharge ? (
              cartBreakdown.promoMinor > 0 ? null : (
                <div className="space-y-1.5">
                  <Label htmlFor="pos-voucher-code" className="text-xs font-medium">Voucher code</Label>
                  <div className="flex gap-2">
                    <Input
                      id="pos-voucher-code"
                      aria-label="Voucher code"
                      value={voucherCode}
                      onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => { if (e.key === 'Enter' && voucherCode.trim()) { e.preventDefault(); applyPosVoucher(voucherCode) } }}
                      placeholder="Optional (e.g. VKWT5E)"
                      autoComplete="off"
                      className="min-h-11 uppercase"
                      disabled={voucherApplying || saving}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-11 shrink-0 px-4"
                      disabled={voucherApplying || saving || !voucherCode.trim()}
                      onClick={() => applyPosVoucher(voucherCode)}
                    >
                      {voucherApplying ? 'Applying…' : 'Apply'}
                    </Button>
                  </div>
                </div>
              )
            ) : null}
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
            </>
          ) : null}

          {canCharge ? (
          <div className="space-y-2">
            <Label className="text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">
              Tender
            </Label>
            <div
              role="group"
              aria-label="Payment method"
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, paymentOptions.length))}, minmax(0, 1fr))` }}
            >
              {paymentOptions.map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  variant={!splitOn && paymentMethod === opt.value ? 'default' : 'outline'}
                  aria-pressed={!splitOn && paymentMethod === opt.value}
                  className="min-h-12"
                  onClick={() => { setSplitOn(false); setPaymentMethod(opt.value) }}
                >
                  {opt.label}
                </Button>
              ))}
              <Button
                type="button"
                variant={splitOn ? 'default' : 'outline'}
                aria-pressed={splitOn}
                className="min-h-12"
                onClick={() => setSplitOn(true)}
              >
                Cash + GCash
              </Button>
            </div>

            {splitOn ? (
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-xs text-muted-foreground">Split this ticket. Cash and GCash must add up to {formatMoney(cartTotal)}.</p>
                <Label htmlFor="pos-split-cash" className="text-xs text-muted-foreground">Cash amount</Label>
                <Input
                  id="pos-split-cash"
                  className="min-h-11"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={splitCashText}
                  onChange={(e) => setSplitCashText(e.target.value)}
                />
                <div className="flex items-end justify-between gap-2">
                  <Label htmlFor="pos-split-gcash" className="text-xs text-muted-foreground">GCash amount</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10"
                    onClick={() => {
                      const cash = splitCashMinor ?? 0
                      const rest = Math.max(cartTotal - cash, 0)
                      setSplitGcashText((rest / 100).toFixed(2))
                    }}
                  >
                    Rest is GCash
                  </Button>
                </div>
                <Input
                  id="pos-split-gcash"
                  className="min-h-11"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={splitGcashText}
                  onChange={(e) => setSplitGcashText(e.target.value)}
                />
                <Label htmlFor="pos-payment-ref" className="text-xs text-muted-foreground">GCash reference</Label>
                <Input
                  id="pos-payment-ref"
                  className="min-h-11"
                  placeholder="GCash reference"
                  autoComplete="off"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                />
                {splitCheck && !splitCheck.ok ? (
                  <p className="text-sm text-rose-600">{splitCheck.error}</p>
                ) : null}
              </div>
            ) : paymentMethod === 'cash' ? (
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                <div className="flex flex-wrap gap-2">
                  {quickCashAmounts.map((amount) => (
                    <Button
                      key={amount}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-10"
                      onClick={() => setCashTendered(String(amount / 100))}
                    >
                      {amount === cartTotal ? 'Exact' : formatMoney(amount)}
                    </Button>
                  ))}
                </div>
                <Label htmlFor="pos-cash-received" className="text-xs text-muted-foreground">Cash received</Label>
                <Input
                  id="pos-cash-received"
                  className="min-h-11"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                />
                {cashTendered.trim() && cartTotal > 0 ? (
                  <p className="flex items-center justify-between text-sm font-semibold">
                    <span>{changeMinor >= 0 ? 'Change' : 'Still due'}</span>
                    <span
                      className={
                        changeMinor >= 0
                          ? 'tabular-nums text-emerald-600'
                          : 'tabular-nums text-rose-600'
                      }
                    >
                      {formatMoney(Math.abs(changeMinor))}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-1">
                <Label htmlFor="pos-payment-ref" className="text-xs text-muted-foreground">
                  {paymentOptions.find((o) => o.value === paymentMethod)?.label || 'Payment'} reference
                </Label>
                <Input
                  id="pos-payment-ref"
                  className="min-h-11"
                  placeholder="Wallet / card reference"
                  autoComplete="off"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                />
              </div>
            )}
          </div>
          ) : null}

          {ceramicPreview ? (
          <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3">
            <p className="text-[10px] font-bold tracking-[0.14em] text-muted-foreground uppercase">Compensation toggles</p>
            {[
              { key: 'freeShirt', label: 'Free shirt included' },
              { key: 'cardPayment', label: 'Credit/debit card payment' },
              { key: 'crewAssisted', label: 'Car wash crew assisted' },
              { key: 'detailerAssigned', label: 'Detailer assigned' },
            ].map((t) => (
              <label key={t.key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={
                    t.key === 'cardPayment'
                      ? effectiveCeramicToggles(compToggles, paymentMethod).cardPayment
                      : compToggles[t.key]
                  }
                  disabled={t.key === 'cardPayment' && (paymentMethod === 'card' || paymentMethod === 'credit')}
                  onChange={(e) => setCompToggles((prev) => ({ ...prev, [t.key]: e.target.checked }))}
                />
                {t.label}
              </label>
            ))}
            <p className="text-xs tabular-nums text-muted-foreground">
              Crew {formatMoney(ceramicPreview.crew_minor)}
              {' · '}
              Detailer {formatMoney(ceramicPreview.detailer_minor)} posts as Finance drafts on pay
            </p>
          </div>
          ) : null}
        </div>

        <div className="pos-checkout-footer mt-auto space-y-3 border-t border-border px-5 py-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">Total</p>
              <p className="text-3xl font-semibold tabular-nums tracking-tight">{formatMoney(cartTotal)}</p>
            </div>
            <p className="flex min-w-0 items-center gap-1.5 pb-1 text-xs text-muted-foreground">
              {activeHandoff || linkedCustomer ? <Link2 className="size-3.5 shrink-0" aria-hidden /> : null}
              <span className="truncate">
                {activeHandoff
                  ? `${formatQueueTicket(ticketBooking)} · ${ticketBooking?.vehicle_plate || 'No plate'}`
                  : linkedCustomer
                    ? linkedCustomer.full_name
                    : 'Walk-in'}
              </span>
            </p>
          </div>
          {canCharge ? (
            <>
              {chargeDisabled && chargeHint ? (
                <p className="text-xs text-muted-foreground">{chargeHint}</p>
              ) : null}
              <Button className="min-h-12 w-full text-base" disabled={chargeDisabled} onClick={checkout}>
                {chargeLabel}
              </Button>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">An Admin takes the payment.</p>
          )}
        </div>
    </>
  )

  const checkoutBody = (
    <div className="flex flex-col gap-6">
      <div className="pos-counter grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {branch !== 'all' && canPickPosBranch && otherBranchPending.length > 0 ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-100"
            >
              <span>
                <strong>Pending tickets in other branches:</strong>{' '}
                {otherBranchPending.map((item) => `${item.name} (${item.count})`).join(' · ')}
              </span>
              <Button type="button" size="sm" variant="outline" className="min-h-8 shrink-0" onClick={() => setBranch('all')}>
                {canSeeAllBranches(profile) ? 'Show all branches' : 'Show all my branches'}
              </Button>
            </div>
          ) : null}
          <PosOpenTickets
            tickets={handoffs}
            activeId={activeHandoff?.id || null}
            totalMinor={pendingSummary.totalMinor}
            onOpen={loadHandoff}
            onReplay={announcePayment}
            showBranchBadge={branch === 'all' || canPickPosBranch}
            branchNames={Object.fromEntries(branches.map((b) => [b.slug, b.name]))}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {canCharge ? (
            <div className="relative min-w-[12rem] flex-1">
              <Label htmlFor="pos-catalog-search" className="sr-only">Search catalogue</Label>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="pos-catalog-search"
                type="search"
                className="min-h-11 pl-9"
                placeholder="Search the whole catalogue"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            ) : null}
            {branchLocked ? (
              <div className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 text-sm">
                <MapPin className="size-4 text-primary" aria-hidden />
                <span className="font-medium">{branchLabel}</span>
              </div>
            ) : (
              <Select value={branch} onValueChange={setBranch} disabled={!branches.length}>
                <SelectTrigger aria-label="Branch" className="min-h-11 w-full sm:w-48">
                  <SelectValue placeholder="Branch">{branchLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {canPickPosBranch ? (
                    <SelectItem value="all">
                      {canSeeAllBranches(profile) ? 'All branches' : 'All my branches'}
                    </SelectItem>
                  ) : null}
                  {branches.map((b) => (
                    <SelectItem key={b.slug} value={b.slug}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {canCharge ? (
          <>
          <PosCategoryRail
            categories={catalogCategories}
            active={activeCategoryId}
            onSelect={selectCatalogCategory}
          />

          <PosTileGrid
            items={catalogItems}
            onAdd={addToCart}
            sizeByKey={sizeByKey}
            onPickSize={pickItemSize}
            quantityByKey={cartQuantityByItemKey}
            birthdayPerk={birthdayPerk}
            loyaltyReady={loyaltyReady}
            empty={
              !catalogReady
                ? 'Loading catalogue…'
                : query.trim()
                  ? `Nothing in the catalogue matches “${query.trim()}”.`
                  : activeCategoryLabel
                    ? `No items under ${activeCategoryLabel} yet.`
                    : 'No items to sell yet.'
            }
          />
          </>
          ) : null}
        </div>

        {/*
          The order stays on screen from 1024px up; phones keep the sheet. Only one
          copy is ever mounted — the panel carries form ids that must stay unique.
        */}
        {posSplitView ? (
        <aside
          className="sticky top-4 flex max-h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card"
          aria-label="Current order"
        >
          <div className="pos-order-head flex items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.18em] text-white/55 uppercase">
                {activeHandoff ? `Ticket ${formatQueueTicket(ticketBooking)}` : 'Walk-in order'}
              </p>
              <p className="truncate text-sm font-semibold text-white">
                {cartCount ? `${cartCount} item${cartCount === 1 ? '' : 's'} · ${formatMoney(cartTotal)}` : 'Nothing rung up yet'}
              </p>
            </div>
            {addOnLines.length ? (
              <Button type="button" variant="ghost" size="sm" className="min-h-9 text-white/85 hover:bg-white/10 hover:text-white" onClick={clearCart}>
                Clear
              </Button>
            ) : null}
          </div>
          {orderPanelBody}
        </aside>
        ) : null}
      </div>

      <PosStatsBoard stats={todaySummary} compact />
    </div>
  )

  const settingsBody = showSettingsTab ? <PosSettingsPanel embedded /> : null

  return (
    <OpsPageShell
      className="hakum-pos"
      eyebrow={'Counter'}
      title="Point Of Sales"
      description={
        branchAdmin
          ? `Merch, coffee and cars waiting to pay — one counter · ${branchLabel}`
          : canCharge
            ? `Sell, cars waiting to pay, daily sheet · ${branchLabel}`
            : `Fix or return cars waiting to pay. An Admin takes the payment · ${branchLabel}`
      }
      meta={
        <>
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
          <span>{branchLabel}</span>
        </>
      }
      actions={
        <>
          <Button
            type="button"
            variant={announcerOn ? 'default' : 'outline'}
            aria-pressed={announcerOn}
            title="Say each car out loud on this device when it is ready for payment"
            className="min-h-11 gap-2"
            onClick={toggleAnnouncer}
          >
            {announcerOn ? <Volume2 data-icon="inline-start" aria-hidden /> : <VolumeX data-icon="inline-start" aria-hidden />}
            {announcerOn ? 'Voice on' : 'Voice off'}
          </Button>
          {shellTab === 'checkout' && !posSplitView ? (
            <Button onClick={() => setCartOpen(true)} className="min-h-11 gap-2">
              <ShoppingCart data-icon="inline-start" />
              Cart · {cartCount} · {formatMoney(cartTotal)}
            </Button>
          ) : null}
        </>
      }
    >
      <PosGuideCard defaultOpen={false} />

      <Tabs value={shellTab} onValueChange={setShellTab} className="flex w-full flex-col gap-5">
        <OpsTabList
          aria-label="POS sections"
          tabs={[
            { id: 'checkout', label: canCharge ? 'Sell' : 'Waiting to pay', icon: ShoppingBag, badge: handoffs.length || undefined },
            ...(canSheet ? [{ id: 'sheet', label: 'Daily sheet', icon: ClipboardList }, { id: 'history', label: 'Sheet history', icon: History }] : []),
            { id: 'dashboard', label: 'Today' },
            { id: 'advances', label: 'Cash advances', icon: Wallet },
            ...(showSettingsTab ? [{ id: POS_SETTINGS_TAB, label: 'Settings', icon: Settings2 }] : []),
          ]}
        />
        <TabsContent value="checkout" className="mt-0 outline-none">
          {checkoutBody}
        </TabsContent>
        {canSheet ? (
          <TabsContent value="sheet" className="mt-0 outline-none">
            {shellTab === 'sheet' && concreteBranch ? <DailySheetPanel branch={concreteBranch} branchLabel={concreteBranchLabel} profile={profile} initialDate={searchParams.get('date')} /> : null}
          </TabsContent>
        ) : null}
        {canSheet ? (
          <TabsContent value="history" className="mt-0 outline-none">
            {shellTab === 'history' && concreteBranch ? <PosSheetHistory branch={concreteBranch} branchLabel={concreteBranchLabel} onOpenSheet={(date) => setShellTab('sheet', { date })} /> : null}
          </TabsContent>
        ) : null}
        <TabsContent value="dashboard" className="mt-0 outline-none">
          {shellTab === 'dashboard' && concreteBranch ? (
            <Suspense fallback={<div className="min-h-[22rem] animate-pulse rounded-2xl bg-muted/40" role="status" aria-label="Loading today's sales" />}>
            <PosTodayPanel
              branch={concreteBranch}
              branchLabel={concreteBranchLabel}
              waitingCount={pendingSummary.count}
              waitingMinor={pendingSummary.totalMinor}
              refreshKey={todayStats?.paid_count}
              onOpenSheet={canSheet ? () => setShellTab('sheet') : undefined}
            />
            </Suspense>
          ) : null}
        </TabsContent>
        <TabsContent value="advances" className="mt-0 outline-none">
          {shellTab === 'advances' && branch ? <PosCashAdvancePanel branch={branch} branchLabel={branchLabel} /> : null}
        </TabsContent>
        {showSettingsTab ? (
          <TabsContent value={POS_SETTINGS_TAB} className="mt-0 outline-none">
            {settingsBody}
          </TabsContent>
        ) : null}
      </Tabs>

      <Sheet open={cartOpen && !posSplitView} onOpenChange={setCartOpen}>
        <SheetContent className="pos-checkout-sheet flex w-full flex-col gap-0 border-l-0 p-0 data-[side=right]:w-full sm:max-w-md">
          <div className="pos-checkout-head px-5 pt-5 pb-4">
            <SheetHeader className="gap-1 pr-8 text-left">
              <p className="text-[10px] font-bold tracking-[0.2em] text-white/55 uppercase">Hakum POS · {branchLabel}</p>
              <SheetTitle className="text-xl text-white">
                {activeHandoff ? `Ticket ${formatQueueTicket(ticketBooking)}` : 'Walk-in order'}
              </SheetTitle>
            </SheetHeader>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-white/70">
              <span>{cartCount ? `${cartCount} item${cartCount === 1 ? '' : 's'}` : 'Nothing rung up yet'}</span>
              {addOnLines.length ? (
                <button
                  type="button"
                  onClick={clearCart}
                  className="min-h-9 rounded-lg px-2 font-semibold text-white/85 underline-offset-4 hover:underline"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          {orderPanelBody}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title={activeHandoff ? 'Remove the add-ons from this ticket?' : 'Clear the current order?'}
        description={activeHandoff ? 'Locked queue items stay on the ticket.' : 'All items and discounts in the current order will be cleared.'}
        confirmLabel={activeHandoff ? 'Remove add-ons' : 'Clear order'}
        destructive
        onConfirm={performClearCart}
      />

      <ConfirmDialog
        open={Boolean(pendingHandoff)}
        onOpenChange={(open) => {
          if (!open) setPendingHandoff(null)
        }}
        title={
          pendingHandoff
            ? `Move ${cart.filter((line) => !line.from_handoff).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0)} add-on item(s) to ${formatQueueTicket(pendingHandoff.bookings)}?`
            : 'Switch open ticket?'
        }
        description={
          pendingHandoff
            ? `${formatQueueTicket(activeHandoff?.bookings)} still has add-on items in this order. Choose Cancel to finish ${formatQueueTicket(activeHandoff?.bookings)} first.`
            : ''
        }
        confirmLabel="Move items"
        onConfirm={() => {
          if (!pendingHandoff) return
          const target = pendingHandoff
          setPendingHandoff(null)
          applyHandoffRow(target)
        }}
      />
    </OpsPageShell>
  )
}

/** One flat category rail — services, detailing and each merch family as peers. */
function PosCategoryRail({ categories, active, onSelect }) {
  if (!categories?.length) return null
  const visible = categories.filter((cat) => cat.count > 0 || cat.id === active)
  if (!visible.length) return null
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Catalogue category">
      {visible.map((cat) => (
        <Button
          key={cat.id}
          type="button"
          variant={active === cat.id ? 'default' : 'outline'}
          aria-pressed={active === cat.id}
          className="min-h-11 shrink-0 rounded-full"
          onClick={() => onSelect(cat.id)}
        >
          {cat.label}
          <span className="ml-1.5 tabular-nums opacity-70">{cat.count}</span>
        </Button>
      ))}
    </div>
  )
}

/**
 * Dense tap-to-add tiles. Size picks sit on the tile itself rather than behind a
 * dropdown, and the running quantity is badged so the cashier sees the order
 * without looking away from the catalogue.
 */
function PosTileGrid({ items, onAdd, empty, birthdayPerk, loyaltyReady, sizeByKey, onPickSize, quantityByKey }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>

  function selectedSize(item) {
    const options = item.size_options || []
    if (!options.length) return ''
    return sizeByKey[item.key] || options.find((o) => o.slug === 'medium')?.slug || options[0].slug
  }

  function priceFor(item) {
    const slug = selectedSize(item)
    if (slug && item.size_prices?.[slug] != null) return Number(item.size_prices[slug])
    return item.price_minor
  }

  /** Catalog tile → the priced line addToCart expects. */
  function pricedItem(item) {
    const slug = selectedSize(item)
    if (!slug) return { ...item, catalog_item_key: item.key }
    const label = PRICING_SIZES.find((x) => x.slug === slug)?.label || slug
    const product = item.item_type === 'product'
    return {
      ...item,
      key: `${item.key}-${slug}`,
      catalog_item_key: item.key,
      price_minor: priceFor(item),
      meta: [item.meta, product ? label : `Size ${label}`].filter(Boolean).join(' · '),
      vehicle_size: product ? null : slug,
      size_label: product ? label : null,
      name: product ? `${item.name} (${label})` : item.name,
    }
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => {
        const options = item.size_options || []
        const slug = selectedSize(item)
        const qty = quantityByKey[item.key] || 0
        return (
          <div
            key={item.key}
            className={`relative flex min-h-[6.5rem] flex-col rounded-xl border transition ${
              qty > 0 ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50'
            }`}
          >
            {qty > 0 ? (
              <span
                className="absolute top-1.5 right-1.5 z-10 inline-flex min-w-6 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-xs font-bold tabular-nums text-primary-foreground"
                aria-label={`${qty} in the order`}
              >
                {qty}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => onAdd(pricedItem(item))}
              className="flex flex-1 flex-col gap-1 p-3 text-left"
            >
              <span className="pr-6 text-sm leading-tight font-semibold"><span className="sr-only">Add </span>{item.name}</span>
              {slug ? (
                <span className="text-[11px] text-muted-foreground">
                  Size {PRICING_SIZES.find((x) => x.slug === slug)?.label || slug}
                </span>
              ) : item.meta ? (
                <span className="line-clamp-1 text-[11px] text-muted-foreground">{item.meta}</span>
              ) : null}
              <span className="mt-auto pt-1 text-base font-semibold tabular-nums">
                {formatMoney(priceFor(item))}
              </span>
            </button>
            {options.length > 0 ? (
              <div className={`flex gap-1 border-t border-border p-1.5 ${options.some((sz) => String(sz.short || sz.label).length > 2) ? 'flex-wrap' : ''}`} role="group" aria-label={`${item.name} size`}>
                {options.map((sz) => {
                  const named = String(sz.short || sz.label).length > 2
                  return (
                  <Button
                    key={sz.slug}
                    type="button"
                    size="sm"
                    variant={slug === sz.slug ? 'secondary' : 'ghost'}
                    aria-pressed={slug === sz.slug}
                    aria-label={sz.short && sz.short !== sz.label ? `${sz.short} ${sz.label}` : sz.label}
                    className={`min-h-11 min-w-11 px-1.5 text-xs font-bold ${named ? '' : 'flex-1 px-1'}`}
                    onClick={() => onPickSize(item.key, sz.slug)}
                  >
                    {sz.short || sz.label}
                  </Button>
                  )
                })}
              </div>
            ) : null}
            {loyaltyReady || birthdayPerk ? (
            <div className="flex gap-1 border-t border-border px-1.5 py-1">
              {loyaltyReady ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 flex-1 gap-1 px-1 text-[11px] text-muted-foreground"
                onClick={() => onAdd(pricedItem(item), { loyaltyAward: true })}
              >
                <Gift className="size-3.5" aria-hidden />
                Loyalty
              </Button>
              ) : null}
              {birthdayPerk ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 flex-1 gap-1 px-1 text-[11px] text-primary"
                  onClick={() => onAdd(pricedItem(item), { birthdayAward: true })}
                >
                  <Cake className="size-3.5" aria-hidden />
                  Birthday
                </Button>
              ) : null}
            </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
