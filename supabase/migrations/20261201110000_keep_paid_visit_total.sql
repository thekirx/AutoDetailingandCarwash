-- A paid visit with several services keeps its full amount on the POS handoff and transaction.
-- Existing rows are not changed.
begin;

do $$
begin
  if to_regprocedure('public.sync_pos_handoff_from_booking()') is null
     or (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.sync_pos_handoff_from_booking()'))
        not in ('75e74118b57e2f14706b11d350d7e764', '450e18c35b2aa490b257a43e04c74eb4') then
    raise exception 'sync_pos_handoff_from_booking() has changed — aborting.';
  end if;
end $$;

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
      bool_or(b.status = 'for_payment' and coalesce(b.is_archived, false) = false),
      coalesce(sum(
        case
          when b.status = 'for_payment' and coalesce(b.is_archived, false) = false
          then coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0)
          else 0
        end
      ), 0)
    into v_group_ids, v_any_for_payment, v_total_minor
    from public.bookings b
    left join public.services s on s.id = b.service_id
    where b.visit_group_id = new.visit_group_id;
  else
    v_group_ids := array[new.id];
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

  -- POS completes a paid visit one service at a time. The payment record is already final,
  -- so do not reopen it with only the services still waiting their turn.
  if new.status = 'completed' and v_any_for_payment and exists (
    select 1
    from public.sales sa
    join public.pos_handoffs ph on ph.id = sa.pos_handoff_id
    where ph.booking_id = any(v_group_ids)
      and sa.status = 'paid'
  ) then
    return new;
  end if;

  v_primary_id := v_group_ids[1];

  select b.branch::text, b.customer_id, b.vehicle_id
    into v_branch, v_customer_id, v_vehicle_id
  from public.bookings b
  where b.id = v_primary_id;

  select ph.*
    into v_existing_handoff
  from public.pos_handoffs ph
  where ph.booking_id = any(v_group_ids)
  order by (case when ph.status = 'pending' then 0 else 1 end), ph.created_at asc
  limit 1;

  if v_any_for_payment then
    if v_existing_handoff.id is not null then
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

      -- Cancel any extra pending handoffs in the same group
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
      returning * into v_existing_handoff;
    end if;

    v_tx_id := v_existing_handoff.transaction_id;
    if v_tx_id is null then
      select t.id
      into v_tx_id
      from public.transactions t
      where t.booking_id = v_primary_id
        and t.type = 'sale'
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
        v_primary_id,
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
      update public.transactions
      set customer_id = coalesce(v_customer_id, customer_id),
          vehicle_id = coalesce(v_vehicle_id, vehicle_id),
          pos_handoff_id = v_existing_handoff.id,
          amount_minor = v_total_minor,
          status = case when status = 'completed' then status else 'pending_payment' end,
          updated_at = v_now
      where id = v_tx_id;
    end if;

    if v_existing_handoff.transaction_id is distinct from v_tx_id then
      update public.pos_handoffs
      set transaction_id = v_tx_id,
          updated_at = v_now
      where id = v_existing_handoff.id;
    end if;
  else
    -- Group is no longer in 'for_payment'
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

      update public.transactions
      set status = 'cancelled',
          updated_at = v_now
      where booking_id = any(v_group_ids)
        and status = 'pending_payment';
    end if;
  end if;

  return new;
end;
$function$;

commit;
