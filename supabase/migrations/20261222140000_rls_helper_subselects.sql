begin;

-- Make read policies evaluate their role helpers once per query, not once per row.
--
-- Measured on production (22 Dec 2026, real staff sessions, 7k-row tables):
--   expenses            admin 3.3 s, investor 4.5 s, team lead 1.9 s   (the same query is 4 ms as postgres)
--   crew_kpi_summary    investor 9.3 s, team lead 4.3 s
--   vehicles            1.5-1.6 s for admin, team lead and investor
--   customers           investor 0.97 s
-- Cause: these policies call STABLE role helpers (is_super_admin(), current_user_role(),
-- asa_has_grant(...), user_has_branch_access(branch)) directly, so Postgres runs each helper
-- again for every row it checks. `sales_select` already wraps them as (select fn()) and reads
-- in 13 ms, which is the pattern copied here.
--
-- Nothing about WHO may read WHAT changes:
--   * every parameterless helper is wrapped in (select ...) - the same value, computed once;
--   * user_has_branch_access(branch) becomes a membership test against the cached accessible_branch_slugs() list.
--     accessible_branch_slugs() is defined as the slugs of public.branches for which
--     user_has_branch_access(slug) is true, and every branch column touched here is a foreign
--     key to public.branches with no orphan values, so the two are the same test. NULL
--     branches fail both.
--   * ALTER POLICY ... USING changes only the read condition. Roles, commands, write
--     policies and their insert checks are not touched, and there is never a moment with no policy.
-- It is refused unless every policy still has exactly the text it was written against.

do $guard$
declare
  v_fn text;
  v_policy record;
  v_hash text;
begin
  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'is_super_admin'
  ) then
    raise exception 'public.is_super_admin() is missing; refusing to rewrite RLS policies that depend on it';
  end if;

  -- A VOLATILE helper must keep running per row; wrapping it would change what it returns.
  foreach v_fn in array array[
    'is_super_admin', 'is_assistant_super_admin', 'is_admin', 'is_investor', 'is_team_lead',
    'current_user_role', 'current_user_branch', 'asa_has_grant', 'accessible_branch_slugs',
    'manageable_branch_slugs', 'is_operational_staff', 'can_read_queue_assignment',
    'staff_is_assigned_to_booking_vehicle'
  ] loop
    if not exists (
      select 1 from pg_proc
      where pronamespace = 'public'::regnamespace and proname = v_fn and provolatile = 's'
    ) then
      raise exception 'public.% is missing or not STABLE; refusing to wrap it in a sub-select', v_fn;
    end if;
  end loop;

  for v_policy in
    select * from (values
      ('customers',          'customers_select',                             '9e8c03174f13a446ea9602d22a81aa2c'),
      ('expenses',           'expenses_select',                              '003755ae2e349cc2451ed0ae7dd6fc68'),
      ('queue_assignments',  'Authorized users can read queue assignments',  'ce62dfe85f93c161222441cbb0fbbc7e'),
      ('queue_events',       'Queue managers can read branch events',        'd2dfe354e7634aaa164cae7cfd12774f'),
      ('queue_events',       'queue_events_Operational staff select',        'f1df9c48577bb0d84e094efc1c20fda1'),
      ('staff_profiles',     'Authorized users can read staff profiles',     '183552d573fe044a0bea23d033db8d20'),
      ('user_notifications', 'user_notifications_select',                    '7d92c0ac01566e34adccfdef034f94a4'),
      ('vehicles',           'vehicles_select',                              '61e1f760e3808a1b900d662c68f9d8ac')
    ) as t(tbl, pol, expected_md5)
  loop
    select md5(qual) into v_hash
    from pg_policies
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

alter policy expenses_select on public.expenses using (
  (select is_super_admin())
  or (select asa_has_grant('finance_view'::text))
  or (
    ((select current_user_role()) = 'admin'::text)
    and (branch = any ((select accessible_branch_slugs())::text[]))
  )
  or (
    ((select current_user_role()) = 'investor'::text)
    and (branch IS DISTINCT FROM 'hq'::text)
    and (branch = any ((select accessible_branch_slugs())::text[]))
  )
);

alter policy vehicles_select on public.vehicles using (
  (select is_super_admin())
  or (select asa_has_grant('crm'::text))
  or (select asa_has_grant('queue_all'::text))
  or (select asa_has_grant('pos'::text))
  or ((select current_user_role()) = any (array['admin'::text, 'team_lead'::text, 'cashier'::text, 'sales'::text]))
  or (
    ((select current_user_role()) = 'marketing'::text)
    and ((last_branch is null) or (last_branch = any ((select accessible_branch_slugs())::text[])))
  )
  or (
    ((select current_user_role()) = 'staff'::text)
    and staff_is_assigned_to_booking_vehicle(id)
  )
  or ((select current_user_role()) = 'operations_lead'::text)
);

alter policy customers_select on public.customers using (
  (id = (select auth.uid()))
  or ((select current_user_role()) = any (array['admin'::text, 'team_lead'::text, 'BossMich'::text, 'marketing'::text, 'sales'::text, 'operations_lead'::text]))
  or (select asa_has_grant('crm'::text))
  or (select asa_has_grant('queue_all'::text))
  or (select asa_has_grant('pos'::text))
);

alter policy user_notifications_select on public.user_notifications using (
  (user_id = (select auth.uid()))
  or (select is_super_admin())
);

-- can_read_queue_assignment() is the OR of: own assignment, is_admin(), operations_lead, and a
-- team lead on the booking's branch. Each of the first three is now a cheap inline test, and the
-- function (still SECURITY DEFINER, so its booking lookup is unchanged) is only called for a
-- team lead - for every other role it could only ever have returned the first three tests.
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
  or ((select is_team_lead()) and can_read_queue_assignment(staff_id, booking_id))
);

alter policy "Queue managers can read branch events" on public.queue_events using (
  (branch = any ((select manageable_branch_slugs())::text[]))
  or ((select is_investor()) and (branch = any ((select accessible_branch_slugs())::text[])))
);

alter policy "queue_events_Operational staff select" on public.queue_events using (
  (select is_operational_staff())
  and (
    ((select current_user_role()) = any (array['BossMich'::text, 'operations_lead'::text, 'sales'::text, 'marketing'::text]))
    or (branch = any ((select accessible_branch_slugs())::text[]))
  )
);

alter policy "Authorized users can read staff profiles" on public.staff_profiles using (
  (select is_super_admin())
  or (select is_assistant_super_admin())
  or (id = (select auth.uid()))
  or (
    ((select current_user_role()) = 'admin'::text)
    and (
      (branch_slug = any ((select accessible_branch_slugs())::text[]))
      or exists (
        select 1 from public.staff_branch_assignments sba
        where sba.staff_id = staff_profiles.id
          and sba.branch_slug = any ((select accessible_branch_slugs())::text[])
      )
    )
  )
  or ((select is_team_lead()) and (branch_slug = (select current_user_branch())))
);

commit;
