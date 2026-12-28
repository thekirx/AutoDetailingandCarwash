/** Finance Reports tab: Square-style sales summary, payment types, top items, then ops, retention, shift closes. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Users, Wrench, ShoppingCart, ClipboardCheck, Trophy } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { supabase } from '@/lib/supabase'
import { canAccessInquiries } from '@/auth/permissions'
import { collectInChunks, collectPaged } from '@/lib/crmInsights'
import { grossByMonth, paymentTypes, rollupSales, topItems, vsPrior } from '@/lib/salesSummary'
import { summarizeSheetSales, formatAccounting } from '@/lib/dailySheet'
import { toast } from 'sonner'
import {
  downloadCsv,
  formatFinanceWindow,
  retentionBuckets,
  rollupPl,
  rollupRetentionByCustomer,
  retentionInWindow,
  salesByBranch,
  salesByDay,
  scopeBranch,
  branchScopeList,
} from '@/lib/financeData'
import {
  FinanceEmpty,
  FinanceMetricCell,
  FinanceMetricStrip,
  FinancePanel,
  FinanceTabSkeleton,
} from './FinanceChrome'
import { DeltaChip, PaymentTypesList, SalesPeriodBar, TopItemsTable } from './FinanceSalesBlocks'

const monthConfig = {
  current: { label: 'This year', color: 'var(--color-brand-primary)' },
  prior: { label: 'Last year', color: '#94a3b8' },
}

const pesoTick = (v) => {
  const n = Number(v) || 0
  if (Math.abs(n) >= 1_000_000) return `₱${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1_000) return `₱${(n / 1_000).toFixed(0)}k`
  return `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`
}

export default function FinanceReportsTab({
  salesRows,
  plRows = [],
  expenses = [],
  range,
  loading,
  profile,
  branchFilter,
  saleRows = [],
  priorSaleRows = [],
  salesWindow = null,
  period,
  branchName,
  onPeriodChange,
}) {
  // Complaints are readable by Super Admin / Assistant Super Admin only; for anyone
  // else RLS silently returns 0, so skip the query rather than show a false zero.
  const showComplaints = canAccessInquiries(profile)
  const [operations, setOperations] = useState({ bookings: 0, complaints: 0, crew: 0 })
  const [retention, setRetention] = useState([])
  const [retentionSummary, setRetentionSummary] = useState({ fresh: 0, returning: 0, loyal: 0, total: 0 })
  const [shiftCloses, setShiftCloses] = useState([])
  const [topItemRows, setTopItemRows] = useState([])
  const [sellersLoading, setSellersLoading] = useState(true)

  const load = useCallback(async () => {
    const startIso = `${range.start}T00:00:00+08:00`
    const endIso = `${range.end}T23:59:59.999+08:00`
    const allSites = branchScopeList(profile) === null && (!branchFilter || branchFilter === 'all')
    let shiftQ = supabase
      .from('shift_close_reports')
      .select('id, branch, business_date, status, submitted, pos_baseline')
      .in('status', ['accepted', 'locked'])
      .gte('business_date', range.start)
      .lte('business_date', range.end)
      .order('business_date', { ascending: false })
      .limit(60)
    if (branchFilter && branchFilter !== 'all') shiftQ = shiftQ.eq('branch', branchFilter)

    setSellersLoading(true)
    const [books, comps, crew, retentionRes, shiftRes, saleIdRows] = await Promise.all([
      scopeBranch(
        supabase
          .from('bookings')
          .select('id', { count: 'exact', head: true })
          .eq('is_archived', false)
          .in('status', ['completed', 'for_payment'])
          .gte('scheduled_start', startIso)
          .lte('scheduled_start', endIso),
        profile,
        branchFilter,
      ),
      showComplaints
        ? scopeBranch(
            supabase
              .from('complaints')
              .select('id', { count: 'exact', head: true })
              .gte('created_at', startIso)
              .lte('created_at', endIso),
            profile,
            branchFilter,
          )
        : Promise.resolve({ count: 0, error: null }),
      scopeBranch(
        supabase.from('crew_kpi_summary').select('staff_id', { count: 'exact', head: true }),
        profile,
        branchFilter,
      ),
      collectPaged(async (from, to) => {
        let q = scopeBranch(
          supabase
            .from('finance_customer_retention')
            .select('branch, customer_id, full_name, phone, paid_sales, total_spent_minor, first_paid_at, last_paid_at')
            .order('total_spent_minor', { ascending: false })
            .order('customer_id', { ascending: true })
            .order('branch', { ascending: true })
            .range(from, to),
          profile,
          branchFilter,
        )
        const { data, error } = await q
        if (error) throw error
        return data || []
      }, 1000).then(
        (data) => ({ data, error: null }),
        (error) => ({ data: [], error }),
      ),
      shiftQ,
      collectPaged(async (from, to) => {
        let q = supabase
          .from('sales')
          .select('id')
          .eq('status', 'paid')
          .gte('occurred_at', startIso)
          .lte('occurred_at', endIso)
          .order('occurred_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to)
        q = scopeBranch(q, profile, branchFilter)
        const { data, error } = await q
        if (error) throw error
        return data || []
      }, 1000).catch((err) => {
        toast.error(err.message)
        return []
      }),
    ])
    if (books.error) toast.error(books.error.message)
    if (comps.error) toast.error(comps.error.message)
    if (crew.error) toast.error(crew.error.message)
    if (retentionRes.error) toast.error(retentionRes.error.message)
    if (shiftRes.error) toast.error(shiftRes.error.message)
    setOperations({
      bookings: books.count || 0,
      complaints: comps.count || 0,
      crew: crew.count || 0,
    })
    let retentionRows = retentionRes.data || []
    if (allSites) retentionRows = rollupRetentionByCustomer(retentionRows)
    const windowedRetention = retentionInWindow(retentionRows, range)
    setRetentionSummary(retentionBuckets(windowedRetention))
    setRetention(windowedRetention.slice(0, 50))
    setShiftCloses(shiftRes.data || [])

    try {
      const saleIds = (saleIdRows || []).map((r) => r.id).filter(Boolean)
      const lineRows = saleIds.length
        ? await collectInChunks(saleIds, async (chunk, from, to) => {
            const { data, error } = await supabase
              .from('sale_line_items')
              .select('name, item_type, line_total_minor, quantity, sale_id')
              .in('sale_id', chunk)
              .order('id', { ascending: true })
              .range(from, to)
            if (error) throw error
            return data || []
          })
        : []
      setTopItemRows(topItems(lineRows, 10))
    } catch (err) {
      toast.error(err.message)
      setTopItemRows([])
    } finally {
      setSellersLoading(false)
    }
  }, [range, profile, branchFilter, showComplaints])

  useEffect(() => {
    load()
  }, [load])

  const salesByDayRows = useMemo(() => salesByDay(salesRows), [salesRows])
  const salesByBranchRows = useMemo(() => salesByBranch(salesRows), [salesRows])
  const pl = useMemo(() => rollupPl(plRows), [plRows])
  // Match finance_daily_pl / Floor Board / Admin Console: paid + posted only (not approved-unpaid).
  const expenseRowTotal = useMemo(
    () =>
      (expenses || [])
        .filter((r) => ['paid', 'posted'].includes(String(r.status || '')))
        .reduce((s, r) => s + Number(r.total_minor || 0), 0),
    [expenses],
  )
  // Prefer P&L view (books truth); fall back to expense rows in the same window.
  const expenseTotal = pl.expenses > 0 ? pl.expenses : expenseRowTotal
  const salesTotal = useMemo(
    () => salesByDayRows.reduce((s, r) => s + r.total_sales_minor, 0),
    [salesByDayRows],
  )
  const incomeTotal = pl.income > 0 ? pl.income : salesTotal
  const netTotal = incomeTotal - expenseTotal

  const salesColumns = useMemo(
    () => [
      { key: 'sale_date', label: 'Date' },
      { key: 'total_sales_minor', label: 'Total', value: (r) => formatAccounting(r.total_sales_minor) },
      { key: 'cash_minor', label: 'Cash', value: (r) => formatAccounting(r.cash_minor) },
      { key: 'gcash_minor', label: 'GCash', value: (r) => formatAccounting(r.gcash_minor) },
      { key: 'card_minor', label: 'Card', value: (r) => formatAccounting(r.card_minor) },
      { key: 'paid_count', label: 'Paid tickets' },
      { key: 'transaction_count', label: 'Transactions' },
    ],
    [],
  )

  const operationsColumns = useMemo(
    () => [
      { key: 'metric', label: 'Metric' },
      { key: 'value', label: 'Value' },
    ],
    [],
  )

  const operationsRows = useMemo(
    () => [
      { metric: 'Completed bookings', value: operations.bookings },
      ...(showComplaints ? [{ metric: 'Complaints', value: operations.complaints }] : []),
      { metric: 'Crew in KPI view', value: operations.crew },
      { metric: 'Branches with sales', value: salesByBranchRows.length },
      { metric: 'Income (P&L)', value: formatAccounting(incomeTotal) },
      { metric: 'Expenses (P&L)', value: formatAccounting(expenseTotal) },
      { metric: 'Net', value: formatAccounting(netTotal) },
    ],
    [operations, salesByBranchRows.length, showComplaints, incomeTotal, expenseTotal, netTotal],
  )

  const retentionColumns = useMemo(
    () => [
      { key: 'full_name', label: 'Customer' },
      { key: 'phone', label: 'Phone' },
      { key: 'paid_sales', label: 'Paid sales' },
      { key: 'total_spent_minor', label: 'Total spent', value: (r) => formatAccounting(r.total_spent_minor) },
      { key: 'first_paid_at', label: 'First paid', value: (r) => (r.first_paid_at ? new Date(r.first_paid_at).toLocaleDateString() : '—') },
      { key: 'last_paid_at', label: 'Last paid', value: (r) => (r.last_paid_at ? new Date(r.last_paid_at).toLocaleDateString() : '—') },
    ],
    [],
  )

  const shiftCloseColumns = useMemo(
    () => [
      { key: 'business_date', label: 'Date' },
      { key: 'branch', label: 'Branch' },
      { key: 'status', label: 'Status' },
      {
        key: 'square_sales_minor',
        label: 'Total sales (submitted)',
        value: (r) => formatAccounting(r.submitted?.total_sales_minor ?? r.submitted?.square_sales_minor ?? 0),
      },
      {
        key: 'total_gcash_minor',
        label: 'GCash (submitted)',
        value: (r) => formatAccounting(r.submitted?.total_gcash_minor ?? 0),
      },
      {
        key: 'credit_card_minor',
        label: 'Credit card (submitted)',
        value: (r) => formatAccounting(r.submitted?.credit_card_minor ?? 0),
      },
      {
        key: 'total_expenses_minor',
        label: 'Expenses (submitted)',
        value: (r) => formatAccounting(r.submitted?.total_expenses_minor ?? 0),
      },
      {
        key: 'ca_collected_minor',
        label: 'CA collected (submitted)',
        value: (r) => formatAccounting(r.submitted?.ca_collected_minor ?? 0),
      },
      {
        key: 'total_cash_left_minor',
        label: 'Cash left (submitted)',
        value: (r) => formatAccounting(r.submitted?.total_cash_left_minor ?? 0),
      },
    ],
    [],
  )

  const topItemColumns = useMemo(
    () => [
      { key: 'name', label: 'Item' },
      { key: 'count', label: 'Count' },
      { key: 'grossMinor', label: 'Gross', value: (r) => formatAccounting(r.grossMinor) },
    ],
    [],
  )

  // Count and average use the same definition as Sales, the Daily Sheet and POS Today:
  // paid sales only, average = net ÷ paid sales. (rollupSales alone counts refunded tickets and averages gross.)
  const sales = useMemo(() => ({ ...rollupSales(saleRows), ...pickCountAvg(summarizeSheetSales(saleRows)) }), [saleRows])
  const priorSales = useMemo(() => ({ ...rollupSales(priorSaleRows), ...pickCountAvg(summarizeSheetSales(priorSaleRows)) }), [priorSaleRows])
  const payTypes = useMemo(() => paymentTypes(sales), [sales])
  const showYearChart = salesWindow?.preset === 'year'
  const monthSeries = useMemo(
    () => (showYearChart ? grossByMonth(saleRows, priorSaleRows, salesWindow.now) : []),
    [showYearChart, saleRows, priorSaleRows, salesWindow],
  )

  const subtitle = formatFinanceWindow(range.start, range.end)

  if (loading) return <FinanceTabSkeleton metrics={6} lines={4} />

  return (
    <div className="finance-dash flex flex-col gap-5">
      <SalesPeriodBar
        period={period}
        onPeriodChange={onPeriodChange}
        salesWindow={salesWindow}
        branchName={branchName}
      />
      <FinancePanel title="Sales summary" description="Paid POS sales. Refunds and discounts are shown separately; gross includes discounts given.">
        <FinanceMetricStrip label="Sales summary">
          <FinanceMetricCell
            label="Gross sales"
            value={formatAccounting(sales.grossMinor)}
            hint={<DeltaChip pct={vsPrior(sales.grossMinor, priorSales.grossMinor)} />}
          />
          <FinanceMetricCell
            label="Sales"
            value={sales.count.toLocaleString('en-PH')}
            hint={<DeltaChip pct={vsPrior(sales.count, priorSales.count)} />}
          />
          <FinanceMetricCell
            label="Average sale"
            value={formatAccounting(sales.avgMinor)}
            hint={<DeltaChip pct={vsPrior(sales.avgMinor, priorSales.avgMinor)} />}
          />
          <FinanceMetricCell
            label="Net sales"
            value={formatAccounting(sales.netMinor)}
            hint={<DeltaChip pct={vsPrior(sales.netMinor, priorSales.netMinor)} />}
          />
          <FinanceMetricCell
            label="Returns & refunds"
            value={formatAccounting(sales.refundsMinor)}
            hint={sales.refundsMinor ? <DeltaChip pct={vsPrior(sales.refundsMinor, priorSales.refundsMinor)} /> : 'No refund flow in POS yet'}
            tone="muted"
          />
          <FinanceMetricCell
            label="Discounts & comps"
            value={formatAccounting(sales.discountsMinor)}
            hint={<DeltaChip pct={vsPrior(sales.discountsMinor, priorSales.discountsMinor)} />}
            tone="muted"
          />
        </FinanceMetricStrip>
      </FinancePanel>

      {showYearChart ? (
        <FinancePanel title="Gross sales by month" description="This year compared with the same months last year" bodyClassName="finance-chart-tall">
          {sales.grossMinor > 0 || priorSales.grossMinor > 0 ? (
            <ChartContainer config={monthConfig} className="h-full w-full aspect-auto">
              <BarChart accessibilityLayer data={monthSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={pesoTick} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(value, name) => (
                        <span className="tabular-nums font-medium">
                          {formatAccounting(Math.round(Number(value) * 100))}
                          <span className="text-muted-foreground font-normal"> {monthConfig[name]?.label || name}</span>
                        </span>
                      )}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="prior" fill="var(--color-prior)" radius={[2, 2, 0, 0]} maxBarSize={22} />
                <Bar dataKey="current" fill="var(--color-current)" radius={[2, 2, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ChartContainer>
          ) : (
            <FinanceEmpty title="No sales this year yet" body="Paid POS tickets fill each month as they close." />
          )}
        </FinancePanel>
      ) : null}

      <div className="finance-dash-split">
        <ReportSection
          icon={<Trophy aria-hidden />}
          title="Top items"
          description={sellersLoading ? 'Loading paid line items…' : `By gross from paid sales · ${subtitle}`}
          onCsv={() => downloadCsv(topItemRows, topItemColumns, `hakum-top-items-${range.start}-to-${range.end}.csv`)}
        >
          {sellersLoading ? (
            <FinanceEmpty title="Loading top items" />
          ) : (
            <TopItemsTable items={topItemRows} />
          )}
        </ReportSection>

        <FinancePanel title="Sales by payment type" description="Paid tickets only. No card or wallet fees are recorded.">
          <PaymentTypesList types={payTypes} collectedMinor={sales.collectedMinor} />
        </FinancePanel>
      </div>

      <p className="text-xs text-muted-foreground" data-testid="finance-reports-provenance">
        Export proof: sales &amp; P&amp;L from paid POS / paid-posted expenses · shift closes = accepted/locked
        attestation only (not crew pay). Window {formatFinanceWindow(range?.start, range?.end)}.
      </p>
      <FinanceMetricStrip label="Report snapshot">
        <FinanceMetricCell label="Income" value={formatAccounting(incomeTotal)} hint={subtitle} tone="ink" />
        <FinanceMetricCell label="Expenses" value={formatAccounting(expenseTotal)} hint="P&L / paid bills" tone="muted" />
        <FinanceMetricCell
          label={netTotal >= 0 ? 'Net profit' : 'Net loss'}
          value={formatAccounting(netTotal)}
          tone={netTotal >= 0 ? 'up' : 'down'}
        />
        <FinanceMetricCell label="Bookings done" value={String(operations.bookings)} tone="ink" />
        <FinanceMetricCell label="Shift closes" value={String(shiftCloses.length)} hint="Accepted / locked" tone="muted" />
        <FinanceMetricCell label="Customers" value={String(retentionSummary.total)} hint={`${retentionSummary.loyal} loyal`} tone="up" />
      </FinanceMetricStrip>

      <ReportSection
        icon={<ClipboardCheck aria-hidden />}
        title="Shift close attestation"
        description={`${shiftCloses.length} accepted/locked closes · read-only · does not rewrite POS sales`}
        onCsv={() => downloadCsv(shiftCloses, shiftCloseColumns, `hakum-shift-close-${range.start}-to-${range.end}.csv`)}
      >
        <div className="finance-table-wrap">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total sales</TableHead>
                <TableHead className="text-right">GCash</TableHead>
                <TableHead className="text-right">Card</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">CA collected</TableHead>
                <TableHead className="text-right">Cash left</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shiftCloses.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.business_date}</TableCell>
                  <TableCell>{r.branch}</TableCell>
                  <TableCell><Badge variant="secondary">{r.status}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAccounting(r.submitted?.total_sales_minor ?? r.submitted?.square_sales_minor ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.submitted?.total_gcash_minor ?? 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.submitted?.credit_card_minor ?? 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.submitted?.total_expenses_minor ?? 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.submitted?.ca_collected_minor ?? 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.submitted?.total_cash_left_minor ?? 0)}</TableCell>
                </TableRow>
              ))}
              {!shiftCloses.length && (
                <TableRow>
                  <TableCell colSpan={9} className="text-muted-foreground">
                    No accepted or locked shift closes in this window.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </ReportSection>

      <ReportSection
        icon={<ShoppingCart aria-hidden />}
        title="Sales report"
        description={`${salesByDayRows.length} days · ${formatAccounting(salesTotal)} in paid sales`}
        onCsv={() => downloadCsv(salesByDayRows, salesColumns, `hakum-sales-report-${range.start}-to-${range.end}.csv`)}
      >
        <div className="finance-table-wrap">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Cash</TableHead>
                <TableHead className="text-right">GCash</TableHead>
                <TableHead className="text-right">Card</TableHead>
                <TableHead className="text-right">Paid</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {salesByDayRows.slice(0, 14).map((r) => (
                <TableRow key={r.sale_date}>
                  <TableCell className="font-medium">{r.sale_date}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.total_sales_minor)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.cash_minor)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.gcash_minor)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.card_minor)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.paid_count}</TableCell>
                </TableRow>
              ))}
              {!salesByDayRows.length && (
                <TableRow><TableCell colSpan={6} className="text-muted-foreground">No sales in this window.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </ReportSection>

      <ReportSection
        icon={<Wrench aria-hidden />}
        title="Operations report"
        description={showComplaints
          ? `${operations.bookings} completed bookings · ${operations.complaints} complaints`
          : `${operations.bookings} completed bookings`}
        onCsv={() => downloadCsv(operationsRows, operationsColumns, `hakum-operations-report-${range.start}-to-${range.end}.csv`)}
      >
        <FinanceMetricStrip label="Operations">
          <FinanceMetricCell label="Completed bookings" value={String(operations.bookings)} tone="ink" />
          {showComplaints ? (
            <FinanceMetricCell label="Complaints" value={String(operations.complaints)} tone="muted" />
          ) : null}
          <FinanceMetricCell label="Crew in KPI (current roster)" value={String(operations.crew)} tone="ink" />
          <FinanceMetricCell label="Branches with sales" value={String(salesByBranchRows.length)} tone="muted" />
        </FinanceMetricStrip>
      </ReportSection>

      <ReportSection
        icon={<Users aria-hidden />}
        title="Customer retention"
        description={`${retentionSummary.total} customers with last paid in this window · ${retentionSummary.fresh} new · ${retentionSummary.loyal} loyal`}
        onCsv={() => downloadCsv(retention, retentionColumns, `hakum-retention-report-${range.start}-to-${range.end}.csv`)}
      >
        <FinanceMetricStrip label="Retention">
          <FinanceMetricCell label="New (1 visit)" value={String(retentionSummary.fresh)} tone="ink" />
          <FinanceMetricCell label="Returning (2-4)" value={String(retentionSummary.returning)} tone="muted" />
          <FinanceMetricCell label="Loyal (5+)" value={String(retentionSummary.loyal)} tone="up" />
          <FinanceMetricCell label="Total customers" value={String(retentionSummary.total)} tone="ink" />
        </FinanceMetricStrip>
        <div className="finance-table-wrap">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Paid sales</TableHead>
                <TableHead className="text-right">Total spent</TableHead>
                <TableHead>Last paid</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {retention.slice(0, 14).map((r) => (
                <TableRow key={r.customer_id}>
                  <TableCell className="font-medium">{r.full_name || '—'}</TableCell>
                  <TableCell>{r.paid_sales}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatAccounting(r.total_spent_minor)}</TableCell>
                  <TableCell>{r.last_paid_at ? new Date(r.last_paid_at).toLocaleDateString() : '—'}</TableCell>
                </TableRow>
              ))}
              {!retention.length && (
                <TableRow><TableCell colSpan={4} className="text-muted-foreground">No customers last paid in this window.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </ReportSection>
    </div>
  )
}

const pickCountAvg = ({ count, avgMinor }) => ({ count, avgMinor })

function ReportSection({ icon, title, description, onCsv, children }) {
  return (
    <FinancePanel
      title={
        <span className="inline-flex items-center gap-2">
          <span className="finance-kpi-icon" aria-hidden>
            {icon}
          </span>
          {title}
        </span>
      }
      description={description}
      actions={
        <Button type="button" variant="outline" className="min-h-10 cursor-pointer" onClick={onCsv}>
          <Download data-icon="inline-start" />
          CSV
        </Button>
      }
    >
      {children}
    </FinancePanel>
  )
}
