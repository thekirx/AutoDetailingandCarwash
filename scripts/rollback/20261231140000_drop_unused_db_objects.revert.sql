-- Undo 20261231140000_drop_unused_db_objects.sql: definitions and permissions read from production on 31 Dec 2026.
begin;

CREATE OR REPLACE FUNCTION public.get_my_queue_work()
 RETURNS TABLE(assignment_id uuid, booking_id uuid, branch_slug text, queue_number integer, queue_date date, booking_status booking_status, vehicle_make text, vehicle_model text, vehicle_type text, service_name text, task_name text, assignment_status text, started_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select qa.id,
    b.id,
    b.branch,
    b.queue_number,
    b.queue_date,
    b.status,
    b.vehicle_make,
    b.vehicle_model,
    b.vehicle_type,
    s.name,
    qa.task_name,
    qa.status,
    qa.started_at
  from public.queue_assignments qa
  join public.bookings b on b.id = qa.booking_id
  join public.services s on s.id = b.service_id
  where (select auth.uid()) is not null
    and public.current_user_role() = 'staff'
    and qa.staff_id = (select auth.uid())
    and qa.status = 'active'
    and not coalesce(b.is_archived, false)
  order by b.queue_date, b.queue_number, b.id;
$function$;
revoke all on function public.get_my_queue_work() from public, anon, authenticated;
grant execute on function public.get_my_queue_work() to authenticated;
grant execute on function public.get_my_queue_work() to service_role;

CREATE OR REPLACE FUNCTION public.get_branch_throughput(input_start_date date, input_end_date date, input_branch_slug text DEFAULT NULL::text)
 RETURNS TABLE(branch_slug text, branch_name text, branch_code text, completed_vehicle_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_id uuid := (select auth.uid());
  caller_role text;
  effective_branch text := input_branch_slug;
  range_start timestamptz;
  range_end timestamptz;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if input_start_date is null or input_end_date is null or input_end_date < input_start_date then
    raise exception using errcode = '22007', message = 'A valid inclusive date range is required';
  end if;

  caller_role := public.current_user_role();
  if caller_role not in ('admin', 'BossMich', 'team_lead') then
    raise exception using errcode = '42501', message = 'Branch throughput access is restricted to BossMich, admin, or team lead';
  end if;

  if caller_role = 'team_lead' then
    if effective_branch is not null
       and effective_branch is distinct from public.current_user_branch() then
      raise exception using errcode = '42501', message = 'Team leads may only view their own branch throughput';
    end if;
    effective_branch := public.current_user_branch();
  end if;

  range_start := input_start_date::timestamp at time zone 'Asia/Manila';
  range_end := (input_end_date + 1)::timestamp at time zone 'Asia/Manila';

  return query
  select br.slug,
    br.name,
    br.code,
    count(distinct b.id) filter (
      where b.status::text in ('for_payment', 'completed')
        and not coalesce(b.is_archived, false)
        and coalesce(b.for_payment_at, b.completed_at) >= range_start
        and coalesce(b.for_payment_at, b.completed_at) < range_end
    )::bigint
  from public.branches br
  left join public.bookings b on b.branch = br.slug
  where effective_branch is null or br.slug = effective_branch
  group by br.slug, br.name, br.code
  order by br.name, br.slug;
end;
$function$;
revoke all on function public.get_branch_throughput(date,date,text) from public, anon, authenticated;
grant execute on function public.get_branch_throughput(date,date,text) to authenticated;
grant execute on function public.get_branch_throughput(date,date,text) to service_role;

CREATE OR REPLACE FUNCTION public.get_public_queue_numbers(p_branch text DEFAULT NULL::text)
 RETURNS TABLE(branch text, queue_number integer, status booking_status, service_pay_category text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    b.branch,
    b.queue_number,
    b.status,
    s.pay_category as service_pay_category
  from public.bookings b
  left join public.services s on s.id = b.service_id
  where b.status in ('waiting'::booking_status, 'in_progress'::booking_status, 'final_checking'::booking_status)
    and coalesce(b.is_archived, false) = false
    and (p_branch is null or b.branch = p_branch)
  order by b.queue_number nulls last;
$function$;
revoke all on function public.get_public_queue_numbers(text) from public, anon, authenticated;
grant execute on function public.get_public_queue_numbers(text) to anon;
grant execute on function public.get_public_queue_numbers(text) to authenticated;
grant execute on function public.get_public_queue_numbers(text) to service_role;

CREATE OR REPLACE FUNCTION public.set_branch_hours(input_branch_slug text, input_opens_at time without time zone, input_closes_at time without time zone, input_closed_weekdays smallint[] DEFAULT '{}'::smallint[])
 RETURNS branches
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_id uuid := (select auth.uid());
  target_slug text := lower(trim(input_branch_slug));
  updated_branch public.branches%rowtype;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Sign in required';
  end if;
  if not (
    public.is_super_admin()
    or (public.is_assistant_super_admin() and public.asa_has_grant('branches'))
    or (
      public.current_user_role() = 'admin'
      and public.user_has_branch_access(target_slug)
    )
  ) then
    raise exception using errcode = '42501', message = 'Not allowed to update this branch';
  end if;

  -- Both or neither: half a schedule cannot be evaluated, and the public site
  -- reads a partial row as "hours unknown" anyway.
  if (input_opens_at is null) <> (input_closes_at is null) then
    raise exception using errcode = '23514', message = 'Set both opening and closing time, or clear both';
  end if;
  if input_opens_at is not null and input_opens_at = input_closes_at then
    raise exception using errcode = '23514', message = 'Opening and closing time must differ';
  end if;

  update public.branches br
  set opens_at = input_opens_at,
      closes_at = input_closes_at,
      closed_weekdays = coalesce(input_closed_weekdays, '{}'),
      updated_by = caller_id,
      updated_at = clock_timestamp()
  where br.slug = target_slug
    and not br.is_archived
  returning * into updated_branch;

  if not found then
    raise exception using errcode = 'P0002', message = 'Active branch not found';
  end if;
  return updated_branch;
end;
$function$;
revoke all on function public.set_branch_hours(text,time without time zone,time without time zone,smallint[]) from public, anon, authenticated;
grant execute on function public.set_branch_hours(text,time without time zone,time without time zone,smallint[]) to authenticated;
grant execute on function public.set_branch_hours(text,time without time zone,time without time zone,smallint[]) to service_role;

CREATE OR REPLACE FUNCTION public.current_user_branch_slug()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select public.current_user_branch();
$function$;
revoke all on function public.current_user_branch_slug() from public, anon, authenticated;
grant execute on function public.current_user_branch_slug() to authenticated;
grant execute on function public.current_user_branch_slug() to service_role;

CREATE OR REPLACE FUNCTION public.current_user_branch_slugs()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select case
    when public.is_super_admin() then null
    when public.is_assistant_super_admin()
      and coalesce(
        (
          select (sp.permission_grants ->> 'branches_all')::boolean
          from public.staff_profiles sp
          where sp.id = (select auth.uid())
          limit 1
        ),
        true
      )
      then null
    else coalesce(
      (
        select array_agg(sba.branch_slug order by sba.branch_slug)
        from public.staff_branch_assignments sba
        where sba.staff_id = (select auth.uid())
      ),
      case
        when public.current_user_branch() is null then '{}'::text[]
        else array[public.current_user_branch()]
      end
    )
  end;
$function$;
revoke all on function public.current_user_branch_slugs() from public, anon, authenticated;
grant execute on function public.current_user_branch_slugs() to authenticated;
grant execute on function public.current_user_branch_slugs() to service_role;

CREATE OR REPLACE FUNCTION public.can_view_queue_branch(input_branch text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select public.can_manage_branch(input_branch);
$function$;
revoke all on function public.can_view_queue_branch(text) from public, anon, authenticated;
grant execute on function public.can_view_queue_branch(text) to authenticated;
grant execute on function public.can_view_queue_branch(text) to service_role;

CREATE OR REPLACE FUNCTION public.can_edit_queue_branch(input_branch text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select public.can_manage_branch(input_branch);
$function$;
revoke all on function public.can_edit_queue_branch(text) from public, anon, authenticated;
grant execute on function public.can_edit_queue_branch(text) to authenticated;
grant execute on function public.can_edit_queue_branch(text) to service_role;

create table public.event_registrations (
  id uuid not null default gen_random_uuid(),
  event_id uuid not null,
  name text not null,
  phone text not null,
  email text,
  created_at timestamp with time zone not null default now(),
  constraint event_registrations_pkey primary key (id),
  constraint event_registrations_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade
);
create index event_registrations_event_id_idx on public.event_registrations using btree (event_id);
alter table public.event_registrations enable row level security;
revoke all on table public.event_registrations from anon, authenticated;
grant select, update, delete, truncate, references, trigger, maintain on table public.event_registrations to anon, authenticated;
grant all on table public.event_registrations to service_role;

commit;
