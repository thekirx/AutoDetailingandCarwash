import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

// D-036 (owner decision 28 Dec 2026): Void sale. The database is the real gate, so the rules the screen shows
// (src/lib/saleVoid.js) must also be in the migration. The live proof runs the migration inside a rolled-back
// transaction on production (scripts/qa/prove-sale-void.mjs).
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'supabase', 'migrations')
const file = readdirSync(dir).find((f) => f.endsWith('_sale_void_requests.sql'))
const sql = file ? readFileSync(join(dir, file), 'utf8') : ''
const flat = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase()
const fn = (name) => {
  const start = flat.indexOf(`create or replace function public.${name}(`)
  if (start < 0) return ''
  const end = flat.indexOf('$function$;', start)
  return flat.slice(start, end)
}

describe('Void sale migration (D-036)', () => {
  it('is one guarded transaction with an undo', () => {
    assert.ok(file, 'no *_sale_void_requests.sql migration found')
    assert.match(flat, /^\s*begin;/)
    assert.match(flat, /commit;\s*$/)
    assert.match(flat, /raise exception 'public\.is_super_admin\(\) is missing/)
    assert.match(flat, /md5\(pg_get_functiondef\('public\.complete_pos_sale\(jsonb\)'/)
    assert.ok(existsSync(join(root, 'scripts', 'rollback', file.replace(/\.sql$/, '.revert.sql'))), 'no undo script')
  })

  it('keeps the request table read-only to the browser, behind row-level security', () => {
    assert.match(flat, /create table public\.sale_void_requests/)
    assert.match(flat, /alter table public\.sale_void_requests enable row level security/)
    assert.match(flat, /revoke all on public\.sale_void_requests from anon, authenticated/)
    assert.match(flat, /grant select on public\.sale_void_requests to authenticated/)
    assert.doesNotMatch(flat, /create policy [^;]* on public\.sale_void_requests for (insert|update|delete|all)/)
    assert.match(flat, /status = 'pending'/, 'one open request per sale')
  })

  it('lets a Branch Admin ask only for their own branch, with a reason', () => {
    const body = fn('request_sale_void')
    assert.ok(body, 'request_sale_void missing')
    assert.match(body, /security definer/)
    assert.match(body, /user_has_branch_access/)
    assert.match(body, /length\(v_reason\) < 5/)
    assert.match(body, /'sale\.void_requested'/)
  })

  it('lets only the Owner or an assistant owner with finance_write approve', () => {
    const body = fn('decide_sale_void')
    assert.ok(body, 'decide_sale_void missing')
    assert.match(body, /public\.can_approve_sale_void\(\)/)
    const gate = fn('can_approve_sale_void')
    assert.match(gate, /public\.is_super_admin\(\) or public\.asa_has_grant\('finance_write'\)/)
    assert.match(body, /'sale\.void_rejected'/)
  })

  it('undoes everything the sale did, in one place', () => {
    const body = fn('apply_sale_void')
    assert.ok(body, 'apply_sale_void missing')
    for (const step of [
      /set status = 'voided'/,
      /product_branch_stock/,
      /'sale_void'/, // stock movement type
      /loyalty_ledger/,
      /loyalty_stamps/,
      /promo_voucher_redemptions/,
      /uses_count = greatest\(/,
      /status = 'for_payment'/,
      /pos_handoffs/,
      /'pending_payment'/,
      /'sale\.voided'/,
    ]) {
      assert.match(body, step, String(step))
    }
  })

  it('refuses a day Finance closed or a locked pay period', () => {
    const body = fn('apply_sale_void')
    assert.match(body, /daily_sheets/)
    assert.match(body, /'approved'/)
    assert.match(body, /payroll_period_locks/)
  })

  it('keeps the undo step itself out of the browser’s reach', () => {
    assert.match(flat, /revoke all on function public\.apply_sale_void\(uuid, uuid, text\) from public, anon, authenticated/)
    assert.match(flat, /revoke all on function public\.request_sale_void\(uuid, text\) from public, anon/)
    assert.match(flat, /revoke all on function public\.decide_sale_void\(uuid, boolean, text\) from public, anon/)
  })

  it('makes each new sale record the stamps it gave and took, so a void can take back exactly those', () => {
    assert.match(flat, /add column if not exists stamps_awarded integer/)
    assert.match(flat, /add column if not exists stamps_redeemed integer/)
    const body = fn('complete_pos_sale')
    assert.match(body, /stamps_awarded = /)
    assert.match(body, /stamps_redeemed = /)
    assert.match(body, /public\.complete_pos_sale_impl\(payload\)/, 'still runs the same sale implementation')
  })
})
