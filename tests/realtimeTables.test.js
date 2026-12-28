/**
 * D-111: one listener on an unpublished table silently kills the whole channel (POS, Owner floor board, forms
 * results board, My tasks, planner had no live updates). Every live listener must name a published table.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'
import { REALTIME_TABLES } from '../src/lib/realtimeTables.js'

const published = new Set(REALTIME_TABLES)
const files = fs.readdirSync('src', { recursive: true }).filter((f) => /\.(jsx?|mjs)$/.test(f))
const listeners = files.flatMap((f) => {
  const src = fs.readFileSync(`src/${f}`, 'utf8')
  return [...src.matchAll(/postgres_changes['"]\s*,\s*(\w+\(\s*['"`]([a-z_]+)|\{[\s\S]{0,200}?table:\s*['"`]([a-z_]+)['"`])/g)]
    .map((m) => ({ file: f, table: m[2] || m[3] }))
})

describe('live listeners (D-111)', () => {
  it('finds the listeners (the scan works)', () => {
    assert.ok(listeners.length >= 20, `only ${listeners.length} listeners found`)
    assert.ok(listeners.some((l) => l.file.endsWith('PosPage.jsx') && l.table === 'pos_handoffs'))
  })

  it('every listener names a table Realtime publishes', () => {
    const bad = listeners.filter((l) => !published.has(l.table)).map((l) => `${l.file}: ${l.table}`)
    assert.deepEqual(bad, [])
  })

  it('POS hears new cars (pos_handoffs and bookings) and sales (B-005), all published', () => {
    const pos = listeners.filter((l) => l.file.endsWith('PosPage.jsx')).map((l) => l.table)
    assert.ok(pos.includes('pos_handoffs') && pos.includes('bookings') && pos.includes('sales'))
    assert.ok(pos.every((t) => published.has(t)))
  })
})
