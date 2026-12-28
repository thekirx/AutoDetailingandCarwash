begin;

-- D-094 (27 Dec 2026): the Owner's "network geofence and shifts" save on Crew → Attendance settings runs
--   update public.branches set geofence_radius_m, shift_start, shift_end, updated_at ...
-- but signed-in users have no UPDATE right on branches and no UPDATE policy exists, so every save fails with
-- "permission denied for table branches". Found by scripts/qa/frontend-write-policy-audit.mjs.
--
-- Fix, security invoker (no new function that skips row-level security):
--   * UPDATE right on only the four attendance columns (names, addresses, map pins, active state stay
--     behind the existing admin functions update_branch / set_branch_hours);
--   * one UPDATE policy that matches the screen's canEditAttendanceSettings: the Owner, or an Assistant
--     Super Admin whose "branches" grant is on. USING and WITH CHECK are the same, so a row can neither be
--     reached nor left in a state outside that rule. The existing radius check (20 to 5000 m) still applies.
-- Revert: scripts/rollback/20261227120000_branch_attendance_settings_write.revert.sql

-- Refuse to run on a database that is not the one this was written against: the four columns must exist and
-- branches must have no other UPDATE policy (one would mean someone already changed who may edit branches).
do $guard$
declare
  missing int;
  other_update int;
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'is_super_admin' and p.pronargs = 0
  ) then
    raise exception 'public.is_super_admin() is missing; the policy below would deny or fail on the first row';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'asa_has_grant' and p.pronargs = 1
  ) then
    raise exception 'public.asa_has_grant(text) is missing; the policy below would deny or fail on the first row';
  end if;
  select 4 - count(*) into missing from information_schema.columns
   where table_schema = 'public' and table_name = 'branches'
     and column_name in ('geofence_radius_m', 'shift_start', 'shift_end', 'updated_at');
  if missing <> 0 then
    raise exception 'D-094: branches is missing % attendance column(s); not applying', missing;
  end if;
  select count(*) into other_update from pg_policies
   where schemaname = 'public' and tablename = 'branches' and cmd in ('UPDATE', 'ALL')
     and policyname <> 'branches_update_attendance_settings';
  if other_update <> 0 then
    raise exception 'D-094: branches already has % other UPDATE policy(ies); read them before applying', other_update;
  end if;
end
$guard$;

grant update (geofence_radius_m, shift_start, shift_end, updated_at) on public.branches to authenticated;

drop policy if exists branches_update_attendance_settings on public.branches;
create policy branches_update_attendance_settings on public.branches
  for update to authenticated
  using ((select public.is_super_admin()) or (select public.asa_has_grant('branches')))
  with check ((select public.is_super_admin()) or (select public.asa_has_grant('branches')));

commit;
