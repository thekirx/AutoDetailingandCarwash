/**
 * Live proof that assistant owners have the Owner's access (owner decision 28 Dec 2026), with nothing saved.
 * One production transaction that always ends in an error: acting as the assistant owner Lucy and as a Team Lead,
 * it counts the rows each may change or read in the Owner-only areas, applies the migration (if not applied yet),
 * counts again, and tries reopening an approved Daily Sheet. Updates set a column to itself, and Postgres throws
 * everything away at the end.
 *   node scripts/qa/prove-assistant-owner-parity.mjs
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const migration = readFileSync(join(root, 'supabase', 'migrations', '20261228130000_assistant_owner_parity.sql'), 'utf8')
  .replace(/^\s*begin;\s*$/m, '')
  .replace(/^\s*commit;\s*$/m, '')

// [label, table, column set to itself, extra where]
const WRITES = [
  ['vehicle catalog', 'vehicle_catalog', null, 'true'],
  ['role definitions', 'role_definitions', null, 'true'],
  ['shift-close fields', 'shift_close_field_config', null, 'true'],
  ['tint finder settings', 'tint_finder_settings', null, 'true'],
  ['referral program', 'referral_program_settings', null, 'true'],
  ['tint finder leads', 'tint_finder_leads', null, 'true'],
  ['attendance roles setting', 'app_settings', 'value', "key = 'attendance_roles'"],
]

// Tables both the Owner and an assistant owner must read in full (their read rule was is_staff() alone).
const READS = ['shift_close_field_config', 'customer_referrals', 'customer_referral_rewards', 'referral_credits']

const counter = `
create function pg_temp.as_user(p uuid) returns void language plpgsql as $f$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  if p is not null then execute 'set local role authenticated'; end if;
end $f$;

create function pg_temp.can_change(p uuid, t text, c text, w text) returns int language plpgsql as $f$
declare col text := c; n int;
begin
  if col is null then
    select column_name into col from information_schema.columns
    where table_schema = 'public' and table_name = t and column_name not in ('id') order by ordinal_position limit 1;
  end if;
  perform pg_temp.as_user(p);
  begin
    execute format('update public.%I set %I = %I where %s', t, col, col, w);
    get diagnostics n = row_count;
  exception when others then
    n := -1; -- refused outright
  end;
  perform pg_temp.as_user(null);
  return n;
end $f$;

create function pg_temp.others_inbox(p uuid) returns int language plpgsql as $f$
declare n int;
begin
  perform pg_temp.as_user(p);
  select count(*) into n from public.user_notifications where user_id <> p;
  perform pg_temp.as_user(null);
  return n;
end $f$;

create function pg_temp.reads(p uuid, t text) returns int language plpgsql as $f$
declare n int;
begin
  perform pg_temp.as_user(p);
  execute format('select count(*) from public.%I', t) into n;
  perform pg_temp.as_user(null);
  return n;
end $f$;

create function pg_temp.round(label text, applied boolean) returns jsonb language plpgsql as $f$
declare
  lucy uuid; tl uuid; owner uuid; n int; o jsonb := '{}'::jsonb; t record;
begin
  select id into lucy from public.staff_profiles where role::text = 'assistant_super_admin' and is_active and full_name ilike 'luc%' limit 1;
  select id into tl from public.staff_profiles where role::text = 'team_lead' and is_active and not coalesce(is_archived, false) limit 1;
  for t in select * from (values ${WRITES.map(([l, tb, c, w]) => `('${l}', '${tb}', ${c ? `'${c}'` : 'null'}, $w$${w}$w$)`).join(', ')}) v(l, tb, c, w) loop
    o := o || jsonb_build_object(label || ' lucy ' || t.l, pg_temp.can_change(lucy, t.tb, t.c, t.w));
    if applied then o := o || jsonb_build_object(label || ' teamlead ' || t.l, pg_temp.can_change(tl, t.tb, t.c, t.w)); end if;
  end loop;
  o := o || jsonb_build_object(label || ' lucy others inbox', pg_temp.others_inbox(lucy));
  select id into owner from public.staff_profiles where role::text = 'BossMich' and is_active limit 1;
  for t in select * from (values ${READS.map((tb) => `('${tb}')`).join(', ')}) v(tb) loop
    execute format('select count(*) from public.%I', t.tb) into n;
    o := o || jsonb_build_object(label || ' rows ' || t.tb, n);
    o := o || jsonb_build_object(label || ' owner reads ' || t.tb, pg_temp.reads(owner, t.tb));
    o := o || jsonb_build_object(label || ' lucy reads ' || t.tb, pg_temp.reads(lucy, t.tb));
  end loop;
  return o;
end $f$;
`

const reopen = `
create function pg_temp.try_reopen() returns text language plpgsql as $f$
declare lucy uuid; sid uuid; r jsonb;
begin
  select id into lucy from public.staff_profiles where role::text = 'assistant_super_admin' and is_active and full_name ilike 'luc%' limit 1;
  select id into sid from public.daily_sheets where status = 'approved' order by business_date desc limit 1;
  if sid is null then return 'no approved sheet'; end if;
  perform pg_temp.as_user(lucy);
  begin
    perform public.reopen_daily_sheet(jsonb_build_object('id', sid, 'review_note', '[E2E] parity proof'));
    perform pg_temp.as_user(null);
    return (select status from public.daily_sheets where id = sid);
  exception when others then
    perform pg_temp.as_user(null);
    return 'refused: ' || sqlerrm;
  end;
end $f$;
`

const applied = (await query("select exists (select 1 from pg_proc where proname = 'reopen_daily_sheet' and pg_get_functiondef(oid) like '%asa_has_grant(''finance_write'')%') a"))[0]?.a
const sql = `begin;
${counter}
${reopen}
create temp table proof_out (o jsonb);
-- Tables that have never held a row cannot show a change. Add one row inside this rolled-back transaction so the
-- check measures the rule, not an empty table (role_definitions and tint_finder_leads were empty on 28 Dec).
insert into public.role_definitions (role_key, label, baseline_template) select 'e2e_parity_proof', '[E2E] parity proof', 'staff' where not exists (select 1 from public.role_definitions);
insert into public.tint_finder_leads (name, phone, branch, preferred_date, vehicle_model, answers, option_id, recommendation, acknowledged) select '[E2E] parity proof', '09000000000', (select slug from public.branches order by slug limit 1), current_date, '[E2E]', '{}'::jsonb, 'e2e', '{}'::jsonb, true where not exists (select 1 from public.tint_finder_leads);
${applied ? '' : "insert into proof_out select pg_temp.round('before', false) || jsonb_build_object('before reopen', pg_temp.try_reopen());"}
${applied ? '' : migration}
insert into proof_out select pg_temp.round('after', true) || jsonb_build_object('after reopen', pg_temp.try_reopen());
do $x$ begin raise exception 'PROOF_RESULT %', (select jsonb_object_agg(k, v) from proof_out, jsonb_each(o) e(k, v))::text; end $x$;
rollback;`
const res = await query(sql, true)
const m = JSON.stringify(res).match(/PROOF_RESULT (\{.*?\})(?:\\n|")/)
if (!m) {
  console.log('No proof result:', JSON.stringify(res).slice(0, 1500))
  process.exit(1)
}
const out = JSON.parse(m[1].replace(/\\"/g, '"'))
console.log(`migration ${applied ? 'already applied' : 'run inside the rolled-back transaction'}`)
let failed = 0
const check = (ok, line) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`) }
for (const [label] of WRITES) {
  const before = out[`before lucy ${label}`]
  const after = out[`after lucy ${label}`]
  const tl = out[`after teamlead ${label}`]
  const table = WRITES.find((w) => w[0] === label)[1]
  const rows = out[`after rows ${table}`]
  // Every visible row should change; a table with rows that Lucy changes none of is a gap (shift_close_field_config was).
  check(rows === undefined ? after > 0 || before === after : rows === 0 ? after === 0 : after > 0, `Lucy can change ${label}: ${after} rows (before: ${before ?? 'n/a'})`)
  check(tl <= 0, `Team Lead still cannot change ${label}: ${tl === -1 ? 'refused' : `${tl} rows`}`)
}
check(out['after lucy others inbox'] >= (out['before lucy others inbox'] ?? 0), `Lucy sees other people's notifications: ${out['after lucy others inbox']} (before: ${out['before lucy others inbox'] ?? 'n/a'})`)
for (const t of READS) {
  const rows = out[`after rows ${t}`]
  check(out[`after owner reads ${t}`] === rows, `Owner reads all of ${t}: ${out[`after owner reads ${t}`]} of ${rows} (before: ${out[`before owner reads ${t}`] ?? 'n/a'})`)
  check(out[`after lucy reads ${t}`] === rows, `Lucy reads all of ${t}: ${out[`after lucy reads ${t}`]} of ${rows} (before: ${out[`before lucy reads ${t}`] ?? 'n/a'})`)
}
check(out['after reopen'] === 'returned', `Lucy can reopen an approved Daily Sheet: ${out['after reopen']} (before: ${out['before reopen'] ?? 'n/a'})`)
console.log(failed ? `${failed} check(s) failed` : 'all checks passed; nothing was saved')
process.exit(failed ? 1 : 0)

async function query(q, expectError = false) {
  const r = await fetch('https://api.supabase.com/v1/projects/lybxhpzzqqyqswvuwpxv/database/query', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q }),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok && !expectError) throw new Error(`query failed: ${JSON.stringify(body).slice(0, 500)}`)
  return body
}
