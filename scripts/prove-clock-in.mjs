/**
 * E06 live proof of the clock-in rules at Dasmariñas, with nothing saved. One transaction on production that always
 * ends in a rollback, acting as the QA Crew A Dasmariñas account (request.jwt.claims + role authenticated, the way
 * PostgREST runs a signed-in call). It calls the real `geo_clock_in` with fixes shaped like a phone's and checks the
 * server's rules; it does not fake a phone's GPS and does not get around any check:
 *   89 m from the pin -> refused · a Bacoor clock-in -> refused · typed coordinates, an exact pin copy, an automated
 *   browser and a fix with no accuracy -> blocked with an alert to the Owner and Branch Admin · 7 m from the pin ->
 *   accepted as source "geo" · tapping twice -> one attendance row for the day.
 * The alerts and the attendance row are thrown away with the transaction, so nobody is texted and payroll is untouched.
 *   node scripts/prove-clock-in.mjs        (reads the token from ~/.hakum-qa/supabase-pat.txt)
 * Exit 1 on any failed check. Whether a real phone's GPS lands inside 20 m stays a person's check (E06).
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { clockInVerdict } from './qa/clockInProof.mjs'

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
  out jsonb := '{}'::jsonb;
  v_crew uuid; v_pin_lat float8; v_pin_lng float8; v_today date := (now() at time zone 'Asia/Manila')::date;
  r jsonb; v_n int; v_alerts_before int; v_bells_before int;
begin
  select id into v_crew from public.staff_profiles where full_name like 'QA Crew A Dasmari%' and is_active and not coalesce(is_archived, false) limit 1;
  if v_crew is null then raise exception 'PROOF_RESULT {"error":"no QA Crew A Dasmarinas account"}'; end if;
  select latitude, longitude into v_pin_lat, v_pin_lng from public.branches where slug = 'dasmarinas';
  select count(*) into v_alerts_before from public.attendance_location_alerts;
  select count(*) into v_bells_before from public.user_notifications where kind = 'attendance_location_alert';
  select count(*) into v_n from public.staff_attendance where staff_id = v_crew and attendance_date = v_today;
  out := out || jsonb_build_object('rows_before', v_n);

  perform pg_temp.as_user(v_crew);

  -- 89 m north of the pin, a believable device fix: refused by the geofence (the radius is 20 m).
  begin
    r := public.geo_clock_in('dasmarinas', v_pin_lat + 0.0008013, v_pin_lng + 0.0000127, 12.5, '{}');
    out := out || jsonb_build_object('outside_refused', false, 'outside_answer', r);
  exception when others then
    out := out || jsonb_build_object('outside_refused', sqlerrm like 'Outside geofence%', 'outside_msg', sqlerrm);
  end;

  -- A Dasmariñas account at Bacoor: not assigned there.
  begin
    r := public.geo_clock_in('bacoor', 14.4075665 + 0.0000123, 120.977126 + 0.0000231, 9.5, '{}');
    out := out || jsonb_build_object('other_branch_refused', false);
  exception when others then
    out := out || jsonb_build_object('other_branch_refused', sqlerrm like '%not assigned%', 'other_branch_msg', sqlerrm);
  end;

  -- Typed coordinates (5 decimals), an exact pin copy, an automated browser, a fix with no accuracy: each blocked.
  r := public.geo_clock_in('dasmarinas', 14.35964, 120.98143, 10, '{}');
  out := out || jsonb_build_object('typed_blocked', (r->>'ok') = 'false' and r->'reasons' ? 'low_precision');
  r := public.geo_clock_in('dasmarinas', v_pin_lat, v_pin_lng, 10, '{}');
  out := out || jsonb_build_object('pin_copy_blocked', (r->>'ok') = 'false' and r->'reasons' ? 'pin_match');
  r := public.geo_clock_in('dasmarinas', v_pin_lat + 0.0000532, v_pin_lng + 0.0000317, 10, '{automation}');
  out := out || jsonb_build_object('automation_blocked', (r->>'ok') = 'false' and r->'reasons' ? 'automation');
  r := public.geo_clock_in('dasmarinas', v_pin_lat + 0.0000532, v_pin_lng + 0.0000317, null, '{}');
  out := out || jsonb_build_object('no_accuracy_blocked', (r->>'ok') = 'false' and r->'reasons' ? 'no_accuracy');

  perform pg_temp.as_user(null);
  select count(*) into v_n from public.user_notifications where kind = 'attendance_location_alert';
  out := out || jsonb_build_object('owner_told_of_tamper', v_n > v_bells_before, 'bells_added', v_n - v_bells_before,
    'alerts_added', (select count(*) from public.attendance_location_alerts) - v_alerts_before);

  -- 7 m from the pin, 7-decimal fix with an accuracy radius, like a phone: accepted. Tap twice.
  perform pg_temp.as_user(v_crew);
  r := public.geo_clock_in('dasmarinas', 14.3596951, 120.9814575, 12.0, '{}');
  out := out || jsonb_build_object('inside_ok', (r->>'ok') = 'true', 'inside_status', r->>'status');
  r := public.geo_clock_in('dasmarinas', 14.3596957, 120.9814571, 11.0, '{}');
  perform pg_temp.as_user(null);
  select count(*) into v_n from public.staff_attendance where staff_id = v_crew and attendance_date = v_today;
  out := out || jsonb_build_object('rows_today', v_n, 'one_row_after_two_taps', v_n = 1);
  out := out || jsonb_build_object('inside_source', (select source from public.staff_attendance where staff_id = v_crew and attendance_date = v_today));
  raise exception 'PROOF_RESULT %', out::text;
end
$proof$;
`

const res = await query(`begin;\n${proof}\nrollback;`)
const msg = JSON.stringify(res)
const m = msg.match(/PROOF_RESULT (\{.*?\})(?:\\n|")/)
if (!m) {
  console.log('No proof result. Raw answer:', msg.slice(0, 1500))
  process.exitCode = 1
} else {
  const out = JSON.parse(m[1].replace(/\\"/g, '"'))
  const v = clockInVerdict(out)
  for (const c of v.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.key} = ${JSON.stringify(c.got)}${c.ok ? '' : ` (wanted ${JSON.stringify(c.want)})`}`)
  console.log(`info  rows before ${out.rows_before} · bells added ${out.bells_added} · alerts added ${out.alerts_added} · outside: ${out.outside_msg || out.outside_answer} · bacoor: ${out.other_branch_msg}`)
  console.log(v.ok ? 'all checks passed; nothing was saved (the transaction was rolled back)' : `${v.failed.length} check(s) failed`)
  process.exitCode = v.ok ? 0 : 1
}

async function query(q) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q }),
  })
  return r.json().catch(() => ({}))
}
