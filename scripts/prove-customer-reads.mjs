/**
 * Live proof of who may read customers' names and phone numbers (D-125, owner decision 31 Dec 2026: customers are
 * shared across branches). One transaction on production that always rolls back, acting as one real account per role
 * the way PostgREST runs a signed-in call. It only counts rows: nothing is written, nobody is texted.
 *   node scripts/prove-customer-reads.mjs        (reads the token from ~/.hakum-qa/supabase-pat.txt)
 * Expectations and the verdict: scripts/qa/customerReadsProof.mjs (tests/customerReadsProof.test.js).
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { CUSTOMER_READS_EXPECT, customerReadsVerdict } from './qa/customerReadsProof.mjs'

const ref = 'lybxhpzzqqyqswvuwpxv'
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const staffRoles = { owner: 'BossMich', team_lead: 'team_lead', admin: 'admin', marketing: 'marketing', sales: 'sales', operations_lead: 'operations_lead', crew: 'staff', detailer: 'detailer', investor: 'investor', video_editor: 'video_editor' }
for (const role of Object.keys(CUSTOMER_READS_EXPECT)) if (role !== 'customer' && !staffRoles[role]) throw new Error(`no staff role for ${role}`)
const rolesSql = Object.entries(staffRoles).map(([k, v]) => `('${k}', '${v}')`).join(', ')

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
  seen jsonb := '[]'; r record; uid uuid; n_c bigint; n_b bigint; t_c bigint; t_b bigint; v_customer uuid;
begin
  set local statement_timeout = '60s';
  select count(*) into t_c from public.customers;
  select count(*) into t_b from public.booking_contacts;
  -- One active account per staff role; QA accounts first so a real person is used only where no QA one exists.
  for r in select * from (values ${rolesSql}) v(label, role) loop
    select s.id into uid from public.staff_profiles s join auth.users u on u.id = s.id
     where s.role::text = r.role and s.is_active order by (u.email like 'qa.%') desc, s.created_at limit 1;
    if uid is not null then
      perform pg_temp.as_user(uid);
      select count(*) into n_c from public.customers;
      select count(*) into n_b from public.booking_contacts;
      perform pg_temp.as_user(null);
      seen := seen || jsonb_build_array(jsonb_build_array(r.label, n_c, n_b));
    end if;
  end loop;
  -- A signed-in customer: count OTHER customers' rows, which must be none.
  select c.id into v_customer from public.customers c join auth.users u on u.id = c.id
   where not exists (select 1 from public.staff_profiles s where s.id = c.id)
     and exists (select 1 from public.bookings b where b.customer_id = c.id) limit 1;
  if v_customer is not null then
    perform pg_temp.as_user(v_customer);
    select count(*) into n_c from public.customers where id <> v_customer;
    select count(*) into n_b from public.booking_contacts bc join public.bookings b on b.id = bc.id
      where b.customer_id is distinct from v_customer;
    perform pg_temp.as_user(null);
    seen := seen || jsonb_build_array(jsonb_build_array('customer', n_c, n_b));
  end if;
  raise exception 'PROOF_RESULT %', jsonb_build_object('totals', jsonb_build_object('customers', t_c, 'booking_contacts', t_b), 'seen', seen)::text;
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
  const v = customerReadsVerdict(JSON.parse(m[1]))
  for (const c of v.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.key} = ${JSON.stringify(c.got)}${c.ok ? '' : ` (wanted ${JSON.stringify(c.want)})`}`)
  console.log(v.ok ? 'all checks passed (rolled back, nothing saved)' : `${v.failed.length} check(s) failed`)
  process.exitCode = v.ok ? 0 : 1
}
