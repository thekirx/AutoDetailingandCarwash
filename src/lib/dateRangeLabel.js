const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseIsoDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim())
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const check = new Date(Date.UTC(y, mo - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null
  return { y, mo, d }
}

/** "2026-12-21","2026-12-27" -> "21 – 27 Dec 2026". Staff never see raw ISO dates. */
export function formatIsoDateRange(start, end) {
  const a = parseIsoDay(start)
  const b = parseIsoDay(end)
  if (!a || !b) return 'All dates'
  const day = (p, withMonth, withYear) => `${p.d}${withMonth ? ` ${MONTHS[p.mo - 1]}` : ''}${withYear ? ` ${p.y}` : ''}`
  if (a.y === b.y && a.mo === b.mo && a.d === b.d) return day(a, true, true)
  if (a.y === b.y && a.mo === b.mo) return `${day(a, false, false)} – ${day(b, true, true)}`
  if (a.y === b.y) return `${day(a, true, false)} – ${day(b, true, true)}`
  return `${day(a, true, true)} – ${day(b, true, true)}`
}
