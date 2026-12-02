-- ============================================================================
-- Handoff Fixes Migration (2026-12-02)
-- 1. Guarded preconditions verifying live tables, functions, and md5(prosrc).
-- 2. public.attendance_staff_directory(): scoped staff roster RPC for Ops Lead / Admin / TL.
-- 3. public.sync_pos_handoff_from_booking() & public.send_queue_ticket_to_payment(uuid):
--    never reuse or reopen completed/paid pos_handoffs or completed transactions, while
--    safely reusing pending/cancelled handoffs on the unique booking_id constraint.
-- 4. public.admin_override_queue_status(): preserve 20261129213500/20261130170000 guards
--    and enrich log_queue_status_change() queue_events rows instead of duplicating them.
-- ============================================================================

begin;

do $$
begin
  if to_regclass('public.bookings') is null
     or to_regclass('public.pos_handoffs') is null
     or to_regclass('public.transactions') is null
     or to_regclass('public.queue_events') is null
     or to_regclass('public.staff_profiles') is null
     or to_regclass('public.staff_branch_assignments') is null then
    raise exception 'Required operations tables are missing — aborting 20261202100000_handoff_fixes.';
  end if;

  if to_regprocedure('public.sync_pos_handoff_from_booking()') is null
     or to_regprocedure('public.send_queue_ticket_to_payment(uuid)') is null
     or to_regprocedure('public.admin_override_queue_status(uuid,text,text)') is null
     or to_regprocedure('public.log_queue_status_change()') is null
     or to_regprocedure('public.queue_crew_exempt(text)') is null
     or to_regprocedure('public.visit_has_present_crew(uuid,uuid)') is null
     or to_regprocedure('public.current_user_role()') is null
     or to_regprocedure('public.user_has_branch_access(text)') is null then
    raise exception 'Required queue/payment functions are missing — aborting 20261202100000_handoff_fixes.';
  end if;

  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.sync_pos_handoff_from_booking()'))
     not in ('75e74118b57e2f14706b11d350d7e764', '450e18c35b2aa490b257a43e04c74eb4') then
    raise exception 'sync_pos_handoff_from_booking() has changed — aborting 20261202100000_handoff_fixes.';
  end if;

  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.send_queue_ticket_to_payment(uuid)'))
     <> '191d40b79cac3da7921e45efc1c278c7' then
    raise exception 'send_queue_ticket_to_payment(uuid) has changed — aborting 20261202100000_handoff_fixes.';
  end if;

  if (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.admin_override_queue_status(uuid,text,text)'))
     <> '4a412ecdabe6d1f9eba19728878c31d8' then
    raise exception 'admin_override_queue_status(uuid,text,text) has changed — aborting 20261202100000_handoff_fixes.';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 1. Attendance & People read-only staff roster RPC for Ops Lead / TL / Admin / SA
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attendance_staff_directory(p_branch text default null)
RETURNS TABLE (
  id uuid,
  full_name text,
  branch_slug text,
  role text,
  is_active boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_caller_id uuid := (select auth.uid());
  v_role text;
  v_branch text := nullif(trim(coalesce(p_branch, '')), '');
begin
  if v_caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  v_role := public.current_user_role();
  if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead', 'admin', 'team_lead') then
    raise exception using errcode = '42501', message = 'Staff directory access denied';
  end if;

  if v_branch = 'all' then
    v_branch := null;
  end if;

  return query
  select
    sp.id,
    sp.full_name::text,
    sp.branch_slug::text,
    sp.role::text,
    coalesce(sp.is_active, true) as is_active
  from public.staff_profiles sp
  where coalesce(sp.is_active, true) = true
    and (
      v_role in ('BossMich', 'assistant_super_admin', 'operations_lead')
      or public.user_has_branch_access(sp.branch_slug::text)
      or exists (
        select 1
        from public.staff_branch_assignments sb
        where sb.staff_id = sp.id
          and public.user_has_branch_access(sb.branch_slug::text)
      )
    )
    and (
      v_branch is null
      or sp.branch_slug::text = v_branch
      or exists (
        select 1
        from public.staff_branch_assignments sb
        where sb.staff_id = sp.id
          and sb.branch_slug::text = v_branch
      )
    )
  order by sp.full_name asc nulls last;
end;
$function$;

revoke all on function public.attendance_staff_directory(text) from public, anon;
grant execute on function public.attendance_staff_directory(text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. POS handoff trigger: never overwrite or reopen completed/paid records,
--    and pick/reuse pending or cancelled rows without hitting unique booking_id 23505
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_pos_handoff_from_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_group_ids uuid[];
  v_primary_id uuid;
  v_branch text;
  v_customer_id uuid;
  v_vehicle_id uuid;
  v_total_minor int := 0;
  v_any_for_payment boolean := false;
  v_existing_handoff public.pos_handoffs%rowtype;
  v_tx_id uuid;
  v_now timestamptz := clock_timestamp();
begin
  if new.visit_group_id is not null then
    select
      array_agg(b.id order by b.created_at asc, b.id asc),
      (array_agg(b.id order by b.created_at asc, b.id asc) filter (
        where b.status = 'for_payment'
          and coalesce(b.is_archived, false) = false
          and not exists (
            select 1 from public.pos_handoffs px
            where px.booking_id = b.id and px.status = 'completed'
          )
      ))[1],
      bool_or(b.status = 'for_payment' and coalesce(b.is_archived, false) = false),
      coalesce(sum(
        case
          when b.status = 'for_payment' and coalesce(b.is_archived, false) = false
          then coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0)
          else 0
        end
      ), 0)
    into v_group_ids, v_primary_id, v_any_for_payment, v_total_minor
    from public.bookings b
    left join public.services s on s.id = b.service_id
    where b.visit_group_id = new.visit_group_id;
  else
    v_group_ids := array[new.id];
    v_primary_id := new.id;
    v_any_for_payment := (new.status = 'for_payment' and coalesce(new.is_archived, false) = false);
    if v_any_for_payment then
      select coalesce(new.final_price_minor, new.price_minor, s.price_minor, 0)
      into v_total_minor
      from public.services s
      where s.id = new.service_id;
      v_total_minor := coalesce(v_total_minor, new.final_price_minor, new.price_minor, 0);
    else
      v_total_minor := 0;
    end if;
  end if;

  if v_group_ids is null or array_length(v_group_ids, 1) is null then
    return new;
  end if;

  -- POS completes a paid visit one service at a time. The paid sale record is final.
  if new.status = 'completed' and v_any_for_payment and exists (
    select 1
    from public.sales sa
    join public.pos_handoffs ph on ph.id = sa.pos_handoff_id
    where ph.booking_id = any(v_group_ids)
      and sa.status = 'paid'
  ) then
    return new;
  end if;

  v_primary_id := coalesce(v_primary_id, v_group_ids[1]);

  select b.branch::text, b.customer_id, b.vehicle_id
    into v_branch, v_customer_id, v_vehicle_id
  from public.bookings b
  where b.id = v_primary_id;

  -- Reuse only pending or cancelled handoffs; completed/paid handoffs stay immutable.
  select ph.*
    into v_existing_handoff
  from public.pos_handoffs ph
  where ph.booking_id = any(v_group_ids)
    and ph.status in ('pending', 'cancelled')
  order by (case when ph.status = 'pending' then 0 else 1 end), ph.created_at asc
  limit 1;

  if v_any_for_payment then
    if v_existing_handoff.id is not null then
      -- Never reassign onto a booking_id whose unique handoff slot already holds a completed sale.
      if v_primary_id is distinct from v_existing_handoff.booking_id and exists (
        select 1 from public.pos_handoffs px where px.booking_id = v_primary_id
      ) then
        v_primary_id := v_existing_handoff.booking_id;
      end if;

      update public.pos_handoffs
      set booking_id = v_primary_id,
          branch = v_branch,
          customer_id = v_customer_id,
          vehicle_id = v_vehicle_id,
          amount_minor = v_total_minor,
          currency = coalesce(currency, 'PHP'),
          status = 'pending',
          handed_off_at = coalesce(handed_off_at, v_now),
          updated_at = v_now
      where id = v_existing_handoff.id
      returning * into v_existing_handoff;

      update public.pos_handoffs
      set status = 'cancelled',
          updated_at = v_now
      where booking_id = any(v_group_ids)
        and id <> v_existing_handoff.id
        and status = 'pending';
    else
      insert into public.pos_handoffs (
        booking_id,
        customer_id,
        vehicle_id,
        branch,
        amount_minor,
        currency,
        status,
        handed_off_at
      )
      values (
        v_primary_id,
        v_customer_id,
        v_vehicle_id,
        v_branch,
        v_total_minor,
        'PHP',
        'pending',
        v_now
      )
      on conflict (booking_id) do update
      set customer_id = excluded.customer_id,
          vehicle_id = excluded.vehicle_id,
          branch = excluded.branch,
          amount_minor = excluded.amount_minor,
          status = 'pending',
          updated_at = v_now
      where public.pos_handoffs.status <> 'completed'
      returning * into v_existing_handoff;
    end if;

    v_tx_id := null;
    if v_existing_handoff.transaction_id is not null then
      select t.id
      into v_tx_id
      from public.transactions t
      where t.id = v_existing_handoff.transaction_id
        and t.status <> 'completed'
        and not coalesce(t.is_archived, false);
    end if;

    if v_tx_id is null then
      select t.id
      into v_tx_id
      from public.transactions t
      where t.booking_id = v_existing_handoff.booking_id
        and t.type = 'sale'
        and t.status <> 'completed'
        and not coalesce(t.is_archived, false)
      order by t.created_at desc
      limit 1;
    end if;

    if v_tx_id is null then
      insert into public.transactions (
        booking_id,
        customer_id,
        vehicle_id,
        pos_handoff_id,
        type,
        amount_minor,
        currency,
        description,
        occurred_at,
        status
      )
      values (
        v_existing_handoff.booking_id,
        v_customer_id,
        v_vehicle_id,
        v_existing_handoff.id,
        'sale',
        v_total_minor,
        'PHP',
        'Queue ticket pending payment',
        v_now,
        'pending_payment'
      )
      returning id into v_tx_id;
    else
      update public.transactions t
      set customer_id = coalesce(v_customer_id, t.customer_id),
          vehicle_id = coalesce(v_vehicle_id, t.vehicle_id),
          pos_handoff_id = v_existing_handoff.id,
          amount_minor = v_total_minor,
          status = 'pending_payment',
          updated_at = v_now
      where t.id = v_tx_id
        and t.status <> 'completed';
    end if;

    if v_existing_handoff.transaction_id is distinct from v_tx_id then
      update public.pos_handoffs
      set transaction_id = v_tx_id,
          updated_at = v_now
      where id = v_existing_handoff.id;
    end if;
  else
    if new.status = 'completed' then
      update public.pos_handoffs
      set status = 'completed',
          completed_at = coalesce(completed_at, v_now),
          updated_at = v_now
      where booking_id = any(v_group_ids)
        and status = 'pending';
    else
      update public.pos_handoffs
      set status = 'cancelled',
          updated_at = v_now
      where booking_id = any(v_group_ids)
        and status = 'pending';

      update public.transactions t
      set status = 'cancelled',
          updated_at = v_now
      where t.booking_id = any(v_group_ids)
        and t.status = 'pending_payment';
    end if;
  end if;

  return new;
end;
$function$;

-- ----------------------------------------------------------------------------
-- 3. send_queue_ticket_to_payment(): never reuse a completed pos_handoffs/tx row,
--    while safely reusing cancelled/pending rows on return-to-queue -> resend
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_queue_ticket_to_payment(input_booking_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_id uuid := (select auth.uid());
  caller_role text;
  caller_customer_id uuid;
  target_booking public.bookings%rowtype;
  anchor_booking public.bookings%rowtype;
  group_ids uuid[];
  target_handoff public.pos_handoffs%rowtype;
  target_amount integer;
  target_transaction_id uuid;
  release_time timestamptz := clock_timestamp();
  released_count integer := 0;
  handoff_created boolean := false;
  from_status text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  caller_role := public.current_user_role();
  if caller_role not in ('admin', 'BossMich', 'assistant_super_admin', 'team_lead', 'operations_lead') then
    raise exception using errcode = '42501',
      message = 'Only Super Admin, Assistant Super Admin, Admin, or Team Lead may send a booking to payment';
  end if;

  if caller_role = 'assistant_super_admin' and not public.asa_has_grant('queue_all') and not public.asa_has_grant('pos') then
    raise exception using errcode = '42501',
      message = 'Sending to payment requires the queue_all or pos grant';
  end if;

  select b.*
  into target_booking
  from public.bookings b
  where b.id = input_booking_id
    and not coalesce(b.is_archived, false)
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Booking not found';
  end if;

  if caller_role <> 'operations_lead' and not public.user_has_branch_access(target_booking.branch) then
    raise exception using errcode = '42501',
      message = 'You do not have access to send this branch booking to payment';
  end if;

  from_status := target_booking.status::text;

  if from_status = 'completed' then
    raise exception using errcode = '23514', message = 'This ticket is already completed';
  end if;

  if caller_role = 'operations_lead' and from_status <> 'for_payment' then
    raise exception using errcode = '42501',
      message = 'Only Super Admin, Assistant Super Admin, Admin, or Team Lead may send a booking to payment';
  end if;

  if from_status not in ('in_progress', 'final_checking', 'for_releasing', 'for_payment', 'completed') then
    raise exception using errcode = '23514',
      message = 'Booking must be in progress, final checking, for releasing, for payment, or completed';
  end if;

  if target_booking.service_id is null then
    raise exception using errcode = '23502',
      message = 'Booking requires a service before payment handoff';
  end if;

  if target_booking.visit_group_id is not null then
    select array_agg(id) into group_ids
    from (
      select b.id
      from public.bookings b
      where b.visit_group_id = target_booking.visit_group_id
        and not coalesce(b.is_archived, false)
        and b.status::text not in ('completed', 'cancelled')
      order by b.created_at
      for update
    ) locked;
  end if;
  if group_ids is null or array_length(group_ids, 1) is null then
    group_ids := array[target_booking.id];
  end if;

  if exists (
    select 1 from public.bookings b
    where b.id = any(group_ids) and b.status::text <> 'for_payment'
  ) then
    if caller_role <> 'team_lead' then
      raise exception using errcode = '42501',
        message = 'Only a Team Lead may send a service from Final Checking to payment';
    end if;
    if exists (
      select 1 from public.bookings b
      where b.id = any(group_ids)
        and b.status::text not in ('final_checking', 'for_releasing', 'for_payment')
    ) then
      raise exception using errcode = '23514',
        message = 'Finish Final Checking for every service on this visit before payment';
    end if;
  end if;

  select b.* into anchor_booking
  from public.bookings b
  where b.id = any(group_ids)
  order by
    (case when exists (select 1 from public.pos_handoffs px where px.booking_id = b.id and px.status = 'completed') then 1 else 0 end),
    b.created_at asc,
    b.id asc
  limit 1;

  select coalesce(sum(coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0)), 0)
  into target_amount
  from public.bookings b
  left join public.services s on s.id = b.service_id
  where b.id = any(group_ids);

  if coalesce(target_amount, 0) <= 0
     and not exists (
       select 1 from public.bookings v
       where v.id = any(group_ids) and v.promo_voucher_id is not null
     ) then
    raise exception using errcode = '23514', message = 'Booking requires a positive payment amount';
  end if;

  select c.id
  into caller_customer_id
  from public.customers c
  where c.id = caller_id
    and not coalesce(c.is_archived, false)
  limit 1;

  -- Reuse only pending or cancelled handoffs; previously completed handoffs stay untouched.
  select ph.*
  into target_handoff
  from public.pos_handoffs ph
  where ph.booking_id = any(group_ids)
    and ph.status in ('pending', 'cancelled')
  order by (case when ph.status = 'pending' then 0 else 1 end), ph.created_at asc
  limit 1
  for update;

  if not found then
    insert into public.pos_handoffs (
      booking_id, customer_id, vehicle_id, branch, amount_minor,
      currency, status, handed_off_by, handed_off_at
    )
    values (
      anchor_booking.id, anchor_booking.customer_id, anchor_booking.vehicle_id,
      anchor_booking.branch, target_amount, 'PHP', 'pending', caller_id,
      release_time
    )
    returning * into target_handoff;
    handoff_created := true;
  else
    update public.pos_handoffs ph
    set customer_id = anchor_booking.customer_id,
        vehicle_id = anchor_booking.vehicle_id,
        branch = anchor_booking.branch,
        amount_minor = target_amount,
        currency = coalesce(ph.currency, 'PHP'),
        status = 'pending',
        handed_off_by = coalesce(ph.handed_off_by, caller_id),
        handed_off_at = coalesce(ph.handed_off_at, release_time),
        updated_at = release_time
    where ph.id = target_handoff.id
    returning * into target_handoff;
  end if;

  target_transaction_id := null;
  if target_handoff.transaction_id is not null then
    select t.id
    into target_transaction_id
    from public.transactions t
    where t.id = target_handoff.transaction_id
      and t.status <> 'completed'
      and not coalesce(t.is_archived, false)
    for update;
  end if;

  if target_transaction_id is null then
    select t.id
    into target_transaction_id
    from public.transactions t
    where t.booking_id = target_handoff.booking_id
      and t.type = 'sale'
      and t.status <> 'completed'
      and not coalesce(t.is_archived, false)
    order by t.created_at desc
    limit 1
    for update;
  end if;

  if target_transaction_id is null then
    insert into public.transactions (
      booking_id, customer_id, vehicle_id, pos_handoff_id, recorded_by,
      type, amount_minor, currency, description, occurred_at, status
    )
    values (
      target_handoff.booking_id, anchor_booking.customer_id, anchor_booking.vehicle_id,
      target_handoff.id, caller_customer_id, 'sale', target_amount, 'PHP',
      'Queue ticket pending payment', release_time, 'pending_payment'
    )
    returning id into target_transaction_id;
  else
    update public.transactions t
    set customer_id = anchor_booking.customer_id,
        vehicle_id = anchor_booking.vehicle_id,
        pos_handoff_id = target_handoff.id,
        recorded_by = coalesce(t.recorded_by, caller_customer_id),
        amount_minor = target_amount,
        currency = coalesce(t.currency, 'PHP'),
        description = coalesce(t.description, 'Queue ticket pending payment'),
        status = 'pending_payment',
        updated_at = release_time
    where t.id = target_transaction_id
      and t.status <> 'completed';
  end if;

  update public.pos_handoffs ph
  set transaction_id = target_transaction_id,
      updated_at = release_time
  where ph.id = target_handoff.id;

  update public.bookings b
  set status = 'for_payment',
      final_checking_at = coalesce(b.final_checking_at, release_time),
      final_checked_by = coalesce(b.final_checked_by, caller_id),
      for_payment_at = coalesce(b.for_payment_at, release_time),
      sent_to_payment_at = coalesce(b.sent_to_payment_at, release_time),
      sent_to_payment_by = coalesce(b.sent_to_payment_by, caller_id),
      actual_end = coalesce(b.actual_end, release_time),
      updated_at = release_time
  where b.id = any(group_ids)
    and b.status::text in ('waiting', 'in_progress', 'final_checking', 'for_releasing');

  update public.queue_assignments qa
  set status = 'released',
      released_at = coalesce(qa.released_at, release_time),
      completed_at = coalesce(qa.completed_at, qa.released_at, release_time)
  where qa.booking_id = any(group_ids)
    and qa.status = 'active';

  get diagnostics released_count = row_count;

  return jsonb_build_object(
    'booking_id', target_booking.id,
    'anchor_booking_id', target_handoff.booking_id,
    'group_booking_ids', to_jsonb(group_ids),
    'amount_minor', target_amount,
    'handoff_id', target_handoff.id,
    'released_assignment_count', released_count,
    'handoff_created', handoff_created,
    'from_status', from_status,
    'to_status', case
      when from_status in ('waiting', 'in_progress', 'final_checking', 'for_releasing') then 'for_payment'
      else from_status
    end
  );
end;
$function$;

revoke all on function public.send_queue_ticket_to_payment(uuid) from public, anon;
grant execute on function public.send_queue_ticket_to_payment(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. admin_override_queue_status(): keep crew/transition hardening, and enrich
--    the log_queue_status_change() trigger row instead of duplicating queue_events
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_override_queue_status(
  input_booking_id uuid,
  input_next_status text,
  input_reason text default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  caller_role text;
  booking_row public.bookings%rowtype;
  prior_status text;
  allowed_next text[];
  group_ids uuid[];
  line_row record;
  b_id uuid;
  b_branch text;
  override_note text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  caller_role := public.current_user_role();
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

  if caller_role = 'admin'
     and not (prior_status = 'for_payment' and input_next_status = 'final_checking') then
    raise exception using
      errcode = '42501',
      message = 'Branch Admin can only return an unpaid ticket from POS to Final Checking.';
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
      if not public.queue_crew_exempt(line_row.pay_category)
         and not public.visit_has_present_crew(line_row.id, line_row.visit_group_id) then
        raise exception using
          errcode = '23514',
          message = 'Assign at least one present crew member before starting service.';
      end if;
    end loop;
  end if;

  -- Updating bookings fires log_queue_status_change(), inserting 1 queue_events row per changed booking.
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

  update public.transactions t
  set status = 'cancelled',
      updated_at = now()
  where t.booking_id = any(group_ids)
    and t.status = 'pending_payment';

  override_note := 'Admin override' || case when nullif(trim(coalesce(input_reason, '')), '') is null
    then '' else ': ' || trim(input_reason) end;

  foreach b_id in array group_ids loop
    select b.branch::text into b_branch from public.bookings b where b.id = b_id;
    update public.queue_events qe
    set changed_by = coalesce(qe.changed_by, auth.uid()),
        notes = override_note
    where qe.id = (
      select e.id
      from public.queue_events e
      where e.booking_id = b_id
        and e.new_status = input_next_status
        and e.created_at >= transaction_timestamp()
        and (e.notes is null or e.notes = '')
      order by e.created_at desc, e.id desc
      limit 1
    );

    if not found then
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
        override_note
      );
    end if;
  end loop;

  return jsonb_build_object(
    'booking_id', booking_row.id,
    'visit_group_id', booking_row.visit_group_id,
    'from_status', prior_status,
    'to_status', input_next_status
  );
end;
$function$;

revoke all on function public.admin_override_queue_status(uuid, text, text) from public, anon;
grant execute on function public.admin_override_queue_status(uuid, text, text) to authenticated;

commit;
