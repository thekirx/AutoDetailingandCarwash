-- =============================================================================
-- Migration: 20261129213500_qa_audit_hardening.sql
-- Addresses QA Audit Fix First items #1, #2, #4, #5:
--   1. Narrow bookings UPDATE RLS off generic is_operational_staff() onto
--      explicit Modify roles + add column-level trigger blocking price/service
--      edits by unauthorized roles (Crew, Sales, Detailer, Marketing).
--   2. Harden admin_override_queue_status():
--      - Explicit source -> target transition table (disallows completed/cancelled
--        sources and disallows overriding directly to for_payment).
--      - Excludes completed/cancelled sibling lines inside a visit_group_id.
--      - Enforces visit_has_present_crew() inside SECURITY DEFINER before any
--        move into in_progress for non-exempt (not ppf/detailing) services.
--   3. Archive 18 stale pre-Nov 20 Bacoor 'waiting' backlog rows so live
--      Average Waiting Time reflects today's active queue cleanly.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.bookings') is null
     or to_regprocedure('public.visit_has_present_crew(uuid,uuid)') is null then
    raise exception 'Required bookings table or visit_has_present_crew helper missing — aborting.';
  end if;
end $$;

-- 1. Narrow bookings UPDATE policy (drop overly broad is_operational_staff() rule)
drop policy if exists "bookings_Operational staff update" on public.bookings;
drop policy if exists "bookings_Modify authorized roles update" on public.bookings;

create policy "bookings_Modify authorized roles update"
  on public.bookings
  for update
  to authenticated
  using (
    public.current_user_role() in (
      'BossMich',
      'assistant_super_admin',
      'operations_lead',
      'admin',
      'team_lead'
    )
    and (
      public.current_user_role() in ('BossMich', 'assistant_super_admin', 'operations_lead')
      or public.user_has_branch_access(branch::text)
    )
  )
  with check (
    public.current_user_role() in (
      'BossMich',
      'assistant_super_admin',
      'operations_lead',
      'admin',
      'team_lead'
    )
    and (
      public.current_user_role() in ('BossMich', 'assistant_super_admin', 'operations_lead')
      or public.user_has_branch_access(branch::text)
    )
  );

-- Guard price & service columns even on roles with narrow row-update policies (e.g. detailer)
create or replace function public.guard_booking_price_service_modify()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_role text;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  if new.price_minor is distinct from old.price_minor
     or new.final_price_minor is distinct from old.final_price_minor
     or new.base_price_minor is distinct from old.base_price_minor
     or new.service_id is distinct from old.service_id then
    v_role := public.current_user_role();
    if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead', 'admin', 'team_lead') then
      raise exception 'Only authorized operations or POS managers may modify booking service or price.'
        using errcode = '42501';
    end if;
    if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead')
       and not public.user_has_branch_access(new.branch::text) then
      raise exception 'Cross-branch booking service or price modification denied.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_booking_price_service_modify() from public, anon, authenticated;

drop trigger if exists trg_guard_booking_price_service_modify on public.bookings;
create trigger trg_guard_booking_price_service_modify
  before update on public.bookings
  for each row
  execute function public.guard_booking_price_service_modify();

-- 2. Harden admin_override_queue_status() state machine + crew enforcement
create or replace function public.admin_override_queue_status(
  input_booking_id uuid,
  input_next_status text,
  input_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
  booking_row public.bookings%rowtype;
  prior_status text;
  allowed_next text[];
  group_ids uuid[];
  line_row record;
  b_id uuid;
  b_branch text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select role::text into caller_role from public.staff_profiles where id = auth.uid();
  if caller_role not in ('admin', 'BossMich', 'assistant_super_admin', 'operations_lead', 'team_lead') then
    raise exception 'Only authorized operations or POS staff can override queue status';
  end if;

  if input_next_status not in ('waiting', 'in_progress', 'final_checking', 'redo', 'cancelled') then
    raise exception 'Unsupported override status %', input_next_status;
  end if;

  select * into booking_row from public.bookings where id = input_booking_id for update;
  if not found then
    raise exception 'Booking not found';
  end if;

  if caller_role not in ('BossMich', 'assistant_super_admin', 'operations_lead')
     and not public.user_has_branch_access(booking_row.branch::text) then
    raise exception 'Cross-branch queue override denied';
  end if;

  prior_status := booking_row.status::text;

  if prior_status in ('completed', 'cancelled') then
    raise exception 'Cannot override a completed or cancelled ticket.';
  end if;

  allowed_next := case prior_status
    when 'for_payment' then array['final_checking', 'in_progress', 'waiting', 'cancelled']
    when 'final_checking' then array['in_progress', 'waiting', 'redo', 'cancelled']
    when 'redo' then array['final_checking', 'in_progress', 'waiting', 'cancelled']
    when 'in_progress' then array['waiting', 'redo', 'cancelled']
    when 'waiting' then array['cancelled']
    else array[]::text[]
  end;

  if not (input_next_status = any(allowed_next)) then
    raise exception 'Cannot override queue ticket from % to %.', prior_status, input_next_status;
  end if;

  if booking_row.visit_group_id is not null then
    select array_agg(b.id order by b.created_at)
      into group_ids
    from public.bookings b
    where b.visit_group_id = booking_row.visit_group_id
      and coalesce(b.is_archived, false) = false
      and b.status::text not in ('completed', 'cancelled');
  end if;
  if group_ids is null or array_length(group_ids, 1) is null then
    group_ids := array[booking_row.id];
  end if;

  -- SECURITY DEFINER bypasses current_user = 'authenticated' inside triggers, so enforce crew here
  if input_next_status = 'in_progress' and prior_status <> 'in_progress' then
    for line_row in
      select b.id, b.visit_group_id, lower(coalesce(s.pay_category, '')) as pay_category
      from public.bookings b
      left join public.services s on s.id = b.service_id
      where b.id = any(group_ids)
    loop
      if line_row.pay_category not in ('ppf', 'detailing')
         and not public.visit_has_present_crew(line_row.id, line_row.visit_group_id) then
        raise exception using
          errcode = '23514',
          message = 'Assign at least one present crew member before starting service.';
      end if;
    end loop;
  end if;

  update public.bookings
  set status = input_next_status::booking_status,
      waiting_at = case when input_next_status = 'waiting' and waiting_at is null then now() else waiting_at end,
      in_progress_at = case
        when input_next_status = 'in_progress' and prior_status in ('waiting', 'redo') then now()
        when input_next_status = 'in_progress' then coalesce(in_progress_at, now())
        else in_progress_at
      end,
      final_checking_at = case when input_next_status = 'final_checking' then now() else final_checking_at end,
      redo_at = case when input_next_status = 'redo' then now() else redo_at end,
      cancelled_at = case when input_next_status = 'cancelled' then now() else cancelled_at end
  where id = any(group_ids);

  update public.pos_handoffs
  set status = 'cancelled',
      updated_at = now()
  where booking_id = any(group_ids)
    and status = 'pending';

  update public.transactions
  set status = 'cancelled',
      updated_at = now()
  where booking_id = any(group_ids)
    and status = 'pending_payment';

  foreach b_id in array group_ids loop
    select b.branch::text into b_branch from public.bookings b where b.id = b_id;
    insert into public.queue_events (
      booking_id,
      branch,
      old_status,
      new_status,
      changed_by,
      notes
    )
    values (
      b_id,
      coalesce(b_branch, booking_row.branch::text),
      prior_status,
      input_next_status,
      auth.uid(),
      'Admin override' || case when nullif(trim(coalesce(input_reason, '')), '') is null
        then '' else ': ' || trim(input_reason) end
    );
  end loop;

  return jsonb_build_object(
    'booking_id', booking_row.id,
    'visit_group_id', booking_row.visit_group_id,
    'from_status', prior_status,
    'to_status', input_next_status
  );
end;
$$;

grant execute on function public.admin_override_queue_status(uuid, text, text) to authenticated;

-- 3. Archive 18 stale pre-Nov 20 Bacoor 'waiting' backlog rows cleanly
update public.bookings
set is_archived = true,
    updated_at = now()
where branch = 'bacoor'
  and status = 'waiting'
  and coalesce(is_archived, false) = false
  and created_at < '2026-11-20T00:00:00Z';

commit;
