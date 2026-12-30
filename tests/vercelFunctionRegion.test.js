/**
 * D-119: the database is in Seoul (Supabase region ap-northeast-2) but Vercel ran every API function in Washington
 * (iad1), so each of the dozens of database calls behind one status tap crossed the Pacific twice and a tap took 6-10 s.
 * The functions must run beside the database. If the Supabase project is ever moved, change both together.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))

describe('vercel.json function region', () => {
  it('runs the API functions in Seoul (icn1), next to the Supabase database', () => {
    assert.deepEqual(config.regions, ['icn1'])
  })
})
