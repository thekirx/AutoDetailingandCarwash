import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { canAccessAudit } from '@/auth/permissions'
import { listAuditActorNames, listAuditLogs } from '@/lib/audit'
import { auditActorLabel, auditChanges, auditEntityLabel, formatAuditDetail } from '@/lib/auditDetail'
import { downloadCsv } from '@/lib/financeData'
import OpsPageShell from '@/components/ops/OpsPageShell'
import FilterBar from '@/components/ops/FilterBar'
import DataTable from '@/components/ops/DataTable'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'

const PAGE = 100

function formatWhen(iso) {
  try {
    return new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
  } catch {
    return iso
  }
}

export default function AuditLogPage({ embedded = false } = {}) {
  const { profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [rows, setRows] = useState([])
  const [actorNames, setActorNames] = useState(() => new Map())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [q, setQ] = useState(() => searchParams.get('q') || '')
  const [actionFilter, setActionFilter] = useState('all')
  // B-016: a record's "See changes" button opens this page on one record (?entity=…&id=…).
  const [entityFilter, setEntityFilter] = useState(() => searchParams.get('entity') || 'all')
  const [recordId, setRecordId] = useState(() => searchParams.get('id') || '')
  const [debouncedQ, setDebouncedQ] = useState(() => searchParams.get('q') || '')
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [known, setKnown] = useState({ actions: [], entities: [] })
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [detailRow, setDetailRow] = useState(null)

  const handleSearchChange = useCallback((value) => {
    setQ(value)
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (String(value || '').trim()) next.set('q', value)
      else next.delete('q')
      return next
    }, { replace: true })
  }, [setSearchParams])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 350)
    return () => clearTimeout(t)
  }, [q])

  const filters = useMemo(
    () => ({ action: actionFilter, entity: entityFilter, entityId: recordId, from: fromDate, to: toDate, search: debouncedQ }),
    [actionFilter, entityFilter, recordId, fromDate, toDate, debouncedQ],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const logs = await listAuditLogs({ limit: PAGE, ...filters })
      setRows(logs)
      setHasMore(logs.length === PAGE)
      setKnown((k) => ({
        actions: [...new Set([...k.actions, ...logs.map((r) => r.action).filter(Boolean)])].sort(),
        entities: [...new Set([...k.entities, ...logs.map((r) => r.entity_type).filter(Boolean)])].sort(),
      }))
      setActorNames(await listAuditActorNames(logs.map((r) => r.actor_id)))
    } catch (err) {
      const msg = err.message || 'Unable to load audit log. Apply the audit migration if this is new.'
      setLoadError(msg)
      toast.error(msg)
      setRows([])
      setHasMore(false)
    } finally {
      setLoading(false)
    }
  }, [filters])

  async function loadMore() {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    try {
      const more = await listAuditLogs({ limit: PAGE, offset: rows.length, ...filters })
      setRows((prev) => [...prev, ...more])
      setHasMore(more.length === PAGE)
      setKnown((k) => ({
        actions: [...new Set([...k.actions, ...more.map((r) => r.action).filter(Boolean)])].sort(),
        entities: [...new Set([...k.entities, ...more.map((r) => r.entity_type).filter(Boolean)])].sort(),
      }))
      const fresh = more.map((r) => r.actor_id).filter((id) => id && !actorNames.has(id))
      if (fresh.length) {
        const names = await listAuditActorNames(fresh)
        setActorNames((prev) => new Map([...prev, ...names]))
      }
    } catch (err) {
      toast.error(err.message || 'Could not load more events.')
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    if (canAccessAudit(profile)) load()
  }, [load, profile])

  const actionOptions = useMemo(
    () => [...new Set([...known.actions, ...(actionFilter !== 'all' ? [actionFilter] : [])])].sort(),
    [known.actions, actionFilter],
  )
  const entityOptions = useMemo(
    () => [...new Set([...known.entities, ...(entityFilter !== 'all' ? [entityFilter] : [])])].sort(),
    [known.entities, entityFilter],
  )

  // The server has already applied every filter, so what was loaded is what is shown.
  const filtered = rows

  if (!canAccessAudit(profile)) return <Navigate to="/operations/access-denied" replace />

  const hasFilters = Boolean(q.trim() || actionFilter !== 'all' || entityFilter !== 'all' || recordId || fromDate || toDate)

  const columns = [
    { id: 'when', header: 'When', accessorKey: 'created_at', sortable: true, cell: (row) => formatWhen(row.created_at), className: 'whitespace-nowrap text-xs text-muted-foreground' },
    { id: 'actor', header: 'Actor', accessorKey: 'actor_role', sortable: true, cell: (row) => auditActorLabel(row, actorNames) },
    { id: 'action', header: 'Action', accessorKey: 'action', sortable: true, className: 'font-medium' },
    {
      id: 'entity',
      header: 'Entity',
      accessorKey: 'entity_type',
      cell: (row) => (
        <div>
          <div>{auditEntityLabel(row.entity_type)}</div>
          <div className="text-xs text-muted-foreground">{row.entity_id || '—'}</div>
        </div>
      ),
    },
    {
      id: 'summary',
      header: 'Summary',
      cell: (row) => (
        <button
          type="button"
          className="text-left underline-offset-2 hover:underline"
          onClick={() => setDetailRow(row)}
        >
          {formatAuditDetail(row)}
        </button>
      ),
      className: 'max-w-md text-sm',
      hideOnMobile: false,
    },
  ]

  function exportCsv() {
    downloadCsv(
      filtered,
      [
        { key: 'created_at', label: 'When' },
        { key: 'actor', label: 'Actor', value: (r) => auditActorLabel(r, actorNames) },
        { key: 'actor_role', label: 'Actor role' },
        { key: 'actor_id', label: 'Actor ID' },
        { key: 'action', label: 'Action' },
        { key: 'entity_type', label: 'Entity type' },
        { key: 'entity_id', label: 'Entity ID' },
        { key: 'summary', label: 'Summary', value: (r) => formatAuditDetail(r) },
      ],
      `hakum-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  const inner = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <FilterBar
            search={q}
            onSearchChange={handleSearchChange}
            searchPlaceholder="Search actions, actors, entities…"
            onClear={() => handleSearchChange('')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11 shrink-0" onClick={exportCsv} disabled={!filtered.length}>
            <Download className="mr-1.5 size-4" aria-hidden />
            CSV
          </Button>
          {embedded ? (
            <Button variant="outline" className="min-h-11 shrink-0" onClick={load} disabled={loading}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="audit-action" className="text-xs">Action</Label>
          <Select
            value={actionFilter}
            onValueChange={setActionFilter}
            items={[{ value: 'all', label: 'All actions' }, ...actionOptions.map((x) => ({ value: x, label: x }))]}
          >
            <SelectTrigger id="audit-action" className="min-h-10">
              <SelectValue placeholder="All actions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All actions</SelectItem>
              {actionOptions.map((a) => (
                <SelectItem key={a} value={a}>{a}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="audit-entity" className="text-xs">Entity</Label>
          <Select
            value={entityFilter}
            onValueChange={setEntityFilter}
            items={[{ value: 'all', label: 'All entities' }, ...entityOptions.map((x) => ({ value: x, label: auditEntityLabel(x) }))]}
          >
            <SelectTrigger id="audit-entity" className="min-h-10">
              <SelectValue placeholder="All entities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All entities</SelectItem>
              {entityOptions.map((ent) => (
                <SelectItem key={ent} value={ent}>{auditEntityLabel(ent)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="audit-from" className="text-xs">From date</Label>
          <Input id="audit-from" type="date" className="min-h-10" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="audit-to" className="text-xs">To date</Label>
          <Input id="audit-to" type="date" className="min-h-10" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </div>

      {recordId ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm">
          <span>Showing changes to one {auditEntityLabel(entityFilter).toLowerCase()} record.</span>
          <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => { setRecordId(''); setEntityFilter('all') }}>
            Show all changes
          </Button>
        </div>
      ) : null}

      {hasFilters ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Showing {filtered.length} event{filtered.length === 1 ? '' : 's'}{hasMore ? ' so far' : ''}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              handleSearchChange('')
              setActionFilter('all')
              setEntityFilter('all')
              setRecordId('')
              setFromDate('')
              setToDate('')
            }}
          >
            Reset filters
          </Button>
        </div>
      ) : null}

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{loadError}</span>
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={load} disabled={loading}>
            Retry
          </Button>
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        searchKeys={false}
        emptyTitle="No audit events"
        emptyDescription="Create or edit a branch, person, or service to start the trail."
        getRowId={(row) => row.id}
      />

      {hasMore && !loading ? (
        <div className="flex justify-center">
          <Button type="button" variant="outline" className="min-h-11" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      ) : null}

      <Dialog open={Boolean(detailRow)} onOpenChange={(open) => !open && setDetailRow(null)}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{detailRow?.action || 'Audit event'}</DialogTitle>
            <DialogDescription>
              {detailRow ? `${formatWhen(detailRow.created_at)} · ${auditActorLabel(detailRow, actorNames)}` : ''}
            </DialogDescription>
          </DialogHeader>
          {detailRow ? (
            <div className="space-y-3 text-sm">
              <p><strong>Entity:</strong> {auditEntityLabel(detailRow.entity_type)} {detailRow.entity_id ? `(${detailRow.entity_id})` : ''}</p>
              <p><strong>Summary:</strong> {formatAuditDetail(detailRow)}</p>
              {detailRow.actor_id ? <p className="text-xs text-muted-foreground">Actor ID: <code>{detailRow.actor_id}</code></p> : null}
              {auditChanges(detailRow).length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What changed</p>
                  <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                    {auditChanges(detailRow).map((c) => (
                      <li key={c.key} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3 py-2">
                        <span className="font-medium">{c.field}</span>
                        <span className="text-muted-foreground line-through decoration-muted-foreground/40">{c.from}</span>
                        <span aria-hidden>→</span>
                        <span className="font-medium">{c.to}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <details>
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted-foreground">Raw data</summary>
                <pre className="mt-1 max-h-60 overflow-auto rounded-lg border border-border bg-muted/30 p-3 text-xs">
                  {JSON.stringify(detailRow.meta || {}, null, 2)}
                </pre>
              </details>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )

  if (embedded) return inner

  return (
    <OpsPageShell
      className="hakum-audit"
      eyebrow="Governance"
      title="Audit log"
      breadcrumbs={[{ label: 'Ops', to: '/operations/audit' }, { label: 'Audit' }]}
      description="Super Admin and Admin actions on people, branches, services, and related ops mutations."
      actions={
        <Button variant="outline" className="min-h-11" onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      }
    >
      {inner}
    </OpsPageShell>
  )
}
