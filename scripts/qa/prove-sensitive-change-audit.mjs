/**
 * Live proof of the change audit (D-105, 20261228140000_sensitive_change_audit.sql), with nothing saved.
 * One production transaction that always ends in an error: it applies the migration (if not applied yet), then,
 * acting as real people, makes changes and counts what lands in audit_logs. Postgres throws everything away at the end.
 *   node scripts/qa/prove-sensitive-change-audit.mjs
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const token = readFileSync(join(homedir(), '.hakum-qa', 'supabase-pat.txt'), 'utf8').trim()
const migration = readFileSync(join(root, 'supabase', 'migrations', '20261228140000_sensitive_change_audit.sql'), 'utf8')
  .replace(/^\s*begin;\s*$/m, '')
  .replace(/^\s*commit;\s*$/m, '')

const applied = (await query("select to_regprocedure('public.audit_sensitive_change()') is not null a"))[0]?.a === true

const sql = `begin;
create function pg_temp.as_user(p uuid) returns void language plpgsql as $f$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  if p is not null then execute 'set local role authenticated'; end if;
end $f$;
create function pg_temp.audits() returns int language sql as $f$ select count(*)::int from public.audit_logs where action like 'change.%' and summary not like '%[E2E] before%' $f$;
create function pg_temp.run(sql text, p uuid) returns int language plpgsql as $f$
declare n int;
begin
  perform pg_temp.as_user(p);
  begin
    execute sql;
    get diagnostics n = row_count;
  exception when others then n := -1;
  end;
  perform pg_temp.as_user(null);
  return n;
end $f$;
${applied ? '' : migration}
create temp table proof_out (k text, v jsonb);
do $p$
declare
  lucy uuid := (select id from public.staff_profiles where role = 'assistant_super_admin' and is_active order by created_at limit 1);
  owner uuid := (select id from public.staff_profiles where role = 'BossMich' and is_active order by created_at limit 1);
  tl uuid := (select id from public.staff_profiles where role = 'team_lead' and is_active order by created_at limit 1);
  crew uuid := (select id from public.staff_profiles where role = 'staff' and is_active order by created_at limit 1);
  base int := pg_temp.audits();
  n int;
  row_json jsonb;
begin
  -- 1. An assistant owner flips the inventory lock.
  n := pg_temp.run($s$update public.app_settings set value = coalesce(value, '{}'::jsonb) || jsonb_build_object('proof', true) where key = 'inventory_crud_lock'$s$, lucy);
  insert into proof_out values ('lucy lock rows', to_jsonb(n));
  select to_jsonb(a) - 'id' into row_json from public.audit_logs a where action like 'change.%' and entity_type = 'app_settings' limit 1;
  insert into proof_out values ('lucy lock audits', to_jsonb(pg_temp.audits() - base)), ('lucy lock record', row_json);
  base := pg_temp.audits();
  -- 2. The Owner changes a crew member's phone (not a rights column): no record.
  n := pg_temp.run(format($s$update public.staff_profiles set phone = '09000000000' where id = %L$s$, crew), owner);
  insert into proof_out values ('owner phone rows', to_jsonb(n)), ('owner phone audits', to_jsonb(pg_temp.audits() - base));
  base := pg_temp.audits();
  -- 3. The Owner changes the assistant owner's grants: one record, grants only.
  n := pg_temp.run(format($s$update public.staff_profiles set permission_grants = coalesce(permission_grants, '{}'::jsonb) || '{"proof": true}'::jsonb, phone = '09000000001' where id = %L$s$, lucy), owner);
  select a.meta into row_json from public.audit_logs a where action like 'change.%' and entity_type = 'staff_profiles' limit 1;
  insert into proof_out values ('owner grants rows', to_jsonb(n)), ('owner grants audits', to_jsonb(pg_temp.audits() - base)), ('owner grants meta keys', to_jsonb((select array_agg(k order by k) from jsonb_object_keys(row_json -> 'new') k)));
  base := pg_temp.audits();
  -- 4. A Team Lead tries the lock: refused, no record.
  n := pg_temp.run($s$update public.app_settings set value = coalesce(value, '{}'::jsonb) || jsonb_build_object('tl', true) where key = 'inventory_crud_lock'$s$, tl);
  insert into proof_out values ('tl lock rows', to_jsonb(n)), ('tl lock audits', to_jsonb(pg_temp.audits() - base));
  base := pg_temp.audits();
  -- 5. No signed-in person (server, scheduled job): no record.
  n := pg_temp.run($s$update public.app_settings set value = coalesce(value, '{}'::jsonb) || jsonb_build_object('job', true) where key = 'inventory_crud_lock'$s$, null);
  insert into proof_out values ('job rows', to_jsonb(n)), ('job audits', to_jsonb(pg_temp.audits() - base));
  -- 6. The function cannot be called by the browser roles.
  insert into proof_out values
    ('anon can execute', to_jsonb(has_function_privilege('anon', 'public.audit_sensitive_change()', 'execute'))),
    ('authenticated can execute', to_jsonb(has_function_privilege('authenticated', 'public.audit_sensitive_change()', 'execute'))),
    ('triggers', to_jsonb((select count(*) from pg_trigger where tgname = 'audit_sensitive_change')));
end $p$;
do $x$ begin raise exception 'PROOF_RESULT %', (select jsonb_object_agg(k, v) from proof_out)::text; end $x$;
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
const rec = out['lucy lock record'] || {}
check(out['lucy lock rows'] === 1 && out['lucy lock audits'] === 1, `assistant owner changes the inventory lock: ${out['lucy lock rows']} row, ${out['lucy lock audits']} audit record`)
check(rec.actor_role === 'assistant_super_admin' && rec.entity_type === 'app_settings' && rec.entity_id === 'inventory_crud_lock' && rec.action === 'change.update',
  `the record names who, where and what: ${rec.actor_role} · ${rec.action} · ${rec.entity_type} ${rec.entity_id} · "${rec.summary}"`)
check(JSON.stringify(rec.meta?.changed) === '["value"]' && rec.meta?.new?.value?.proof === true && rec.meta?.old?.value?.proof === undefined, 'it holds the old and new value of the changed column only')
check(out['owner phone rows'] === 1 && out['owner phone audits'] === 0, `a phone change is not recorded: ${out['owner phone rows']} row, ${out['owner phone audits']} records`)
check(out['owner grants rows'] === 1 && out['owner grants audits'] === 1 && JSON.stringify(out['owner grants meta keys']) === '["permission_grants"]',
  `a grant change is recorded, grants only (phone left out): ${out['owner grants audits']} record, columns ${JSON.stringify(out['owner grants meta keys'])}`)
check(out['tl lock rows'] <= 0 && out['tl lock audits'] === 0, `a Team Lead is refused and leaves no record: ${out['tl lock rows'] === -1 ? 'refused' : `${out['tl lock rows']} rows`}, ${out['tl lock audits']} records`)
check(out['job rows'] === 1 && out['job audits'] === 0, `a change with no signed-in person is not recorded here: ${out['job audits']} records`)
check(out['anon can execute'] === false && out['authenticated can execute'] === false, 'the browser roles cannot call the audit function')
check(out.triggers === 17, `17 tables are watched: ${out.triggers}`)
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
