-- Undo for 20261227150000_access_by_grant_only.sql: the 7 functions exactly as they were on production on 27 Dec 2026.
begin;

CREATE OR REPLACE FUNCTION public.can_manage_site_content()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    public.is_super_admin()
    or public.current_user_role() = 'marketing'
    or public.asa_has_grant('content')
    or exists (
      select 1
      from public.staff_profiles sp
      where sp.id = (select auth.uid())
        and sp.is_active = true
        and sp.role = 'assistant_super_admin'::public.profile_role
        and (
          lower(coalesce(sp.full_name, '')) ~ '(lucy|luci|robert)'
          or lower(coalesce(sp.login_email, '')) ~ '(lucy|assistant|robert)'
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.daily_sheet_can_edit(p_branch text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select auth.uid() is not null and (
    public.current_user_role() in ('BossMich', 'super_admin')
    or (
      public.current_user_role() = 'admin'
      and public.user_has_branch_access(p_branch)
    )
    or (
      public.current_user_role() = 'assistant_super_admin'
      and (
        public.asa_has_grant('pos')
        or public.asa_has_grant('finance_write')
        or exists (
          select 1 from public.staff_profiles sp
          where sp.id = (select auth.uid())
            and (
              lower(sp.full_name) like '%lucy%'
              or lower(sp.full_name) like '%luci%'
              or lower(sp.full_name) like '%robert%'
            )
        )
      )
      and public.user_has_branch_access(p_branch)
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.daily_sheet_can_review()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select auth.uid() is not null and (
    public.current_user_role() in ('BossMich', 'super_admin')
    or (
      public.current_user_role() = 'assistant_super_admin'
      and (
        public.asa_has_grant('finance_view')
        or exists (
          select 1 from public.staff_profiles sp
          where sp.id = (select auth.uid())
            and (
              lower(sp.full_name) like '%lucy%'
              or lower(sp.full_name) like '%luci%'
              or lower(sp.full_name) like '%robert%'
            )
        )
      )
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.send_payslip(p_staff uuid, p_branch text, p_start date, p_end date, p_salary integer, p_incentive integer, p_paid_from text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_role text;
  v_name text;
  v_id uuid;
  v_category uuid;
  v_take integer;
  v_note text;
  v_start date;
  v_end date;
  v_stamp timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not (
    public.is_super_admin()
    or (
      public.current_user_role() = 'assistant_super_admin'
      and (
        public.asa_has_grant('finance_write')
        or exists (
          select 1 from public.staff_profiles
          where id = auth.uid()
            and (
              lower(full_name) like '%lucy%'
              or lower(full_name) like '%luci%'
              or lower(full_name) like '%robert%'
            )
        )
      )
    )
  ) then
    raise exception 'forbidden';
  end if;
  if public.current_user_role() = 'assistant_super_admin'
     and not public.user_has_branch_access(p_branch) then
    raise exception 'forbidden';
  end if;

  select c.period_start, c.period_end into v_start, v_end
  from public.payroll_period_containing(p_start) c;
  if p_start is distinct from v_start or p_end is distinct from v_end then
    raise exception 'Use the fixed 1st–15th or 16th–end-of-month payroll period for that date.';
  end if;

  if exists (
    select 1 from public.payroll_period_locks
    where branch = p_branch and period_start = v_start and period_end = v_end
  ) then
    raise exception 'This payroll period is locked.';
  end if;

  select role::text, full_name into v_role, v_name
  from public.staff_profiles where id = p_staff and is_active = true;
  if v_role is null then
    raise exception 'Pick an active employee.';
  end if;
  if v_role in ('staff', 'team_lead', 'detailer') then
    raise exception 'Crew are paid on the Daily Sheet, not a payslip.';
  end if;
  if p_salary is null or p_salary <= 0 then
    raise exception 'Enter the salary.';
  end if;
  if coalesce(p_incentive, 0) < 0 then
    raise exception 'Incentive cannot be negative.';
  end if;
  if p_paid_from not in ('cash', 'gcash') then
    raise exception 'Pay with cash or GCash.';
  end if;

  select id into v_category from public.expense_categories where code = '14' limit 1;
  if v_category is null then
    raise exception 'Salary account (code 14) is missing. Add it in Finance categories.';
  end if;

  v_note := nullif(trim(coalesce(p_note, '')), '');
  v_take := p_salary + coalesce(p_incentive, 0);
  v_stamp := (v_end + time '12:00') at time zone 'Asia/Manila';

  insert into public.payslips (
    staff_id, branch, period_start, period_end,
    salary_minor, incentive_minor, paid_from, note, created_by
  ) values (
    p_staff, p_branch, v_start, v_end,
    p_salary, coalesce(p_incentive, 0), p_paid_from, v_note, auth.uid()
  )
  returning id into v_id;

  insert into public.expenses (
    title, description, quantity, unit_cost_minor, total_minor, branch,
    category_id, status, expense_kind, paid_from, created_by, approved_by, paid_by, payslip_id, created_at, updated_at
  ) values (
    'Payroll · ' || coalesce(v_name, 'staff'),
    'payslip:' || v_id::text || coalesce(' · ' || v_note, ''),
    1,
    v_take,
    v_take,
    p_branch,
    v_category,
    'paid',
    'salary_monthly',
    p_paid_from,
    auth.uid(),
    auth.uid(),
    auth.uid(),
    v_id,
    v_stamp,
    now()
  );

  return jsonb_build_object('ok', true, 'id', v_id, 'total_minor', v_take, 'period_start', v_start, 'period_end', v_end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_payroll_period_lock(p_branch text, p_start date, p_end date, p_lock boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_start date;
  v_end date;
  v_is_authorized boolean;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  v_is_authorized := public.is_super_admin() or (
    public.current_user_role() = 'assistant_super_admin'
    and (
      public.asa_has_grant('finance_write')
      or exists (
        select 1 from public.staff_profiles
         where id = auth.uid()
           and (
             lower(full_name) like '%lucy%'
             or lower(full_name) like '%luci%'
             or lower(full_name) like '%robert%'
           )
      )
    )
  );

  if not v_is_authorized then
    raise exception 'forbidden';
  end if;

  select c.period_start, c.period_end into v_start, v_end
    from public.payroll_period_containing(p_start) c;
  if v_start is null or v_start <> p_start or v_end <> p_end then
    raise exception 'Invalid payroll period dates.';
  end if;

  if p_lock then
    insert into public.payroll_period_locks (branch, period_start, period_end, locked_by)
    values (p_branch, v_start, v_end, auth.uid())
    on conflict (branch, period_start, period_end) do nothing;
    return jsonb_build_object('ok', true, 'locked', true);
  else
    delete from public.payroll_period_locks
     where branch = p_branch and period_start = v_start and period_end = v_end;
    return jsonb_build_object('ok', true, 'locked', false);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_staff_monthly_salary(p_staff_id uuid, p_monthly_salary_minor integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_is_authorized boolean;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  v_is_authorized := public.is_super_admin() or (
    public.current_user_role() = 'assistant_super_admin'
    and (
      public.asa_has_grant('finance_write')
      or public.asa_has_grant('people')
      or exists (
        select 1 from public.staff_profiles
         where id = auth.uid()
           and (
             lower(full_name) like '%lucy%'
             or lower(full_name) like '%luci%'
             or lower(full_name) like '%robert%'
           )
      )
    )
  );

  if not v_is_authorized then
    raise exception 'forbidden: only Super Admin, Lucy, or Robert can set employee salary';
  end if;

  if p_monthly_salary_minor is null or p_monthly_salary_minor < 0 then
    raise exception 'Salary must be 0 or greater.';
  end if;

  update public.staff_profiles
     set monthly_salary_minor = p_monthly_salary_minor,
         updated_at = timezone('utc', now())
   where id = p_staff_id;

  return jsonb_build_object('ok', true, 'staff_id', p_staff_id, 'monthly_salary_minor', p_monthly_salary_minor);
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_office_payslip(p_id uuid, p_salary integer, p_incentive integer, p_paid_from text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_row public.payslips%rowtype;
  v_note text;
  v_take integer;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not (
    public.is_super_admin()
    or (
      public.current_user_role() = 'assistant_super_admin'
      and (
        public.asa_has_grant('finance_write')
        or exists (
          select 1 from public.staff_profiles
          where id = auth.uid()
            and (
              lower(full_name) like '%lucy%'
              or lower(full_name) like '%luci%'
              or lower(full_name) like '%robert%'
            )
        )
      )
    )
  ) then
    raise exception 'forbidden';
  end if;

  select * into v_row from public.payslips where id = p_id;
  if v_row.id is null then
    raise exception 'Payslip not found.';
  end if;
  if public.current_user_role() = 'assistant_super_admin'
     and not public.user_has_branch_access(v_row.branch) then
    raise exception 'forbidden';
  end if;
  if v_row.status <> 'sent' then
    raise exception 'This payslip was already received. It can no longer be edited.';
  end if;
  if exists (
    select 1 from public.payroll_period_locks
    where branch = v_row.branch
      and period_start = v_row.period_start
      and period_end = v_row.period_end
  ) then
    raise exception 'This payroll period is locked.';
  end if;
  if p_salary is null or p_salary <= 0 then
    raise exception 'Enter the salary.';
  end if;
  if coalesce(p_incentive, 0) < 0 then
    raise exception 'Incentive cannot be negative.';
  end if;
  if p_paid_from not in ('cash', 'gcash') then
    raise exception 'Pay with cash or GCash.';
  end if;

  v_note := nullif(trim(coalesce(p_note, '')), '');
  v_take := p_salary + coalesce(p_incentive, 0);

  update public.payslips
     set salary_minor = p_salary,
         incentive_minor = coalesce(p_incentive, 0),
         paid_from = p_paid_from,
         note = v_note
   where id = p_id;

  update public.expenses
     set unit_cost_minor = v_take,
         total_minor = v_take,
         paid_from = p_paid_from,
         payslip_id = p_id,
         description = 'payslip:' || p_id::text || coalesce(' · ' || v_note, ''),
         updated_at = now()
   where payslip_id = p_id
      or (payslip_id is null and description like 'payslip:' || p_id::text || '%' and expense_kind = 'salary_monthly');

  return jsonb_build_object('ok', true, 'id', p_id, 'total_minor', v_take);
end;
$function$;

commit;
