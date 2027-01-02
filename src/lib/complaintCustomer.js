/**
 * D-138: which customer a complaint may be filed on. Only an exact full-name match that is
 * the only one counts as certain; a partial or repeated name is left for a person to choose.
 */
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase()

/** @returns {{status: 'one'|'many'|'none', customer: object|null, names: string[]}} */
export function matchComplaintCustomer(hits = [], name = '') {
  const wanted = norm(name)
  const list = Array.isArray(hits) ? hits.filter(Boolean) : []
  if (!wanted || !list.length) return { status: 'none', customer: null, names: [] }
  const exact = list.filter((c) => norm(c.full_name) === wanted)
  if (exact.length === 1) return { status: 'one', customer: exact[0], names: [exact[0].full_name] }
  return { status: 'many', customer: null, names: list.map((c) => c.full_name).filter(Boolean) }
}
