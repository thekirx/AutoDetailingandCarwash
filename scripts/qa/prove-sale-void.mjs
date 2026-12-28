/**
 * D-036 live proof of Void sale, with nothing saved. Runs on production in ONE transaction that always ends in an
 * error, so Postgres throws every change away: the migration (when it is not applied yet), then a full scenario
 * acting as real accounts (request.jwt.claims + role authenticated, the same way PostgREST runs a signed-in call):
 *   Team Lead asks -> refused; Branch Admin asks with a short reason -> refused; Branch Admin asks -> pending and
 *   the approvers get a bell; asks twice -> refused; Branch Admin approves -> refused; Branch Admin edits the
 *   request table -> refused; the assistant owner approves -> voided, and the money, points, stock, ticket and
 *   audit are checked; the Owner rejects a second sale's request -> still paid; the Owner voids it directly;
 *   a sale on a day Finance accepted -> refused.
 * The result comes back inside the final error ("PROOF_RESULT {...}").
 *   node scripts/qa/prove-sale-void.mjs        (reads the token from ~/.hakum-qa/supabase-pat.txt)
 * Exit 1 on any failed check.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ref = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const migration = readFileSync(join(root, 'supabase', 'migrations', '20261228120000_sale_void_requests.sql'), 'utf8')
  .replace(/^\s*begin;\s*$/m, '')
  .replace(/^\s*commit;\s*$/m, '')

const proof = String.raw`
create function pg_temp.as_user(p uuid) returns void language plpgsql as $f$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  if p is not null then execute 'set local role authenticated'; end if;
end $f$;

do $proof$
declare
  out jsonb := '{}'::jsonb;
  s record; s2 record; s4 record;
  v_ba uuid; v_tl uuid; v_owner uuid; v_asa uuid;
  r jsonb; v_req uuid; v_req2 uuid;
  v_points_before int; v_points_after int; v_ledger int;
  v_paid_before bigint; v_paid_after bigint;
  v_stock_before bigint; v_stock_after bigint;
  v_n int; v_txt text; v_state text;
begin
  -- A paid sale with a booking and a customer, at a branch with a Branch Admin, on a day not closed by Finance,
  -- preferring one that sold stock and earned points.
  select sa.* into s
  from public.sales sa
  where sa.status = 'paid' and sa.booking_id is not null and sa.customer_id is not null
    and sa.occurred_at > now() - interval '60 days'
    and exists (select 1 from public.staff_profiles sp join public.staff_branch_assignments b on b.staff_id = sp.id
                where sp.role::text = 'admin' and sp.is_active and not coalesce(sp.is_archived, false) and b.branch_slug = sa.branch)
    and not exists (select 1 from public.daily_sheets d where d.branch = sa.branch
                    and d.business_date = (sa.occurred_at at time zone 'Asia/Manila')::date and d.status = 'approved')
    and not exists (select 1 from public.payroll_period_locks l where l.branch = sa.branch
                    and (sa.occurred_at at time zone 'Asia/Manila')::date between l.period_start and l.period_end)
    and not exists (select 1 from public.sales o where o.id <> sa.id and o.status = 'paid' and o.booking_id = sa.booking_id)
  order by exists (select 1 from public.product_stock_movements m where m.sale_id = sa.id) desc,
           exists (select 1 from public.loyalty_ledger l where l.sale_id = sa.id) desc,
           sa.occurred_at desc
  limit 1;
  if s.id is null then raise exception 'PROOF_RESULT {"error":"no suitable paid sale"}'; end if;
  out := out || jsonb_build_object('sale_branch', s.branch, 'sale_total', s.total_minor);

  select sp.id into v_ba from public.staff_profiles sp join public.staff_branch_assignments b on b.staff_id = sp.id
  where sp.role::text = 'admin' and sp.is_active and not coalesce(sp.is_archived, false) and b.branch_slug = s.branch limit 1;
  select id into v_tl from public.staff_profiles where role::text = 'team_lead' and is_active and not coalesce(is_archived, false) limit 1;
  select id into v_owner from public.staff_profiles where role::text = 'BossMich' and is_active limit 1;
  select id into v_asa from public.staff_profiles where role::text = 'assistant_super_admin' and is_active and full_name ilike 'luc%' limit 1;

  select loyalty_points into v_points_before from public.customers where id = s.customer_id;
  select coalesce(sum(delta), 0) into v_ledger from public.loyalty_ledger where sale_id = s.id;
  select coalesce(sum(total_minor), 0) into v_paid_before from public.sales
  where branch = s.branch and status = 'paid' and (occurred_at at time zone 'Asia/Manila')::date = (s.occurred_at at time zone 'Asia/Manila')::date;
  select coalesce(sum(pbs.qty), 0) into v_stock_before from public.product_branch_stock pbs
  where pbs.branch_slug = s.branch and pbs.product_id in (select product_id from public.product_stock_movements where sale_id = s.id);

  -- 1. Team Lead is refused.
  perform pg_temp.as_user(v_tl);
  begin
    r := public.request_sale_void(s.id, 'Team Lead should not void');
    out := out || '{"tl_refused":false}';
  exception when others then
    out := out || jsonb_build_object('tl_refused', sqlstate = '42501');
  end;

  -- 2. Branch Admin: short reason refused.
  perform pg_temp.as_user(v_ba);
  begin
    r := public.request_sale_void(s.id, 'abc');
    out := out || '{"short_reason_refused":false}';
  exception when others then
    out := out || jsonb_build_object('short_reason_refused', sqlstate = '22023');
  end;

  -- 3. Branch Admin asks.
  r := public.request_sale_void(s.id, '[E2E] proof: wrong price rung up');
  v_req := (r->>'request_id')::uuid;
  out := out || jsonb_build_object('ba_request_status', r->>'status');
  perform pg_temp.as_user(null);
  select count(*) into v_n from public.user_notifications where tag = 'sale-void-' || v_req;
  out := out || jsonb_build_object('approvers_notified', v_n);
  select status into v_state from public.sales where id = s.id;
  out := out || jsonb_build_object('still_paid_while_pending', v_state = 'paid');

  -- 4. Asking twice is refused; the BA sees the request; the BA cannot approve or edit it.
  perform pg_temp.as_user(v_ba);
  begin
    r := public.request_sale_void(s.id, '[E2E] proof: second ask');
    out := out || '{"second_ask_refused":false}';
  exception when others then
    out := out || jsonb_build_object('second_ask_refused', sqlstate = '23505');
  end;
  select count(*) into v_n from public.sale_void_requests where id = v_req;
  out := out || jsonb_build_object('ba_sees_request', v_n = 1);
  begin
    r := public.decide_sale_void(v_req, true, null);
    out := out || '{"ba_approve_refused":false}';
  exception when others then
    out := out || jsonb_build_object('ba_approve_refused', sqlstate = '42501');
  end;
  begin
    update public.sale_void_requests set status = 'approved' where id = v_req;
    out := out || '{"ba_table_edit_refused":false}';
  exception when others then
    out := out || jsonb_build_object('ba_table_edit_refused', sqlstate = '42501');
  end;
  begin
    perform public.apply_sale_void(s.id, v_ba, 'direct call');
    out := out || '{"ba_direct_undo_refused":false}';
  exception when others then
    out := out || jsonb_build_object('ba_direct_undo_refused', sqlstate = '42501');
  end;

  -- 5. The assistant owner approves.
  perform pg_temp.as_user(v_asa);
  r := public.decide_sale_void(v_req, true, '[E2E] proof approve');
  out := out || jsonb_build_object('asa_decide_status', r->>'status', 'reversed', r->'reversed');

  perform pg_temp.as_user(null);
  select status into v_state from public.sales where id = s.id;
  out := out || jsonb_build_object('sale_now', v_state);
  select loyalty_points into v_points_after from public.customers where id = s.customer_id;
  out := out || jsonb_build_object('points_back', v_points_after = greatest(v_points_before - v_ledger, 0), 'ledger_was', v_ledger);
  select coalesce(sum(total_minor), 0) into v_paid_after from public.sales
  where branch = s.branch and status = 'paid' and (occurred_at at time zone 'Asia/Manila')::date = (s.occurred_at at time zone 'Asia/Manila')::date;
  out := out || jsonb_build_object('day_paid_drop_equals_sale', v_paid_before - v_paid_after = s.total_minor);
  select coalesce(sum(pbs.qty), 0) into v_stock_after from public.product_branch_stock pbs
  where pbs.branch_slug = s.branch and pbs.product_id in (select product_id from public.product_stock_movements where sale_id = s.id and movement_type = 'sale');
  out := out || jsonb_build_object('stock_added', v_stock_after - v_stock_before);
  select status::text into v_state from public.bookings where id = s.booking_id;
  out := out || jsonb_build_object('booking_now', v_state);
  if s.pos_handoff_id is not null then
    select status into v_state from public.pos_handoffs where id = s.pos_handoff_id;
    out := out || jsonb_build_object('handoff_now', v_state);
  end if;
  select string_agg(action, ',' order by created_at) into v_txt from public.audit_logs
  where entity_type = 'sale' and entity_id = s.id::text and action like 'sale.void%';
  out := out || jsonb_build_object('audit', v_txt);
  select count(*) into v_n from public.user_notifications where tag = 'sale-void-' || v_req and user_id = v_ba;
  out := out || jsonb_build_object('asker_told', v_n = 1);

  -- 6. A voided sale cannot be voided again.
  perform pg_temp.as_user(v_asa);
  begin
    r := public.request_sale_void(s.id, '[E2E] proof: again');
    out := out || '{"revoid_refused":false}';
  exception when others then
    out := out || jsonb_build_object('revoid_refused', sqlstate = '23514');
  end;

  -- 7. Reject path, then a direct void by the Owner, on a second sale at the same branch.
  perform pg_temp.as_user(null);
  select sa.* into s2 from public.sales sa
  where sa.status = 'paid' and sa.branch = s.branch and sa.id <> s.id
    and not exists (select 1 from public.daily_sheets d where d.branch = sa.branch
                    and d.business_date = (sa.occurred_at at time zone 'Asia/Manila')::date and d.status = 'approved')
    and not exists (select 1 from public.payroll_period_locks l where l.branch = sa.branch
                    and (sa.occurred_at at time zone 'Asia/Manila')::date between l.period_start and l.period_end)
  order by exists (select 1 from public.product_stock_movements m join public.products p on p.id = m.product_id
                   where m.sale_id = sa.id and m.movement_type = 'sale' and coalesce(p.usage_kind, 'resellable') = 'resellable') desc,
           sa.occurred_at desc
  limit 1;
  select coalesce(sum(pbs.qty), 0) into v_stock_before from public.product_branch_stock pbs
  where pbs.branch_slug = s.branch and pbs.product_id in (select product_id from public.product_stock_movements where sale_id = s2.id and movement_type = 'sale');
  if s2.id is not null then
    perform pg_temp.as_user(v_ba);
    r := public.request_sale_void(s2.id, '[E2E] proof: reject me');
    v_req2 := (r->>'request_id')::uuid;
    perform pg_temp.as_user(v_owner);
    r := public.decide_sale_void(v_req2, false, '[E2E] proof: sale was right');
    out := out || jsonb_build_object('owner_reject_status', r->>'status');
    perform pg_temp.as_user(null);
    select status into v_state from public.sales where id = s2.id;
    out := out || jsonb_build_object('rejected_sale_still_paid', v_state = 'paid');
    perform pg_temp.as_user(v_owner);
    r := public.request_sale_void(s2.id, '[E2E] proof: owner direct void');
    out := out || jsonb_build_object('owner_direct_status', r->>'status');
    perform pg_temp.as_user(null);
    select status into v_state from public.sales where id = s2.id;
    out := out || jsonb_build_object('owner_direct_sale_now', v_state, 'owner_direct_reversed', r->'reversed');
    select coalesce(sum(pbs.qty), 0) into v_stock_after from public.product_branch_stock pbs
    where pbs.branch_slug = s.branch and pbs.product_id in (select product_id from public.product_stock_movements where sale_id = s2.id and movement_type = 'sale');
    out := out || jsonb_build_object('s2_stock_added', v_stock_after - v_stock_before, 's2_stock_returned', (r->'reversed'->>'stock_returned')::int);
  end if;

  -- 8. A day Finance accepted is refused.
  perform pg_temp.as_user(null);
  select sa.* into s4 from public.sales sa join public.daily_sheets d
    on d.branch = sa.branch and d.business_date = (sa.occurred_at at time zone 'Asia/Manila')::date and d.status = 'approved'
  where sa.status = 'paid' limit 1;
  if s4.id is not null then
    perform pg_temp.as_user(v_owner);
    begin
      r := public.request_sale_void(s4.id, '[E2E] proof: closed day');
      out := out || '{"closed_day_refused":false}';
    exception when others then
      out := out || jsonb_build_object('closed_day_refused', sqlstate = '23514' and sqlerrm like '%Daily Sheet%');
    end;
  else
    out := out || '{"closed_day_refused":"no approved sheet with a paid sale to try"}';
  end if;

  perform pg_temp.as_user(null);
  raise exception 'PROOF_RESULT %', out::text;
end
$proof$;
`

const applied = await query("select to_regclass('public.sale_void_requests') is not null as applied")
const isApplied = Array.isArray(applied) && applied[0]?.applied
const sql = `${isApplied ? '' : migration}\n${proof}`
const res = await query(`begin;\n${sql}\nrollback;`, true)
const msg = JSON.stringify(res)
const m = msg.match(/PROOF_RESULT (\{.*?\})(?:\\n|")/)
if (!m) {
  console.log('No proof result. Raw answer:', msg.slice(0, 1500))
  process.exit(1)
}
const out = JSON.parse(m[1].replace(/\\"/g, '"'))
console.log(`migration ${isApplied ? 'already applied' : 'run inside the rolled-back transaction'}`)
const expect = {
  tl_refused: true,
  short_reason_refused: true,
  ba_request_status: 'pending',
  still_paid_while_pending: true,
  second_ask_refused: true,
  ba_sees_request: true,
  ba_approve_refused: true,
  ba_table_edit_refused: true,
  ba_direct_undo_refused: true,
  asa_decide_status: 'approved',
  sale_now: 'voided',
  points_back: true,
  day_paid_drop_equals_sale: true,
  booking_now: 'for_payment',
  audit: 'sale.void_requested,sale.voided',
  asker_told: true,
  revoid_refused: true,
  owner_reject_status: 'rejected',
  rejected_sale_still_paid: true,
  owner_direct_status: 'approved',
  owner_direct_sale_now: 'voided',
  closed_day_refused: true,
}
let failed = 0
for (const [k, want] of Object.entries(expect)) {
  const ok = out[k] === want
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${k} = ${JSON.stringify(out[k])}${ok ? '' : ` (wanted ${JSON.stringify(want)})`}`)
}
const ok = out.approvers_notified >= 1
if (!ok) failed++
console.log(`${ok ? 'PASS' : 'FAIL'}  approvers_notified = ${out.approvers_notified}`)
const sok = out.s2_stock_added === out.s2_stock_returned
if (!sok) failed++
console.log(`${sok ? 'PASS' : 'FAIL'}  stock on the shelf rose by what the void reported (${out.s2_stock_added} = ${out.s2_stock_returned})`)
console.log(`info  sale ${out.sale_branch} ${out.sale_total} · reversed ${JSON.stringify(out.reversed)} · stock_added ${out.stock_added} · handoff_now ${out.handoff_now} · ledger_was ${out.ledger_was} · direct void reversed ${JSON.stringify(out.owner_direct_reversed)}`)
console.log(failed ? `${failed} check(s) failed` : 'all checks passed; nothing was saved (the transaction ended in an error on purpose)')
process.exit(failed ? 1 : 0)

async function query(q, expectError = false) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q }),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok && !expectError) throw new Error(`query failed: ${JSON.stringify(body).slice(0, 500)}`)
  return body
}
