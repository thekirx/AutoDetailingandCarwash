import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkedWrite, NOT_SAVED_CODE } from '../src/lib/checkedWrite.js'

// The write module (architecture review 27 Dec, candidate 1). Row-level security does not raise an error when it
// hides the rows an update or delete targets: the database answers 200 with 0 rows, and about 78 screens showed
// "saved". checkedWrite wraps the same Supabase query, reads the changed rows back, and turns 0 rows into an error
// with the same { data, error } shape, so each caller's existing error handling fires.
function fakeQuery(result) {
  const calls = []
  const q = {
    calls,
    select(cols) { calls.push(['select', cols]); return Promise.resolve(result) },
  }
  return q
}

describe('checkedWrite', () => {
  it('reads back only the id by default and passes the changed rows through', async () => {
    const q = fakeQuery({ data: [{ id: 'a' }, { id: 'b' }], error: null })
    const out = await checkedWrite(q)
    assert.deepEqual(q.calls, [['select', 'id']])
    assert.deepEqual(out, { data: [{ id: 'a' }, { id: 'b' }], error: null, count: 2 })
  })

  it('reads back the columns asked for, for tables with no id', async () => {
    const q = fakeQuery({ data: [{ key: 'k' }], error: null })
    await checkedWrite(q, { returning: 'key' })
    assert.deepEqual(q.calls, [['select', 'key']])
  })

  it('turns 0 changed rows into a "Nothing was saved" error', async () => {
    const out = await checkedWrite(fakeQuery({ data: [], error: null }))
    assert.equal(out.count, 0)
    assert.equal(out.error.code, NOT_SAVED_CODE)
    assert.match(out.error.message, /^Nothing was saved/)
    assert.ok(out.error instanceof Error, 'callers may throw it as is')
  })

  it('uses the caller\'s message for 0 rows', async () => {
    const out = await checkedWrite(fakeQuery({ data: null, error: null }), { notSaved: 'Nothing was saved: pick a branch you manage.' })
    assert.equal(out.error.message, 'Nothing was saved: pick a branch you manage.')
  })

  it('passes a database error through untouched', async () => {
    const dbError = { message: 'permission denied for table vendors', code: '42501' }
    const out = await checkedWrite(fakeQuery({ data: null, error: dbError }))
    assert.equal(out.error, dbError)
  })

  it('turns PGRST116 from a .single() read-back into the same "Nothing was saved" error', async () => {
    const out = await checkedWrite(fakeQuery({ data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } }))
    assert.equal(out.error.code, NOT_SAVED_CODE)
  })

  it('may allow 0 rows where nothing to change is fine (still reports the count)', async () => {
    const out = await checkedWrite(fakeQuery({ data: [], error: null }), { allowNone: true })
    assert.deepEqual(out, { data: [], error: null, count: 0 })
  })
})
