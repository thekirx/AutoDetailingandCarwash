/**
 * Live proof that every database function checks who is calling. One transaction on production that always ends in a
 * rollback, acting as real accounts the way PostgREST runs a signed-in call (request.jwt.claims + role authenticated):
 *   1. every security-definer function signed-in users may run, called as a customer with empty arguments: only the
 *      helpers on CUSTOMER_MAY_CALL (scripts/qa/rpcGuardProof.mjs) may answer normally;
 *   2. functions that change data, called with real inputs as the wrong role: refused; the Owner keeps branch archive.
 * Found D-122, D-123, D-124 on 31 Dec 2026. Nothing is saved; nobody is texted.
 *   node scripts/prove-rpc-guards.mjs        (reads the token from ~/.hakum-qa/supabase-pat.txt)
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { rpcGuardVerdict } from './qa/rpcGuardProof.mjs'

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
  sweep jsonb := '[]'; targeted jsonb := '[]'; who record; fn record; c record; res text; st text; msg text;
  v_customer uuid; v_sale uuid; v_product uuid;
begin
  set local statement_timeout = '90s';
  -- A signed-in customer with no staff profile.
  select u.id into v_customer from auth.users u
   where coalesce(u.raw_app_meta_data->>'role', u.raw_user_meta_data->>'role') = 'customer'
     and not exists (select 1 from public.staff_profiles s where s.id = u.id) limit 1;
  select id into v_sale from public.sales where branch = 'bacoor' and status = 'paid' order by created_at desc limit 1;
  select id into v_product from public.products where coalesce(stock_group, '') <> '' limit 1;
  if v_customer is null or v_sale is null then raise exception 'PROOF_RESULT {"error":"no customer account or Bacoor sale to probe with"}'; end if;

  perform pg_temp.as_user(v_customer);
  for fn in
    select p.proname, (select string_agg('null::' || format_type(t, null), ',' order by o) from unnest(p.proargtypes::oid[]) with ordinality u(t, o)) args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.prokind = 'f' and pg_get_function_result(p.oid) <> 'trigger'
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    begin
      execute format('select (public.%I(%s))::text', fn.proname, coalesce(fn.args, '')) into res; st := 'ok'; msg := left(coalesce(res, 'null'), 60);
    exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text; msg := left(msg, 80);
    end;
    sweep := sweep || jsonb_build_array(jsonb_build_array('customer', fn.proname, st, msg));
  end loop;
  perform pg_temp.as_user(null);

  for who in select * from (values
      ('customer', v_customer),
      ('crew', (select id from auth.users where email = 'qa.crew.dasmarinas@hakumautocare.com')),
      ('investor', (select id from auth.users where email = 'qa.investor.dasmarinas@hakumautocare.com')),
      ('admin_dasmarinas', (select id from auth.users where email = 'qa.admin.dasmarinas@hakumautocare.com')),
      ('owner', (select id from public.staff_profiles where role = 'BossMich' and is_active limit 1))) v(role, uid)
  loop
    for c in select * from (values
      ('audit_write', $q$select public.write_audit_event('probe', 'probe', null, '[E2E] rpc guard probe', null)::text$q$),
      ('stock_group', format('select public.sync_product_stock_group(%L)::text', v_product)),
      ('reopen_imus', $q$select (public.reactivate_branch('imus')).is_active::text$q$),
      ('archive_batangas', $q$select (public.archive_branch('batangas')).is_archived::text$q$),
      ('ask_void_bacoor_sale', format('select public.request_sale_void(%L, %L)::text', v_sale, '[E2E] rpc guard probe')),
      ('sheet_save_bacoor', $q$select public.save_daily_sheet(jsonb_build_object('branch', 'bacoor', 'business_date', '2099-01-02'))::text$q$)
    ) v(name, call)
    loop
      perform pg_temp.as_user(who.uid);
      begin
        execute c.call into res; st := 'ok'; msg := left(coalesce(res, 'null'), 60);
      exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text; msg := left(msg, 80);
      end;
      perform pg_temp.as_user(null);
      targeted := targeted || jsonb_build_array(jsonb_build_array(who.role, c.name, st, msg));
    end loop;
  end loop;
  raise exception 'PROOF_RESULT %', jsonb_build_object('sweep', sweep, 'targeted', targeted)::text;
end
$proof$;
`

const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: `begin;\n${proof}\nrollback;` }),
})
const body = await r.text()
let message = body
try { message = JSON.parse(body).message ?? body } catch { /* not JSON: show it raw below */ }
const m = message.match(/PROOF_RESULT (\{.*\})\s*\nCONTEXT:/s) || message.match(/PROOF_RESULT (\{.*\})/s)
if (!m) {
  console.log('No proof result. Raw answer:', body.slice(0, 1500))
  process.exitCode = 1
} else {
  const out = JSON.parse(m[1])
  if (out.error) {
    console.log('FAIL ', out.error)
    process.exitCode = 1
  } else {
    const v = rpcGuardVerdict(out)
    for (const c of v.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.key} = ${JSON.stringify(c.got)}${c.ok ? '' : ` (wanted ${JSON.stringify(c.want)})`}`)
    console.log(`info  ${out.sweep.length} functions called as a customer; nothing was saved (rolled back)`)
    console.log(v.ok ? 'all checks passed' : `${v.failed.length} check(s) failed`)
    process.exitCode = v.ok ? 0 : 1
  }
}
