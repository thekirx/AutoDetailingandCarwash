begin;

-- D-048: finish 20261222140000_rls_helper_subselects. Three read policies still call a helper once PER ROW.
--
-- Measured on production (26 Dec 2026, real QA sessions through the public API):
--   crew_kpi_summary   team lead 8.1 s (hits the 8 s statement limit, so the read FAILS), investor 3.7 s
--   queue_assignments  team lead 5.0 s, investor 2.0 s (1,000 rows)
--   staff_attendance   1.0-1.7 s for every role (1,000 rows)
--   bookings           investor 0.85 s
-- Each per-row helper looks up staff_profiles again: 13.9 million scans of a 53-row table since June.
--
-- Nothing about WHO may read WHAT changes:
--   * can_read_queue_assignment(staff_id, booking_id) for a team lead is "a booking at my branch"; it is now an
--     inline EXISTS on bookings with current_user_branch() computed once. A team lead can read every booking
--     (bookings_select lets 'team_lead' through), so the inline read sees the same rows the function did.
--   * staff_is_assigned_to_booking(id) becomes a membership test against the caller's own open assignments,
--     computed once (my_active_assignment_booking_ids(), same filter: own staff_id, status pending/active).
--   * user_has_branch_access(branch) and can_manage_branch(branch_slug) become membership tests against the
--     cached accessible_branch_slugs() / manageable_branch_slugs() lists. Those lists are the slugs of
--     public.branches for which the per-row test is true, and bookings.branch and staff_attendance.branch_slug
--     are foreign keys to public.branches (0 orphan values on 26 Dec), so the tests are the same. NULL fails both.
--   * ALTER POLICY ... USING only: roles, commands and write checks are untouched; there is never a moment with no policy.
-- Proven on production with scripts/rls-visibility-snapshot.mjs: 18 QA accounts x 5 tables, same row ids before and after.
-- It refuses to run unless every policy still has exactly the text it was written against.

do $guard$
declare
  v_fn text;
  v_policy record;
  v_hash text;
begin
  -- Wrapping a helper in (select ...) is only the same value if it is STABLE; a missing one would fail on the first row read.
  foreach v_fn in array array[
    'is_admin', 'is_investor', 'is_team_lead', 'current_user_role', 'current_user_branch',
    'accessible_branch_slugs', 'manageable_branch_slugs'
  ] loop
    if not exists (
      select 1 from pg_proc
      where pronamespace = 'public'::regnamespace and proname = v_fn and provolatile = 's'
    ) then
      raise exception 'public.% is missing or not STABLE; refusing to rewrite policies that depend on it', v_fn;
    end if;
  end loop;

  for v_policy in
    select * from (values
      ('bookings',          'bookings_select',                             '0c5c0cc15f44a14d75adaf3aa660151c'),
      ('queue_assignments', 'Authorized users can read queue assignments', '64870c54fb9b18cd8eb4fb45ba023b8e'),
      ('staff_attendance',  'staff_attendance_select',                     '465ff407e3f13e52ff7c914c1481874f')
    ) as t(tbl, pol, expected_md5)
  loop
    select md5(qual) into v_hash from pg_policies
    where schemaname = 'public' and tablename = v_policy.tbl and policyname = v_policy.pol;
    if v_hash is null then
      raise exception 'policy % on public.% is missing; refusing to continue', v_policy.pol, v_policy.tbl;
    end if;
    if v_hash <> v_policy.expected_md5 then
      raise exception 'policy % on public.% is not the text this migration was written against (already applied, or edited since); refusing to continue', v_policy.pol, v_policy.tbl;
    end if;
  end loop;
end;
$guard$;

create or replace function public.my_active_assignment_booking_ids()
returns setof uuid
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $$
  select qa.booking_id from public.queue_assignments qa
  where qa.staff_id = (select auth.uid()) and qa.status in ('pending', 'active') and qa.booking_id is not null
$$;
revoke all on function public.my_active_assignment_booking_ids() from public, anon;
grant execute on function public.my_active_assignment_booking_ids() to authenticated;

alter policy bookings_select on public.bookings using (
  (customer_id = (select auth.uid()))
  or ((select current_user_role()) = any (array['admin'::text, 'team_lead'::text, 'marketing'::text, 'sales'::text]))
  or (
    ((select current_user_role()) = any (array['staff'::text, 'detailer'::text, 'video_editor'::text]))
    and (branch = any ((select accessible_branch_slugs())::text[]))
  )
  or (branch = any ((select manageable_branch_slugs())::text[]))
  or (id in (select public.my_active_assignment_booking_ids()))
  or ((select is_investor()) and (branch = any ((select accessible_branch_slugs())::text[])))
);

alter policy "Authorized users can read queue assignments" on public.queue_assignments using (
  (staff_id = (select auth.uid()))
  or (select is_admin())
  or ((select current_user_role()) = 'operations_lead'::text)
  or (
    (select is_investor())
    and exists (
      select 1 from public.bookings b
      where b.id = queue_assignments.booking_id
        and b.branch = any ((select accessible_branch_slugs())::text[])
    )
  )
  or (
    (select is_team_lead())
    and exists (
      select 1 from public.bookings b
      where b.id = queue_assignments.booking_id
        and b.branch = (select current_user_branch())
    )
  )
);

alter policy staff_attendance_select on public.staff_attendance using (
  (staff_id = (select auth.uid()))
  or (branch_slug = any ((select manageable_branch_slugs())::text[]))
);

commit;
