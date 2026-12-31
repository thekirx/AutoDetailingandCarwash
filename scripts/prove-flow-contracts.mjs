/**
 * Live proof of the screen saves no other test reaches (the mocked backend has no answer for them). One transaction on
 * production that always ends in a rollback; each step acts as the person the screen is for (request.jwt.claims + role
 * authenticated, the way PostgREST runs a signed-in call) and checks the rows afterwards:
 *   Team Lead assigns crew -> crew mark the job done · Branch Admin sets the ticket's customer at POS ·
 *   Owner creates a branch (coming soon), renames it, sets its review link, archives and reopens it ·
 *   Branch Admin asks for a restock, the Owner approves it · the Owner moves stock between two open branches ·
 *   the Owner submits and approves an expense report · a refer-a-friend reward is used at POS (crew refused, D-126).
 * The database makes no outside calls, so the rollback undoes everything: nobody is texted, nothing is kept.
 *   node scripts/prove-flow-contracts.mjs        (reads the token from ~/.hakum-qa/supabase-pat.txt)
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { flowContractsVerdict } from './qa/flowContractsProof.mjs'

const ref = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()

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
  out jsonb := '{}'; r jsonb; t text; n int; n2 int;
  v_owner uuid; v_admin uuid; v_tl uuid; v_crew uuid; v_service uuid; v_customer uuid; v_booking uuid;
  v_product uuid; v_report uuid; v_cat uuid; v_restock uuid; v_reward uuid; v_ref_customer uuid; v_ref_sale uuid; v_referral uuid;
begin
  set local statement_timeout = '90s';
  select id into v_owner from public.staff_profiles where role = 'BossMich' and is_active limit 1;
  select id into v_admin from auth.users where email = 'admin2@hakumautocare.com';
  select id into v_tl from auth.users where email = 'tl.batangas@hakumautocare.com';
  select id into v_crew from auth.users where email = 'qa.crew.batangas@hakumautocare.com';
  select id into v_service from public.services where name ilike 'Premium Car Wash%' limit 1;
  select id into v_customer from public.customers where role = 'customer' and full_name ilike 'Malcolm Cuady%' and not coalesce(is_archived, false) limit 1;
  if v_owner is null or v_admin is null or v_tl is null or v_crew is null or v_service is null or v_customer is null then
    raise exception 'PROOF_RESULT {"error":"a test account, the wash service or the owner''s test customer is missing"}';
  end if;

  -- A walk-in ticket at Batangas (thrown away with the transaction).
  insert into public.bookings (service_id, customer_name, customer_phone, vehicle_make, vehicle_model, scheduled_start, branch, status, queue_date, notes)
  values (v_service, '[E2E] flow proof', '+639000000000', 'Test', 'Flow', now(), 'batangas', 'waiting', (now() at time zone 'Asia/Manila')::date, '[E2E] flow proof')
  returning id into v_booking;

  -- The crew are clocked in (assigning refuses anyone who is not), then the Team Lead assigns them; they mark the job done.
  insert into public.staff_attendance (staff_id, branch_slug, attendance_date, status, checked_in_at)
  values (v_crew, 'batangas', (now() at time zone 'Asia/Manila')::date, 'present', now())
  on conflict (staff_id, attendance_date) do update set status = 'present', branch_slug = 'batangas';
  perform pg_temp.as_user(v_tl);
  begin
    perform public.sync_queue_assignments(v_booking, array[v_crew]);
  exception when others then out := out || jsonb_build_object('tl_assign_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  select status into t from public.queue_assignments where booking_id = v_booking and staff_id = v_crew order by created_at desc limit 1;
  out := out || jsonb_build_object('tl_assign_active', t);
  perform pg_temp.as_user(v_crew);
  begin
    perform public.complete_queue_assignment((select id from public.queue_assignments where booking_id = v_booking and staff_id = v_crew and status = 'active' limit 1));
  exception when others then out := out || jsonb_build_object('crew_complete_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  select status into t from public.queue_assignments where booking_id = v_booking and staff_id = v_crew order by created_at desc limit 1;
  out := out || jsonb_build_object('crew_complete', t);

  -- Branch Admin sets the ticket's customer at POS.
  perform pg_temp.as_user(v_admin);
  begin
    perform public.assign_queue_ticket_customer(v_booking, v_customer);
  exception when others then out := out || jsonb_build_object('admin_set_ticket_customer_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  out := out || jsonb_build_object('admin_set_ticket_customer', (select customer_id = v_customer from public.bookings where id = v_booking));

  -- Owner: a branch from creation to reopening, as on the Branches screen.
  perform pg_temp.as_user(v_owner);
  begin
    perform public.create_branch('ZZ E2E Flow', 'zz-e2e-flow', 'ZZF', '[E2E] flow proof', 14.3, 120.9, true, false);
    perform public.update_branch('zz-e2e-flow', 'ZZ E2E Flow Renamed', 'ZZF', '[E2E] flow proof', false, 14.3, 120.9, true);
    perform public.set_branch_google_review_url('zz-e2e-flow', 'https://g.page/r/e2e-flow-proof/review');
  exception when others then out := out || jsonb_build_object('owner_branch_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  select to_jsonb(b) into r from public.branches b where slug = 'zz-e2e-flow';
  out := out || jsonb_build_object(
    'owner_branch_created_coming_soon', coalesce((r->>'coming_soon')::boolean and not (r->>'is_active')::boolean, false),
    'owner_branch_renamed', coalesce(r->>'name' = 'ZZ E2E Flow Renamed', false),
    'owner_branch_review_link', coalesce(r::text like '%e2e-flow-proof%', false));
  perform pg_temp.as_user(v_owner);
  begin
    perform public.archive_branch('zz-e2e-flow');
  exception when others then out := out || jsonb_build_object('owner_archive_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  out := out || jsonb_build_object('owner_branch_archived', coalesce((select is_archived from public.branches where slug = 'zz-e2e-flow'), false));
  perform pg_temp.as_user(v_owner);
  begin
    perform public.reactivate_branch('zz-e2e-flow');
  exception when others then out := out || jsonb_build_object('owner_reopen_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  out := out || jsonb_build_object('owner_branch_reopened', coalesce((select not is_archived and is_active from public.branches where slug = 'zz-e2e-flow'), false));

  -- Inventory: Branch Admin asks for 2, the Owner approves; the Batangas count goes up by exactly 2.
  select id into v_product from public.products where is_active and not is_archived order by name limit 1;
  select coalesce(sum(qty), 0) into n from public.product_branch_stock where product_id = v_product and branch_slug = 'batangas' and size_key = '';
  perform pg_temp.as_user(v_admin);
  begin
    r := public.request_restock(v_product, 'batangas', 2); v_restock := (r->>'id')::uuid;
  exception when others then out := out || jsonb_build_object('admin_restock_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  out := out || jsonb_build_object('admin_restock_pending', coalesce((select status = 'pending' from public.restock_requests where id = v_restock), false));
  perform pg_temp.as_user(v_owner);
  begin
    perform public.review_restock(v_restock, 'approved');
  exception when others then out := out || jsonb_build_object('owner_restock_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  select coalesce(sum(qty), 0) into n2 from public.product_branch_stock where product_id = v_product and branch_slug = 'batangas' and size_key = '';
  out := out || jsonb_build_object('owner_restock_adds_exactly', n2 - n);

  -- The Owner moves 1 from Bacoor to Batangas.
  select pbs.product_id into v_product from public.product_branch_stock pbs join public.products p on p.id = pbs.product_id
   where pbs.branch_slug = 'bacoor' and pbs.size_key = '' and pbs.qty >= 1 and p.is_active and not p.is_archived limit 1;
  select coalesce(sum(qty), 0) into n from public.product_branch_stock where product_id = v_product and branch_slug = 'bacoor' and size_key = '';
  select coalesce(sum(qty), 0) into n2 from public.product_branch_stock where product_id = v_product and branch_slug = 'batangas' and size_key = '';
  perform pg_temp.as_user(v_owner);
  begin
    perform public.transfer_branch_stock(v_product, 'bacoor', 'batangas', 1);
  exception when others then out := out || jsonb_build_object('owner_transfer_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  out := out || jsonb_build_object(
    'owner_transfer_from_delta', (select coalesce(sum(qty), 0) from public.product_branch_stock where product_id = v_product and branch_slug = 'bacoor' and size_key = '') - n,
    'owner_transfer_to_delta', (select coalesce(sum(qty), 0) from public.product_branch_stock where product_id = v_product and branch_slug = 'batangas' and size_key = '') - n2);

  -- Finance: an expense report with one line, submitted and approved by the Owner.
  select id into v_cat from public.expense_categories order by name limit 1;
  insert into public.expense_reports (branch, period_start, period_end, status, title)
  values ('batangas', current_date, current_date, 'draft', '[E2E] flow proof') returning id into v_report;
  insert into public.expense_report_lines (report_id, category_id, amount_minor) values (v_report, v_cat, 12345);
  perform pg_temp.as_user(v_owner);
  begin
    perform public.submit_expense_report(jsonb_build_object('id', v_report));
  exception when others then out := out || jsonb_build_object('owner_submit_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  select status into t from public.expense_reports where id = v_report;
  out := out || jsonb_build_object('owner_expense_report_submitted', t not in ('draft', 'rejected'), 'report_status_after_submit', t);
  perform pg_temp.as_user(v_owner);
  begin
    perform public.review_expense_report(jsonb_build_object('id', v_report, 'action', 'approve'));
  exception when others then out := out || jsonb_build_object('owner_review_msg', sqlerrm);
  end;
  perform pg_temp.as_user(null);
  select status into t from public.expense_reports where id = v_report;
  out := out || jsonb_build_object('owner_expense_report_approved', t in ('approved', 'pending_payment', 'paid'), 'report_status_after_approve', t);

  -- A refer-a-friend reward on a customer's paid detailing sale at Batangas.
  select s.customer_id, s.id into v_ref_customer, v_ref_sale from public.sales s
    join public.sale_line_items li on li.sale_id = s.id join public.services sv on sv.id = li.service_id
   where s.status = 'paid' and sv.referral_eligible and s.customer_id is not null and s.branch = 'batangas'
   order by s.created_at desc limit 1;
  select r.id into v_referral from public.customer_referrals r
   where not exists (select 1 from public.customer_referral_rewards w where w.referral_id = r.id and w.role = 'friend') limit 1;
  if v_ref_sale is null or v_referral is null then
    out := out || jsonb_build_object('reward_setup', 'no paid detailing sale at Batangas or no referral to attach');
  else
    insert into public.customer_referral_rewards (customer_id, referral_id, role, status, expires_at)
    values (v_ref_customer, v_referral, 'friend', 'available', now() + interval '30 days')
    returning id into v_reward;
    -- Crew try first; whatever happens is undone at once (the savepoint of this block), so the Branch Admin gets a clean try.
    perform pg_temp.as_user(v_crew);
    begin
      r := public.claim_referral_reward(v_ref_customer, v_reward, v_ref_sale);
      out := out || jsonb_build_object('crew_claims_reward', case when (r->>'ok')::boolean then 'claimed' else 'not claimed: ' || (r->>'error') end);
      raise exception 'UNDO_CREW_TRY';
    exception when others then
      if sqlerrm <> 'UNDO_CREW_TRY' then out := out || jsonb_build_object('crew_claims_reward', 'refused', 'crew_reward_msg', sqlerrm); end if;
    end;
    perform pg_temp.as_user(v_admin);
    begin
      r := public.claim_referral_reward(v_ref_customer, v_reward, v_ref_sale);
      out := out || jsonb_build_object('admin_claims_reward', case when (r->>'ok')::boolean then 'claimed' else 'not claimed: ' || (r->>'error') end);
    exception when others then out := out || jsonb_build_object('admin_claims_reward', 'refused', 'admin_reward_msg', sqlerrm);
    end;
    perform pg_temp.as_user(null);
  end if;

  raise exception 'PROOF_RESULT %', out::text;
end
$proof$;
`

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: `begin;\n${proof}\nrollback;` }),
})
const body = await res.text()
let message = body
try { message = JSON.parse(body).message ?? body } catch { /* not JSON: shown raw below */ }
const m = message.match(/PROOF_RESULT (\{.*\})\s*\nCONTEXT:/s) || message.match(/PROOF_RESULT (\{.*\})/s)
if (!m) {
  console.log('No proof result. Raw answer:', message.slice(0, 1500))
  process.exitCode = 1
} else {
  const out = JSON.parse(m[1])
  const v = flowContractsVerdict(out)
  for (const c of v.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.key} = ${JSON.stringify(c.got)}${c.ok ? '' : ` (wanted ${JSON.stringify(c.want)})`}`)
  const notes = Object.entries(out).filter(([k]) => k.endsWith('_msg') || k.startsWith('report_status') || k === 'reward_setup' || k === 'error')
  for (const [k, val] of notes) console.log(`info  ${k}: ${val}`)
  console.log(v.ok ? 'all flows passed; nothing was saved (rolled back)' : `${v.failed.length} check(s) failed; nothing was saved (rolled back)`)
  process.exitCode = v.ok ? 0 : 1
}
