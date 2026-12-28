/**
 * The write module: every screen's update / delete / upsert goes through here.
 *
 * Row-level security does not raise an error when it hides the rows a write targets: the database answers 200
 * with 0 rows, and a screen that only checks `error` shows "saved" when nothing was (D-094, D-096). Wrap the same
 * Supabase query, without `.select()`:
 *
 *   const { error } = await checkedWrite(supabase.from('vendors').update(patch).eq('id', id))
 *
 * It reads the changed rows back (`returning`, default 'id': pick a column the role may read), and returns the
 * usual { data, error } plus `count`. 0 changed rows becomes an Error with code NOT_SAVED, so the caller's own
 * `if (error)` path shows it. A database error passes through untouched. `allowNone: true` is for writes where
 * nothing to change is fine (clearing a list before re-inserting it).
 */
export const NOT_SAVED_CODE = 'NOT_SAVED'
export const NOT_SAVED_MESSAGE = 'Nothing was saved: the record was not found or your account may not change it.'

function notSaved(message) {
  const error = new Error(message || NOT_SAVED_MESSAGE)
  error.code = NOT_SAVED_CODE
  return error
}

export async function checkedWrite(query, { returning = 'id', notSaved: message, allowNone = false } = {}) {
  const { data, error } = await query.select(returning)
  if (error) {
    if (error.code === 'PGRST116') return { data: null, error: notSaved(message), count: 0 }
    return { data: null, error, count: 0 }
  }
  const rows = Array.isArray(data) ? data : data ? [data] : []
  if (rows.length === 0 && !allowNone) return { data: rows, error: notSaved(message), count: 0 }
  return { data: rows, error: null, count: rows.length }
}

/** For code that already holds rows a write returned. Throws the same NOT_SAVED error on 0 rows. */
export function requireChangedRows(rows, message) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) throw notSaved(message)
  return list
}
