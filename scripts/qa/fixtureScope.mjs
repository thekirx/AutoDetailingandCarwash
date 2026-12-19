/** A shared test date is never proof that a row belongs to this UAT run. */
export function selectOwnedUatSheets(rows, { tag, branch, businessDate }) {
  if (!/^[A-F0-9]{6}$/.test(tag || '') || !branch || !businessDate) throw new Error('Exact UAT fixture scope required')
  const notes = new Set([`QA Sheet ${tag}`, `QA Sheet fixed ${tag}`])
  return rows.filter(row => row.id && row.branch === branch && row.business_date === businessDate && notes.has(row.notes))
}
