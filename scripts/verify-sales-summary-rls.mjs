/** Isolated PostgreSQL WASM regression. PGLITE_MODULE points at an external tool install. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

if (!process.env.PGLITE_MODULE) throw new Error('Set PGLITE_MODULE to @electric-sql/pglite/dist/index.js')
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href)
const db = new PGlite()
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const previous = read('supabase/migrations/20261126223000_audit_money_referral_fixes.sql')
const view = previous.match(/create or replace view public\.daily_sales_summary as[\s\S]*?;/i)?.[0]
assert.ok(view, 'load the actual reporting definition')
const migration = read('supabase/migrations/20261213034925_daily_sales_summary_invoker.sql')
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.sales(branch text, occurred_at timestamptz, status text,
      total_minor bigint, payment_method text, cash_minor bigint, gcash_minor bigint);
    alter table public.sales enable row level security;
    create policy sales_select on public.sales for select to authenticated using (
      current_setting('qa.scope', true) = 'all' or branch = current_setting('qa.scope', true)
    );
    grant usage on schema public to anon, authenticated, service_role;
    grant select on public.sales to authenticated, service_role;
    insert into public.sales values
      ('a','2026-12-12T17:00Z','paid',10000,'cash',10000,0),
      ('a','2026-12-12T17:00Z','paid',20000,'split',5000,15000),
      ('b','2026-12-12T17:00Z','paid',40000,'gcash',0,40000);
    ${view}
    grant select on public.daily_sales_summary to anon, authenticated, service_role;
  `)
  const queryAs = async (role, scope) => {
    await db.exec(`set role ${role}`)
    try {
      await db.query("select set_config('qa.scope', $1, false)", [scope])
      return (await db.query('select * from public.daily_sales_summary order by branch')).rows
    } finally { await db.exec('reset role') }
  }
  assert.equal((await queryAs('anon', '')).length, 2, 'reproduce anonymous exposure before fix')
  assert.equal((await queryAs('authenticated', 'a')).length, 2, 'reproduce cross-branch exposure before fix')
  const before = await queryAs('service_role', '')
  await db.exec(migration)
  await assert.rejects(queryAs('anon', ''), /permission denied/)
  assert.deepEqual(await queryAs('authenticated', ''), [], 'customer without a sales policy sees no financial rows')
  const branchA = await queryAs('authenticated', 'a')
  assert.deepEqual(branchA.map(r => r.branch), ['a'])
  assert.equal(Number(branchA[0].total_sales_minor), 30000)
  assert.equal(Number(branchA[0].cash_sales_minor), 15000)
  assert.equal(Number(branchA[0].gcash_sales_minor), 15000)
  assert.deepEqual((await queryAs('authenticated', 'b')).map(r => r.branch), ['b'])
  assert.deepEqual(await queryAs('authenticated', 'all'), before, 'authorized global totals stay identical')
  assert.deepEqual(await queryAs('service_role', ''), before)
  await db.exec(migration)
  assert.deepEqual(await queryAs('service_role', ''), before, 'safe replay preserves totals')
  await db.exec('alter table public.sales disable row level security')
  await assert.rejects(db.exec(migration), /RLS\/select policy is missing/)
  await db.exec('rollback')
  console.log('PASS: reproduced leak; denied anon/customer; branch and global totals; replay; drift refusal. Isolated PostgreSQL engine only, not hosted Supabase E2E.')
} finally { await db.close() }
