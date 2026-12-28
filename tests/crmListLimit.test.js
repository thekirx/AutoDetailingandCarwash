// D-092: CRM drew every customer twice (phone cards + desktop table) at once: 1,818 active customers on 26 Dec,
// ~3,600 cards and rows, so the Owner / Assistant Super Admin page was heavy on phones and the live walk's axe
// scan took 72 s (test timeout). The list now shows a first batch with "Show more"; search still covers everyone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'
import { limitRows, CRM_LIST_STEP } from '../src/lib/crmListLimit.js'

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}` }))

it('shows the first batch of a long list and says how many there are', () => {
  const v = limitRows(people(1818), CRM_LIST_STEP)
  assert.equal(CRM_LIST_STEP, 50)
  assert.equal(v.rows.length, 50)
  assert.equal(v.rows[0].id, 'c0')
  assert.deepEqual({ shown: v.shown, total: v.total, hasMore: v.hasMore, next: v.next }, { shown: 50, total: 1818, hasMore: true, next: 50 })
})

it('the last batch is only what is left, and then there is no more', () => {
  const v = limitRows(people(120), 100)
  assert.deepEqual({ shown: v.shown, hasMore: v.hasMore, next: v.next }, { shown: 100, hasMore: true, next: 20 })
  const end = limitRows(people(120), 150)
  assert.deepEqual({ shown: end.shown, hasMore: end.hasMore, next: end.next }, { shown: 120, hasMore: false, next: 0 })
})

it('short and empty lists are shown whole; a bad limit falls back to one batch', () => {
  assert.equal(limitRows(people(7), 50).rows.length, 7)
  assert.deepEqual(limitRows([], 50).rows, [])
  assert.equal(limitRows(null, 50).total, 0)
  assert.equal(limitRows(people(80), 0).rows.length, 50)
})

it('CRM renders the limited rows in both the phone cards and the table, with a Show more button', () => {
  const src = readFileSync('src/pages/CrmPage.jsx', 'utf8')
  assert.doesNotMatch(src, /\{filtered\.map\(\(row\)/, 'CRM must not draw the whole filtered list')
  assert.equal(src.match(/\{visibleCustomers\.rows\.map\(\(row\)/g)?.length, 2)
  assert.match(src, /Show \{visibleCustomers\.next\} more/)
})
