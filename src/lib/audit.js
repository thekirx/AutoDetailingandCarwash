import { supabase } from './supabase'
import { applyAuditFilters } from './auditQuery'

/** Write an audit row via security-definer RPC (actor = auth.uid()). Soft-fail so CRUD still works if migration not applied yet. */
export async function writeAudit({ action, entityType, entityId = null, summary, meta = {} }) {
  const { error } = await supabase.rpc('write_audit_event', {
    input_action: action,
    input_entity_type: entityType,
    input_entity_id: entityId == null ? null : String(entityId),
    input_summary: summary,
    input_meta: meta,
  })
  if (error) {
    // ponytail: audit must not block ops if migration pending — ceiling: silent miss until SQL applied
    console.warn('audit write skipped:', error.message)
  }
}

/**
 * B-016: one page of the audit log, newest first, filtered on the server so older changes can be reached.
 * The search box also matches a person's name: the names are looked up first and their ids added to the filter.
 * @param {{limit?: number, offset?: number, action?: string, entity?: string, entityId?: string, from?: string, to?: string, search?: string}} [opts]
 */
export async function listAuditLogs({ limit = 100, offset = 0, search = '', ...filters } = {}) {
  let actorIds = []
  const text = String(search || '').replace(/[,()*%\\]/g, ' ').trim()
  if (text) {
    const { data: people } = await supabase.from('staff_profiles').select('id').ilike('full_name', `%${text}%`).limit(20)
    actorIds = (people || []).map((p) => p.id)
  }
  const query = supabase
    .from('audit_logs')
    .select('id, created_at, actor_id, actor_role, action, entity_type, entity_id, summary, meta')
  const { data, error } = await applyAuditFilters(query, { ...filters, search: text, actorIds })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)
  if (error) throw error
  return data || []
}

/** D-146: actor id to full name for the audit log. Soft-fails to an empty map so the log still opens. */
export async function listAuditActorNames(actorIds = []) {
  const ids = [...new Set(actorIds.filter(Boolean))]
  if (!ids.length) return new Map()
  const { data, error } = await supabase.from('staff_profiles').select('id, full_name').in('id', ids)
  if (error) return new Map()
  return new Map((data || []).filter((r) => r.full_name).map((r) => [r.id, r.full_name]))
}
