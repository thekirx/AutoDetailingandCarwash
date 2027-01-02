import { internalRoleLabel } from '../auth/internalRoles.js'

/**
 * D-146: who did it, in words. The person's name and role when the staff list knows them,
 * the role alone when it does not (never the raw id), and System when there is no actor.
 * @param {{actor_id?: string, actor_role?: string}} row
 * @param {Map<string, string>} [names] actor id to full name
 */
export function auditActorLabel(row = {}, names = new Map()) {
  const role = row.actor_role ? internalRoleLabel(row.actor_role) : ''
  const name = row.actor_id ? names.get(row.actor_id) : ''
  if (name && role) return `${name} · ${role}`
  if (name) return name
  return role || 'System'
}

/** Human-readable audit detail from summary + meta (Part 8). */

function peso(minor) {
  const n = Number(minor)
  if (!Number.isFinite(n)) return null
  return `₱${(n / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * Prefer stored summary; enrich when meta has known keys.
 * Examples: deleted vehicle plate, deducted sales amount.
 */
export function formatAuditDetail(row = {}) {
  const summary = String(row.summary || '').trim()
  const meta = row.meta && typeof row.meta === 'object' ? row.meta : {}
  const action = String(row.action || '')
  const entity = String(row.entity_type || '')

  if (meta.plate || meta.vehicle_plate) {
    const plate = meta.plate || meta.vehicle_plate
    if (/delete|archiv/i.test(action) || /delete|archiv/i.test(summary)) {
      return summary.includes(plate) ? summary : `Deleted vehicle ${plate}${summary ? ` — ${summary}` : ''}`
    }
  }

  if (meta.amount_minor != null || meta.total_minor != null || meta.deducted_minor != null) {
    const label = peso(meta.deducted_minor ?? meta.amount_minor ?? meta.total_minor)
    if (label && (/deduct|void|adjust|sale/i.test(action) || /deduct|void|sales/i.test(summary))) {
      return summary.includes('₱') ? summary : `Deducted sales ${label}${summary ? ` — ${summary}` : ''}`
    }
  }

  if (meta.expense_title && /expense/i.test(entity + action)) {
    return summary || `${action} expense “${meta.expense_title}”`
  }

  if (action === 'pos.sale' || entity === 'sale') {
    const label = peso(meta.total_minor)
    if (label && !summary.includes('₱')) return `${summary || 'POS sale'} · ${label}`
  }

  if (summary) return summary
  return `${action || 'event'} on ${entity ? auditEntityLabel(entity) : 'record'}${row.entity_id ? ` (${row.entity_id})` : ''}`
}

// What the Audit screen calls each kind of record. Anything not listed is turned into words (D-085, K15).
const ENTITY_WORDS = {
  staff_attendance: 'Crew attendance',
  daily_sheets: 'Daily Sheet',
  finance_quotes: 'Finance quote',
}

export function auditEntityLabel(entityType) {
  const raw = String(entityType ?? '').trim()
  if (!raw) return '—'
  if (ENTITY_WORDS[raw]) return ENTITY_WORDS[raw]
  const words = raw.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const SHORT = 120

function changeValue(value, key) {
  if (value === null || value === undefined || value === '') return 'empty'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (key.endsWith('_minor') && Number.isFinite(Number(value))) return peso(value)
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.length > SHORT ? `${text.slice(0, SHORT)}…` : text
}

function changeField(key) {
  const words = key.replace(/_minor$/, '').replace(/_/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * B-016 (AD-38): what a change did, as "field: from to" rows. Reads the record the database trigger writes
 * (`meta.changed`, `meta.old`, `meta.new`). A new record has nothing before, a deleted one nothing after.
 * Returns [] when the event carries no such record, so the caller can fall back to the summary.
 * @param {{meta?: unknown}} row
 * @returns {{key: string, field: string, from: string, to: string}[]}
 */
export function auditChanges(row = {}) {
  const meta = row.meta && typeof row.meta === 'object' ? row.meta : null
  if (!meta || !Array.isArray(meta.changed)) return []
  const before = meta.old && typeof meta.old === 'object' ? meta.old : null
  const after = meta.new && typeof meta.new === 'object' ? meta.new : null
  return meta.changed
    .filter((k) => typeof k === 'string' && k)
    .map((key) => ({
      key,
      field: changeField(key),
      from: before ? changeValue(before[key], key) : 'nothing',
      to: after ? changeValue(after[key], key) : 'nothing',
    }))
}
