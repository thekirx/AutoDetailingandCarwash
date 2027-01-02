/** B-016: audit log filters that run on the server, so older changes can be reached. Pure helpers, no client import. */

/** A record can sit under its singular name (app code) or its table name (database trigger). */
export function auditEntityVariants(type) {
  const t = String(type || '').trim()
  if (!t) return []
  const other = t.endsWith('ies') ? `${t.slice(0, -3)}y` : t.endsWith('es') && /(ch|sh|ss|x)es$/.test(t) ? t.slice(0, -2) : t.endsWith('s') ? t.slice(0, -1) : t.endsWith('y') ? `${t.slice(0, -1)}ies` : /(ch|sh|ss|x)$/.test(t) ? `${t}es` : `${t}s`
  return [...new Set([t, other])]
}

/** Whole Manila days: from the start of the first day up to, but not including, the day after the last. */
export function manilaDayRange(from, to) {
  const day = (d, add = 0) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return null
    const dt = new Date(`${d}T00:00:00Z`)
    dt.setUTCDate(dt.getUTCDate() + add)
    return `${dt.toISOString().slice(0, 10)}T00:00:00+08:00`
  }
  return { fromIso: day(from), toIso: day(to, 1) }
}

/** The or() text for the search box. Characters that would break the filter string are removed first. */
export function auditSearchOr(text, actorIds = []) {
  const clean = String(text || '').replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!clean) return null
  const parts = ['summary', 'action', 'entity_id', 'actor_role'].map((c) => `${c}.ilike.*${clean}*`)
  const ids = actorIds.filter((id) => /^[0-9a-f-]{36}$/i.test(String(id)))
  if (ids.length) parts.push(`actor_id.in.(${ids.join(',')})`)
  return parts.join(',')
}

/** Apply every filter that is set to a Supabase query. Filters left at "all" or empty add nothing. */
export function applyAuditFilters(query, { action, entity, entityId, from, to, search, actorIds } = {}) {
  let q = query
  if (action && action !== 'all') q = q.eq('action', action)
  if (entity && entity !== 'all') q = q.in('entity_type', auditEntityVariants(entity))
  if (entityId) q = q.eq('entity_id', String(entityId))
  const { fromIso, toIso } = manilaDayRange(from, to)
  if (fromIso) q = q.gte('created_at', fromIso)
  if (toIso) q = q.lt('created_at', toIso)
  const or = auditSearchOr(search, actorIds)
  if (or) q = q.or(or)
  return q
}

/** B-016 (AD-39): the audit log opened on one record, for the "See changes" buttons. */
export function auditRecordLink(entityType, entityId) {
  return `/operations/system?tab=audit&entity=${encodeURIComponent(entityType)}&id=${encodeURIComponent(entityId)}`
}
