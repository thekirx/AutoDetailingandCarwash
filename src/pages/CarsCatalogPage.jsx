import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import ConfirmDialog from '@/components/ops/ConfirmDialog'
import { useAuth } from '@/auth/AuthProvider'
import { isOwnerLevel } from '@/auth/permissions'
import OpsPageShell from '@/components/ops/OpsPageShell'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { clearVehicleCatalogCache } from '@/components/VehicleMakeModelFields'
import { writeAudit } from '@/lib/audit'
import { inferPhPricingSize } from '@/lib/phVehicleSizes'
import { PRICING_SIZES } from '@/lib/servicePricing'
import { supabase } from '@/lib/supabase'
import { checkedWrite } from '@/lib/checkedWrite'

const emptyForm = { make: '', model: '', size_slug: 'medium' }

function sizeLabel(slug) {
  return PRICING_SIZES.find((s) => s.slug === slug)?.label || slug || 'Medium'
}

function SizeSelect({ id, value, onChange }) {
  return (
    <select
      id={id}
      value={value || 'medium'}
      onChange={(e) => onChange(e.target.value)}
      className="flex min-h-11 min-w-[9rem] rounded-md border border-input bg-transparent px-3 text-base md:text-sm"
    >
      {PRICING_SIZES.map((sz) => (
        <option key={sz.slug} value={sz.slug}>
          {sz.label}
        </option>
      ))}
    </select>
  )
}

export default function CarsCatalogPage({ embedded = false } = {}) {
  const { profile } = useAuth()
  const [rows, setRows] = useState([])
  const [addForm, setAddForm] = useState(emptyForm)
  const [addOpen, setAddOpen] = useState(false)
  const [editForm, setEditForm] = useState(emptyForm)
  const [editSizeManual, setEditSizeManual] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('all')
  const [sizeFilter, setSizeFilter] = useState('all')

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('vehicle_catalog')
      .select('id, make, model, size_slug, is_active, sort_order, updated_at')
      .order('make')
      .order('model')
    if (error) toast.error(error.message)
    else setRows(data || [])
  }, [])

  useEffect(() => {
    if (isOwnerLevel(profile, 'services_merch')) load()
  }, [load, profile])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (activeFilter === 'active' && !row.is_active) return false
      if (activeFilter === 'hidden' && row.is_active) return false
      if (sizeFilter !== 'all' && (row.size_slug || 'medium') !== sizeFilter) return false
      if (!q) return true
      return `${row.make} ${row.model}`.toLowerCase().includes(q)
    })
  }, [rows, search, activeFilter, sizeFilter])

  if (!isOwnerLevel(profile, 'services_merch')) {
    return embedded ? null : <Navigate to="/operations/access-denied" replace />
  }

  function openEdit(row) {
    setEditing(row)
    setEditSizeManual(false)
    setEditForm({
      make: row.make,
      model: row.model,
      size_slug: row.size_slug || inferPhPricingSize(row.make, row.model),
    })
  }

  function closeEdit() {
    setEditing(null)
    setEditSizeManual(false)
    setEditForm(emptyForm)
  }

  async function addRow(e) {
    e.preventDefault()
    const make = addForm.make.trim()
    const model = addForm.model.trim()
    if (!make || !model) return
    const size_slug = addForm.size_slug || inferPhPricingSize(make, model)
    setSaving(true)
    const { data, error } = await supabase
      .from('vehicle_catalog')
      .insert({ make, model, size_slug, is_active: true, sort_order: 0 })
      .select('id')
      .single()
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    await writeAudit({
      action: 'create',
      entityType: 'vehicle_catalog',
      entityId: data.id,
      summary: `Added master car ${make} ${model} (${sizeLabel(size_slug)})`,
      meta: { make, model, size_slug },
    })
    clearVehicleCatalogCache()
    toast.success('Added')
    setAddForm(emptyForm)
    setAddOpen(false)
    load()
  }

  async function saveEdit(e) {
    e.preventDefault()
    if (!editing) return
    const make = editForm.make.trim()
    const model = editForm.model.trim()
    if (!make || !model) return
    const size_slug = editForm.size_slug || inferPhPricingSize(make, model)
    setSaving(true)
    const { error } = await supabase
      .from('vehicle_catalog')
      .update({ make, model, size_slug, updated_at: new Date().toISOString() })
      .eq('id', editing.id)
      .select('id')
      .single()
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    await writeAudit({
      action: 'update',
      entityType: 'vehicle_catalog',
      entityId: editing.id,
      summary: `Updated master car to ${make} ${model} (${sizeLabel(size_slug)})`,
      meta: { make, model, size_slug, previous: { make: editing.make, model: editing.model, size_slug: editing.size_slug } },
    })
    clearVehicleCatalogCache()
    toast.success('Saved')
    closeEdit()
    load()
  }

  async function toggleActive(row) {
    const { error } = await supabase
      .from('vehicle_catalog')
      .update({ is_active: !row.is_active, updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .select('id')
      .single()
    if (error) toast.error(error.message)
    else {
      await writeAudit({
        action: row.is_active ? 'deactivate' : 'activate',
        entityType: 'vehicle_catalog',
        entityId: row.id,
        summary: `${row.is_active ? 'Hid' : 'Showed'} master car ${row.make} ${row.model}`,
        meta: { make: row.make, model: row.model },
      })
      clearVehicleCatalogCache()
      load()
    }
  }

  async function performRemoveRow(row) {
    if (!row) return
    setSaving(true)
    const { error } = await checkedWrite(supabase.from('vehicle_catalog').delete().eq('id', row.id))
    setSaving(false)
    setDeleteTarget(null)
    if (error) toast.error(error.message)
    else {
      await writeAudit({
        action: 'delete',
        entityType: 'vehicle_catalog',
        entityId: row.id,
        summary: `Deleted master car ${row.make} ${row.model}`,
        meta: { make: row.make, model: row.model },
      })
      clearVehicleCatalogCache()
      toast.success('Deleted')
      if (editing?.id === row.id) closeEdit()
      load()
    }
  }

  function removeRow(row) {
    setDeleteTarget(row)
  }

  const inner = (
    <div className="flex flex-col gap-4">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Master vehicle makes &amp; models for the Team Lead queue picker and auto-pricing (Small–XL).
          </p>
          <Button type="button" className="min-h-11" onClick={() => setAddOpen(true)}>
            <Plus size={16} className="mr-1.5" aria-hidden />
            Add make / model
          </Button>
        </div>
      ) : null}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add make / model</DialogTitle>
            <DialogDescription>
              Size chart: Small = sedans/hatchbacks · Medium = crossovers · Large = SUVs/vans · Extra Large = full-size.
              Seeds pricing for services, packages, and detailing; change if this shop prices the car differently.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={addRow} className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="add-make">Make</Label>
              <Input
                id="add-make"
                className="min-h-11"
                required
                value={addForm.make}
                onChange={(e) => {
                  const make = e.target.value
                  setAddForm({ ...addForm, make, size_slug: inferPhPricingSize(make, addForm.model) })
                }}
                placeholder="Toyota"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="add-model">Model</Label>
              <Input
                id="add-model"
                className="min-h-11"
                required
                value={addForm.model}
                onChange={(e) => {
                  const model = e.target.value
                  setAddForm({ ...addForm, model, size_slug: inferPhPricingSize(addForm.make, model) })
                }}
                placeholder="Vios"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="add-size">Size</Label>
              <SizeSelect id="add-size" value={addForm.size_slug} onChange={(size_slug) => setAddForm({ ...addForm, size_slug })} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={saving}>
                {saving && !editing ? 'Saving…' : 'Add'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle>
            {filtered.length} of {rows.length} entries
          </CardTitle>
          <CardDescription>Search and filter the master list. Active models appear in the TL picker immediately with this size.</CardDescription>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="cars-search">Search</Label>
              <Input
                id="cars-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Make or model…"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="cars-size">Size</Label>
              <select
                id="cars-size"
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                className="flex min-h-11 min-w-[8rem] rounded-md border border-input bg-transparent px-3 text-base md:text-sm"
              >
                <option value="all">All</option>
                {PRICING_SIZES.map((sz) => (
                  <option key={sz.slug} value={sz.slug}>
                    {sz.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="cars-active">Visibility</Label>
              <select
                id="cars-active"
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value)}
                className="flex min-h-11 min-w-[8rem] rounded-md border border-input bg-transparent px-3 text-base md:text-sm"
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="hidden">Hidden</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Make</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Active</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.make}</TableCell>
                  <TableCell>{row.model}</TableCell>
                  <TableCell>{sizeLabel(row.size_slug)}</TableCell>
                  <TableCell>{row.is_active ? 'Yes' : 'Hidden'}</TableCell>
                  <TableCell className="flex flex-wrap gap-1">
                    <Button size="sm" variant="secondary" onClick={() => openEdit(row)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => toggleActive(row)}>
                      {row.is_active ? 'Hide' : 'Show'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => removeRow(row)}>
                      Delete
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!filtered.length && (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">
                    {rows.length ? 'No entries match this search/filter.' : 'Catalog empty — add a make and model above.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && closeEdit()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit make / model</DialogTitle>
            <DialogDescription>
              Update the catalog entry used on the floor picker.
              {editing ? ` Currently ${editing.make} ${editing.model}.` : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveEdit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-make">Make</Label>
              <Input
                id="edit-make"
                required
                value={editForm.make}
                onChange={(e) => {
                  const make = e.target.value
                  setEditForm((prev) => ({
                    ...prev,
                    make,
                    size_slug: editSizeManual ? prev.size_slug : inferPhPricingSize(make, prev.model),
                  }))
                }}
                placeholder="Toyota"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-model">Model</Label>
              <Input
                id="edit-model"
                required
                value={editForm.model}
                onChange={(e) => {
                  const model = e.target.value
                  setEditForm((prev) => ({
                    ...prev,
                    model,
                    size_slug: editSizeManual ? prev.size_slug : inferPhPricingSize(prev.make, model),
                  }))
                }}
                placeholder="Vios"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-size">Size</Label>
              <SizeSelect
                id="edit-size"
                value={editForm.size_slug}
                onChange={(size_slug) => {
                  setEditSizeManual(true)
                  setEditForm((prev) => ({ ...prev, size_slug }))
                }}
              />
              <p className="text-xs text-muted-foreground">Auto-fills from the PH chart unless you choose a custom size above.</p>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={closeEdit}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !saving) setDeleteTarget(null)
        }}
        title={`Delete ${deleteTarget ? `${deleteTarget.make} ${deleteTarget.model}` : 'vehicle'}?`}
        description="Removes this model from the Team Lead queue picker."
        confirmLabel={saving ? 'Deleting…' : 'Delete'}
        pending={saving}
        onConfirm={() => performRemoveRow(deleteTarget)}
      />
    </div>
  )

  if (embedded) return inner

  return (
    <OpsPageShell
      className="hakum-cars"
      eyebrow="Masterlist"
      title="Cars catalog"
      description="Super Admin CRUD for the TL queue picker. Each make/model has a bay size (Small–XL) so bookings and packages auto-price; staff can override on the ticket."
      actions={
        <Button type="button" className="min-h-11" onClick={() => setAddOpen(true)}>
          <Plus size={16} className="mr-1.5" aria-hidden />
          Add make / model
        </Button>
      }
    >
      {inner}
    </OpsPageShell>
  )
}
