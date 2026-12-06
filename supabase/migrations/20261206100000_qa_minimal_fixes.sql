-- ============================================================================
-- 20261206100000_qa_minimal_fixes.sql
-- Guarded forward migration addressing Hakum_QA_Minimal.pdf findings:
--   F2: Default shift_end = 20:00:00 (8:00 PM Manila) with overtime support
--   F5 (4.3): POS promo voucher support (walk-in preview/consume + handoff sync
--             + Branch Admin verified booking voucher passthrough)
--   F6 (6.1): Single selection per detailing service on the same job (DB + POS)
--   F7 (4.5): Allow crew reassignment in final_checking & redo so returned POS
--             orders never deadlock crew assignment or Redo -> Start Service
-- ============================================================================

begin;

-- Precondition guards
do $$
begin
  if to_regclass('public.branches') is null
     or to_regclass('public.bookings') is null
     or to_regclass('public.promo_vouchers') is null
     or to_regclass('public.promo_voucher_redemptions') is null
     or to_regclass('public.queue_assignments') is null
     or to_regclass('public.pos_handoffs') is null then
    raise exception 'Required core tables missing for 20261206100000_qa_minimal_fixes';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 1. F2: Default shift_end = 20:00:00 (8:00 PM Manila)
-- ----------------------------------------------------------------------------
alter table public.branches
  alter column shift_end set default '20:00:00'::time;

update public.branches
set shift_end = '20:00:00'::time,
    updated_at = clock_timestamp()
where shift_end = '18:00:00'::time;

-- ----------------------------------------------------------------------------
-- 2. F5 (4.3): Promo voucher redemption table support for walk-in POS sales
-- ----------------------------------------------------------------------------
alter table public.promo_voucher_redemptions
  alter column booking_id drop not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'promo_voucher_redemptions_target_chk'
      and conrelid = 'public.promo_voucher_redemptions'::regclass
  ) then
    alter table public.promo_voucher_redemptions
      add constraint promo_voucher_redemptions_target_chk
      check (booking_id is not null or sale_id is not null);
  end if;
end $$;

create unique index if not exists idx_promo_voucher_redemptions_walkin_sale
  on public.promo_voucher_redemptions (voucher_id, sale_id)
  where booking_id is null and sale_id is not null;

-- Keep apply_booking_promo_voucher synced with pending pos_handoffs & transactions
create or replace function public.apply_booking_promo_voucher(p_booking_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  staff public.staff_profiles%rowtype;
  booking public.bookings%rowtype;
  voucher public.promo_vouchers%rowtype;
  normalized text;
  today_key date := (timezone('Asia/Manila', now()))::date;
  service_cat text;
  service_slug text;
  service_row_id uuid;
  service_parent_id uuid;
  holds int;
  prior int;
  list_price int;
  new_price int;
  discount int;
  is_detailing boolean;
  v_group_ids uuid[];
  v_group_total int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into staff from public.staff_profiles where id = auth.uid() and is_active = true;
  if not found
     or staff.role::text not in ('team_lead', 'admin', 'BossMich', 'assistant_super_admin', 'operations_lead') then
    raise exception 'Only the Team Lead, Branch Admin, or office can apply a voucher.';
  end if;

  normalized := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if char_length(normalized) < 4 or char_length(normalized) > 16 then
    return jsonb_build_object('ok', false, 'error', 'Type a voucher code of 4 to 16 letters or numbers.');
  end if;

  select * into booking from public.bookings where id = p_booking_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ticket not found.');
  end if;
  if staff.role::text not in ('BossMich', 'assistant_super_admin', 'operations_lead')
     and not public.user_has_branch_access(booking.branch::text) then
    raise exception 'Cross-branch voucher application denied.';
  end if;
  if booking.status in ('completed', 'cancelled') then
    return jsonb_build_object('ok', false, 'error', 'That ticket is already closed.');
  end if;
  if booking.promo_voucher_id is not null then
    return jsonb_build_object('ok', false, 'error', 'This ticket already has a voucher.');
  end if;

  select * into voucher
  from public.promo_vouchers
  where code = normalized
  for update;
  if not found or voucher.is_active is not true then
    return jsonb_build_object('ok', false, 'error', 'That voucher code was not found.');
  end if;
  if voucher.starts_on is not null and today_key < voucher.starts_on then
    return jsonb_build_object('ok', false, 'error', 'That voucher is not open yet.');
  end if;
  if voucher.ends_on is not null and today_key > voucher.ends_on then
    return jsonb_build_object('ok', false, 'error', 'That voucher has expired.');
  end if;

  select count(*)::int into holds
  from public.bookings b
  where b.promo_voucher_id = voucher.id
    and b.status not in ('completed', 'cancelled');
  if voucher.uses_count + holds >= voucher.max_uses then
    return jsonb_build_object('ok', false, 'error', 'That voucher has no uses left.');
  end if;

  if booking.customer_id is not null then
    select count(*)::int into prior
    from public.promo_voucher_redemptions r
    where r.voucher_id = voucher.id
      and r.customer_id = booking.customer_id
      and r.consumed_at is not null;
    if prior >= voucher.max_per_customer then
      return jsonb_build_object('ok', false, 'error', 'This customer already used that voucher.');
    end if;
  end if;

  select s.id, lower(coalesce(s.pay_category::text, '')), lower(coalesce(s.slug, '')), s.parent_service_id
  into service_row_id, service_cat, service_slug, service_parent_id
  from public.services s
  where s.id = booking.service_id;

  is_detailing :=
    coalesce(service_cat, '') = 'detailing'
    or coalesce(service_slug, '') in (
      'ceramic-coating',
      'ultimate-ceramic-coating',
      'platinum-ceramic-coating',
      'paint-maintenance',
      'ceramic-paint-maintenance',
      'nano-ceramic-tint',
      'nano-ceramic-pro-tint',
      'nano-ceramic-pro-black-series-tint',
      'ppf',
      'paint-protection-film'
    )
    or coalesce(service_slug, '') like '%ppf%';

  if voucher.applies_to = 'detailing' and not is_detailing then
    return jsonb_build_object('ok', false, 'error', 'That voucher is for detailing only.');
  end if;
  if voucher.applies_to = 'wash' and is_detailing then
    return jsonb_build_object('ok', false, 'error', 'That voucher is for wash and packages only.');
  end if;
  if (voucher.applies_to = 'service' or voucher.service_id is not null) then
    if voucher.service_id is not null
       and booking.service_id is distinct from voucher.service_id
       and service_parent_id is distinct from voucher.service_id then
      return jsonb_build_object('ok', false, 'error', 'That voucher is for a specific service only.');
    end if;
  end if;

  list_price := coalesce(booking.final_price_minor, booking.price_minor, 0);
  if voucher.discount_kind = 'free' then
    new_price := 0;
  elsif voucher.discount_kind in ('fixed', 'amount') then
    new_price := greatest(0, list_price - coalesce(voucher.discount_amount_minor, 0));
  else
    new_price := greatest(0, round(list_price * (1 - (voucher.discount_percent / 100.0)))::int);
  end if;
  discount := greatest(0, list_price - new_price);

  update public.bookings
  set
    promo_voucher_id = voucher.id,
    promo_discount_minor = discount,
    promo_applied_by = staff.id,
    promo_applied_at = clock_timestamp(),
    final_price_minor = new_price,
    updated_at = clock_timestamp()
  where id = booking.id;

  -- Sync any pending POS handoff & pending_payment transaction for this visit
  if booking.visit_group_id is not null then
    select array_agg(b.id),
           coalesce(sum(coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0)), 0)::int
      into v_group_ids, v_group_total
    from public.bookings b
    left join public.services s on s.id = b.service_id
    where b.visit_group_id = booking.visit_group_id
      and not coalesce(b.is_archived, false)
      and b.status::text not in ('completed', 'cancelled');
  else
    v_group_ids := array[booking.id];
    v_group_total := new_price;
  end if;

  update public.pos_handoffs ph
  set amount_minor = v_group_total,
      updated_at = clock_timestamp()
  where ph.booking_id = any(v_group_ids)
    and ph.status = 'pending';

  update public.transactions t
  set amount_minor = v_group_total,
      updated_at = clock_timestamp()
  where t.booking_id = any(v_group_ids)
    and t.status = 'pending_payment';

  insert into public.promo_voucher_redemptions (
    voucher_id, booking_id, customer_id, applied_by, discount_minor
  ) values (
    voucher.id, booking.id, booking.customer_id, staff.id, discount
  );

  return jsonb_build_object(
    'ok', true,
    'voucher_id', voucher.id,
    'code', voucher.code,
    'title', voucher.title,
    'discount_minor', discount,
    'final_price_minor', new_price
  );
end;
$function$;

revoke all on function public.apply_booking_promo_voucher(uuid, text) from public, anon;
grant execute on function public.apply_booking_promo_voucher(uuid, text) to authenticated;

-- Walk-in POS voucher preview (validates eligibility & computes server-side discount)
create or replace function public.preview_pos_promo_voucher(
  p_code text,
  p_service_ids uuid[],
  p_subtotal_minor integer,
  p_customer_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  staff public.staff_profiles%rowtype;
  voucher public.promo_vouchers%rowtype;
  normalized text;
  today_key date := (timezone('Asia/Manila', now()))::date;
  holds int;
  prior int;
  eligible_ids uuid[];
  base_minor int := greatest(0, coalesce(p_subtotal_minor, 0));
  new_price int;
  discount int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into staff from public.staff_profiles where id = auth.uid() and is_active = true;
  if not found
     or staff.role::text not in ('team_lead', 'admin', 'BossMich', 'assistant_super_admin', 'operations_lead') then
    raise exception 'Only authorized staff can validate a voucher.';
  end if;

  normalized := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if char_length(normalized) < 4 or char_length(normalized) > 16 then
    return jsonb_build_object('ok', false, 'error', 'Type a voucher code of 4 to 16 letters or numbers.');
  end if;

  select * into voucher
  from public.promo_vouchers
  where code = normalized;
  if not found or voucher.is_active is not true then
    return jsonb_build_object('ok', false, 'error', 'That voucher code was not found.');
  end if;
  if voucher.starts_on is not null and today_key < voucher.starts_on then
    return jsonb_build_object('ok', false, 'error', 'That voucher is not open yet.');
  end if;
  if voucher.ends_on is not null and today_key > voucher.ends_on then
    return jsonb_build_object('ok', false, 'error', 'That voucher has expired.');
  end if;

  select count(*)::int into holds
  from public.bookings b
  where b.promo_voucher_id = voucher.id
    and b.status not in ('completed', 'cancelled');
  if voucher.uses_count + holds >= voucher.max_uses then
    return jsonb_build_object('ok', false, 'error', 'That voucher has no uses left.');
  end if;

  if p_customer_id is not null then
    select count(*)::int into prior
    from public.promo_voucher_redemptions r
    where r.voucher_id = voucher.id
      and r.customer_id = p_customer_id
      and r.consumed_at is not null;
    if prior >= voucher.max_per_customer then
      return jsonb_build_object('ok', false, 'error', 'This customer already used that voucher.');
    end if;
  end if;

  with picked as (
    select
      s.id,
      s.parent_service_id,
      (
        lower(coalesce(s.pay_category::text, '')) = 'detailing'
        or lower(coalesce(s.slug, '')) in (
          'ceramic-coating',
          'ultimate-ceramic-coating',
          'platinum-ceramic-coating',
          'paint-maintenance',
          'ceramic-paint-maintenance',
          'nano-ceramic-tint',
          'nano-ceramic-pro-tint',
          'nano-ceramic-pro-black-series-tint',
          'ppf',
          'paint-protection-film'
        )
        or lower(coalesce(s.slug, '')) like '%ppf%'
      ) as is_detailing
    from public.services s
    where s.id = any(coalesce(p_service_ids, array[]::uuid[]))
      and s.is_active = true
      and not coalesce(s.is_archived, false)
  )
  select array_agg(p.id)
    into eligible_ids
  from picked p
  where (
    (voucher.applies_to = 'detailing' and p.is_detailing)
    or (voucher.applies_to = 'wash' and not p.is_detailing)
    or (voucher.applies_to = 'service' and voucher.service_id is not null and (p.id = voucher.service_id or p.parent_service_id = voucher.service_id))
    or (voucher.applies_to = 'any' and (voucher.service_id is null or p.id = voucher.service_id or p.parent_service_id = voucher.service_id))
  );

  if eligible_ids is null or array_length(eligible_ids, 1) is null then
    if voucher.applies_to = 'detailing' then
      return jsonb_build_object('ok', false, 'error', 'That voucher is for detailing only.');
    elsif voucher.applies_to = 'wash' then
      return jsonb_build_object('ok', false, 'error', 'That voucher is for wash and packages only.');
    elsif voucher.applies_to = 'service' or voucher.service_id is not null then
      return jsonb_build_object('ok', false, 'error', 'That voucher is for a specific service only.');
    end if;
    return jsonb_build_object('ok', false, 'error', 'No eligible service on this order for that voucher.');
  end if;

  if voucher.discount_kind = 'free' then
    new_price := 0;
  elsif voucher.discount_kind in ('fixed', 'amount') then
    new_price := greatest(0, base_minor - coalesce(voucher.discount_amount_minor, 0));
  else
    new_price := greatest(0, round(base_minor * (1 - (voucher.discount_percent / 100.0)))::int);
  end if;
  discount := greatest(0, base_minor - new_price);

  return jsonb_build_object(
    'ok', true,
    'voucher_id', voucher.id,
    'code', voucher.code,
    'title', voucher.title,
    'discount_kind', voucher.discount_kind,
    'discount_percent', voucher.discount_percent,
    'discount_amount_minor', voucher.discount_amount_minor,
    'discount_minor', discount,
    'final_price_minor', new_price,
    'eligible_service_ids', to_jsonb(eligible_ids)
  );
end;
$function$;

revoke all on function public.preview_pos_promo_voucher(text, uuid[], integer, uuid) from public, anon;
grant execute on function public.preview_pos_promo_voucher(text, uuid[], integer, uuid) to authenticated;

-- Walk-in POS voucher consumption upon paid sale (idempotent per voucher+sale)
create or replace function public.consume_pos_sale_promo_voucher(
  p_code text,
  p_sale_id uuid,
  p_customer_id uuid default null,
  p_discount_minor integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  normalized text;
  voucher public.promo_vouchers%rowtype;
  existing_id uuid;
  v_sale_branch text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  if not exists (
    select 1 from public.staff_profiles sp
    where sp.id = auth.uid()
      and sp.is_active = true
      and sp.role::text in ('BossMich', 'assistant_super_admin', 'admin')
  ) then
    raise exception 'forbidden';
  end if;

  if p_sale_id is null then
    return jsonb_build_object('ok', false, 'error', 'Sale not found.');
  end if;
  select s.branch::text into v_sale_branch from public.sales s where s.id = p_sale_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Sale not found.');
  end if;
  if public.current_user_role() is distinct from 'BossMich'
     and not public.user_has_branch_access(v_sale_branch) then
    raise exception 'forbidden';
  end if;

  normalized := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  select * into voucher from public.promo_vouchers where code = normalized for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Voucher not found.');
  end if;

  select r.id into existing_id
  from public.promo_voucher_redemptions r
  where r.voucher_id = voucher.id
    and r.sale_id = p_sale_id
  limit 1;
  if existing_id is not null then
    return jsonb_build_object('ok', true, 'already', true, 'voucher_id', voucher.id);
  end if;

  if voucher.uses_count >= voucher.max_uses then
    return jsonb_build_object('ok', false, 'error', 'That voucher has no uses left.');
  end if;

  update public.promo_vouchers
  set uses_count = uses_count + 1,
      updated_at = clock_timestamp()
  where id = voucher.id;

  insert into public.promo_voucher_redemptions (
    voucher_id, booking_id, sale_id, customer_id, applied_by, discount_minor, consumed_at
  ) values (
    voucher.id,
    null,
    p_sale_id,
    p_customer_id,
    auth.uid(),
    greatest(0, coalesce(p_discount_minor, 0)),
    clock_timestamp()
  );

  return jsonb_build_object('ok', true, 'voucher_id', voucher.id, 'uses_count', voucher.uses_count + 1);
end;
$function$;

revoke all on function public.consume_pos_sale_promo_voucher(text, uuid, uuid, integer) from public, anon;
grant execute on function public.consume_pos_sale_promo_voucher(text, uuid, uuid, integer) to authenticated;

-- Allow Branch Admin to settle a queue handoff whose discount matches the server-recorded
-- booking promo voucher while STILL blocking any ad-hoc POS discount.
create or replace function public.assert_branch_admin_pos_cart(payload jsonb)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  line jsonb;
  v_handoff uuid := nullif(payload->>'pos_handoff_id', '')::uuid;
  v_reason text := trim(coalesce(payload->>'discount_reason', ''));
  v_discount int := coalesce((payload->>'discount_minor')::int, 0);
  v_role text := public.current_user_role();
  v_service uuid;
  v_ok boolean;
  v_verified_promo int := 0;
begin
  if v_role is distinct from 'admin' then
    return;
  end if;

  if v_handoff is not null then
    select coalesce(sum(coalesce(b.promo_discount_minor, 0)), 0)::int
      into v_verified_promo
    from public.pos_handoffs ph
    join public.bookings ref on ref.id = ph.booking_id
    join public.bookings b
      on b.id = ref.id
      or (ref.visit_group_id is not null and b.visit_group_id = ref.visit_group_id)
    where ph.id = v_handoff
      and not coalesce(b.is_archived, false)
      and b.promo_voucher_id is not null;
  end if;

  if v_discount > v_verified_promo
     or (length(v_reason) > 0 and (v_verified_promo <= 0 or v_reason not ilike 'Promo voucher%')) then
    raise exception 'Branch Admin cannot apply POS discounts';
  end if;

  for line in select * from jsonb_array_elements(coalesce(payload->'lines', '[]'::jsonb))
  loop
    if coalesce(line->>'item_type', '') = 'service' then
      if v_handoff is null then
        raise exception 'Branch Admin sells merch and coffee only — open a queue ticket for bay jobs';
      end if;
      v_service := nullif(line->>'service_id', '')::uuid;
      if v_service is null then
        raise exception 'Queue ticket has no linked service';
      end if;
      select exists (
        select 1
        from public.pos_handoffs ph
        join public.bookings b on b.id = ph.booking_id
        where ph.id = v_handoff
          and (
            b.service_id = v_service
            or (
              b.visit_group_id is not null
              and exists (
                select 1
                from public.bookings sib
                where sib.visit_group_id = b.visit_group_id
                  and sib.service_id = v_service
              )
            )
          )
      ) into v_ok;
      if not coalesce(v_ok, false) then
        raise exception 'Branch Admin cannot add bay or detailing services on the counter';
      end if;
    end if;
  end loop;
end;
$function$;

-- ----------------------------------------------------------------------------
-- 3. F6 (6.1): Single selection per detailing service on the same job
-- ----------------------------------------------------------------------------
create or replace function public.guard_duplicate_detailing_booking()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_plate text := public.normalize_plate_number(new.vehicle_plate);
  v_day date := (new.scheduled_start at time zone 'Asia/Manila')::date;
begin
  if v_plate = '' or v_day is null or new.service_id is null
     or coalesce(new.is_archived, false)
     or new.status::text in ('completed', 'cancelled', 'no_show')
     or not exists (
       select 1 from public.services s
       where s.id = new.service_id
         and lower(btrim(coalesce(s.pay_category, ''))) in ('detailing', 'ppf')
     ) then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(concat_ws('|', 'detailing-booking', v_plate, new.service_id, new.branch, v_day), 0)
  );

  if exists (
    select 1
    from public.bookings b
    where public.normalize_plate_number(b.vehicle_plate) = v_plate
      and b.service_id = new.service_id
      and b.branch = new.branch
      and (b.scheduled_start at time zone 'Asia/Manila')::date = v_day
      and not coalesce(b.is_archived, false)
      and b.status::text not in ('completed', 'cancelled', 'no_show')
      and (new.id is null or b.id <> new.id)
  ) then
    raise exception using
      errcode = '23505',
      message = 'This car already has a booking for this service at this branch on this day.';
  end if;

  return new;
end;
$function$;

-- Tighten assert_pos_sale_integrity to also enforce max qty 1 and no duplicate detailing service per sale
create or replace function public.assert_pos_sale_integrity(payload jsonb)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  line jsonb;
  v_customer uuid := nullif(payload->>'customer_id', '')::uuid;
  v_handoff uuid := nullif(payload->>'pos_handoff_id', '')::uuid;
  v_method text := lower(trim(coalesce(payload->>'payment_method', 'cash')));
  v_ref text := trim(coalesce(payload->>'payment_ref', ''));
  v_reason text := trim(coalesce(payload->>'discount_reason', ''));
  v_stamps int;
  v_need int;
  award_count int := 0;
  bday_count int := 0;
  catalog_price int;
  unit int;
  qty int;
  item_type text;
  v_size text;
  v_methods jsonb;
  v_allowed boolean := false;
  v_opts jsonb;
  v_sized int;
  v_handoff_amount int;
  v_handoff_status text;
  v_handoff_booking uuid;
  v_handoff_svc_sum int := 0;
  v_handoff_svc_count int := 0;
  v_svc_id uuid;
  v_has_promo boolean := false;
  v_seen_detailing uuid[] := array[]::uuid[];
  v_is_detailing boolean := false;
begin
  select case
    when jsonb_typeof(payment_methods) = 'array' and jsonb_array_length(payment_methods) > 0
      then payment_methods
    else '[{"value":"cash"},{"value":"gcash"},{"value":"card"}]'::jsonb
  end
  into v_methods
  from public.ops_pos_settings
  where id = 1;

  if v_methods is null then
    v_methods := '[{"value":"cash"},{"value":"gcash"},{"value":"card"}]'::jsonb;
  end if;

  if v_method = 'split' then
    if coalesce((payload->>'cash_minor')::int, 0) <= 0
       or coalesce((payload->>'gcash_minor')::int, 0) <= 0 then
      raise exception 'Split the ticket between cash and GCash';
    end if;
    v_allowed := true;
  else
    select exists (
      select 1
      from jsonb_array_elements(v_methods) as m
      where lower(trim(coalesce(
        case when jsonb_typeof(m) = 'object' then m->>'value' else m #>> '{}' end,
        ''
      ))) = v_method
    ) into v_allowed;
  end if;

  if not coalesce(v_allowed, false) then
    raise exception 'Payment method is not enabled in POS settings';
  end if;

  if v_method <> 'cash' and length(v_ref) < 4 then
    raise exception 'Payment reference required for %', v_method;
  end if;

  if v_handoff is not null then
    select ph.amount_minor, ph.status, ph.booking_id
      into v_handoff_amount, v_handoff_status, v_handoff_booking
    from public.pos_handoffs ph
    where ph.id = v_handoff
    for update;

    if not found then
      raise exception 'POS handoff not found';
    end if;
    if v_handoff_status <> 'pending' then
      raise exception 'This queue handoff is no longer pending';
    end if;
    if nullif(payload->>'booking_id', '')::uuid is distinct from v_handoff_booking then
      raise exception 'This payment does not match its queue ticket. Reload POS before charging.';
    end if;
    if not exists (
      select 1
      from public.pos_handoffs ph
      join public.bookings b on b.id = ph.booking_id
      where ph.id = v_handoff
        and ph.branch = payload->>'branch'
        and b.branch = ph.branch
    ) then
      raise exception 'Save this sale to the ticket''s own branch.';
    end if;
    if exists (
      select 1
      from public.bookings b
      left join public.bookings ref on ref.id = v_handoff_booking
      where not coalesce(b.is_archived, false)
        and b.status::text not in ('for_payment', 'completed', 'cancelled', 'no_show')
        and (
          b.id = v_handoff_booking
          or (ref.visit_group_id is not null and b.visit_group_id = ref.visit_group_id)
        )
    ) then
      raise exception 'A service on this visit is not ready for payment. Return the ticket to the queue.';
    end if;
  elsif nullif(payload->>'booking_id', '') is not null then
    raise exception 'Open the queue ticket in POS before charging it.';
  end if;

  for line in select * from jsonb_array_elements(coalesce(payload->'lines', '[]'::jsonb))
  loop
    qty := coalesce((line->>'quantity')::int, 1);
    if qty < 1 or qty > 99 then
      raise exception 'Quantity must be between 1 and 99';
    end if;
    unit := coalesce((line->>'unit_price_minor')::int, 0);
    if unit < 0 then
      raise exception 'Negative line price is not allowed';
    end if;

    if coalesce((line->>'is_loyalty_award')::boolean, false)
       and not coalesce((line->>'is_birthday_award')::boolean, false) then
      award_count := award_count + 1;
      if v_customer is null then
        raise exception 'Link a customer before redeeming loyalty';
      end if;
      if unit <> 0 then
        raise exception 'Loyalty award lines must be free';
      end if;
    end if;

    if coalesce((line->>'is_birthday_award')::boolean, false) then
      bday_count := bday_count + 1;
      if v_customer is null then
        raise exception 'Link a customer before redeeming a birthday perk';
      end if;
    end if;

    if coalesce((line->>'is_loyalty_award')::boolean, false)
       or coalesce((line->>'is_birthday_award')::boolean, false)
       or coalesce((line->>'is_membership_included')::boolean, false) then
      continue;
    end if;

    item_type := line->>'item_type';

    -- F6: single selection per detailing service on the same job
    if item_type = 'service' then
      v_svc_id := nullif(trim(coalesce(line->>'service_id', '')), '')::uuid;
      if v_svc_id is not null then
        select exists (
          select 1 from public.services s
          where s.id = v_svc_id
            and lower(btrim(coalesce(s.pay_category, ''))) in ('detailing', 'ppf')
        ) into v_is_detailing;
        if coalesce(v_is_detailing, false) then
          if qty > 1 or v_svc_id = any(v_seen_detailing) then
            raise exception 'A detailing service can only be selected once per job';
          end if;
          v_seen_detailing := array_append(v_seen_detailing, v_svc_id);
        end if;
      end if;
    end if;

    if v_handoff is not null and item_type = 'service' then
      if v_svc_id is null then
        raise exception 'Queue ticket service line is missing service_id';
      end if;
      if not exists (select 1 from public.services s where s.id = v_svc_id) then
        raise exception 'Queue ticket service not found';
      end if;
      v_handoff_svc_sum := v_handoff_svc_sum + (unit * qty);
      v_handoff_svc_count := v_handoff_svc_count + 1;
      continue;
    end if;

    if item_type = 'product' then
      v_size := nullif(trim(coalesce(line->>'size_label', '')), '');
      select p.price_minor, coalesce(p.size_options, '[]'::jsonb)
        into catalog_price, v_opts
      from public.products p
      where p.id = (line->>'product_id')::uuid and p.is_active and not p.is_archived;
      if catalog_price is null then
        raise exception 'Product not found or inactive';
      end if;
      if v_size is not null then
        select (elem->>'price_minor')::int into v_sized
        from jsonb_array_elements(v_opts) elem
        where lower(trim(coalesce(elem->>'label', ''))) = lower(v_size)
        limit 1;
        if v_sized is null then
          raise exception 'That size is not on this product';
        end if;
        catalog_price := v_sized;
      elsif jsonb_typeof(v_opts) = 'array' and jsonb_array_length(v_opts) > 0 then
        raise exception 'Pick a size for this product';
      end if;
    elsif item_type = 'service' then
      v_size := nullif(trim(coalesce(line->>'vehicle_size', '')), '');
      catalog_price := null;
      if v_size is not null then
        select ssp.price_minor into catalog_price
        from public.service_size_prices ssp
        join public.services s on s.id = ssp.service_id
        where ssp.service_id = (line->>'service_id')::uuid
          and ssp.size_slug = v_size
          and s.is_active
          and not s.is_archived;
      end if;
      if catalog_price is null then
        select s.price_minor into catalog_price
        from public.services s
        where s.id = (line->>'service_id')::uuid and s.is_active and not s.is_archived;
      end if;
      if catalog_price is null then
        raise exception 'Service not found or inactive';
      end if;
    else
      continue;
    end if;

    if unit > catalog_price then
      raise exception 'Line priced above catalog';
    end if;
    if unit < catalog_price and length(v_reason) < 3 then
      raise exception 'Discount needs a reason (3+ characters)';
    end if;
  end loop;

  if v_handoff is not null then
    if v_handoff_svc_count < 1 then
      raise exception 'Queue handoff checkout must include a linked service line';
    end if;
    select exists (
      select 1
      from public.bookings b
      left join public.bookings ref on ref.id = v_handoff_booking
      where b.promo_voucher_id is not null
        and (
          b.id = v_handoff_booking
          or (ref.visit_group_id is not null and b.visit_group_id = ref.visit_group_id)
        )
    ) into v_has_promo;
    if coalesce(v_handoff_amount, 0) <= 0 and not coalesce(v_has_promo, false) then
      raise exception 'Queue handoff ticket total cannot be zero without a promo voucher';
    end if;
    if exists (
      with expected as (
        select b.service_id,
               count(*)::int as n,
               sum(coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0))::int as amount
        from public.bookings b
        left join public.services s on s.id = b.service_id
        left join public.bookings ref on ref.id = v_handoff_booking
        where not coalesce(b.is_archived, false)
          and b.status::text not in ('completed', 'cancelled')
          and (
            b.id = v_handoff_booking
            or (ref.visit_group_id is not null and b.visit_group_id = ref.visit_group_id)
          )
        group by b.service_id
      ),
      charged as (
        select nullif(trim(coalesce(l->>'service_id', '')), '')::uuid as service_id,
               sum(coalesce((l->>'quantity')::int, 1))::int as n,
               sum(coalesce((l->>'quantity')::int, 1) * coalesce((l->>'unit_price_minor')::int, 0))::int as amount
        from jsonb_array_elements(coalesce(payload->'lines', '[]'::jsonb)) l
        where l->>'item_type' = 'service'
          and not coalesce((l->>'is_loyalty_award')::boolean, false)
          and not coalesce((l->>'is_birthday_award')::boolean, false)
          and not coalesce((l->>'is_membership_included')::boolean, false)
        group by 1
      )
      select 1
      from expected e
      full join charged c on c.service_id = e.service_id
      where e.n is distinct from c.n
         or abs(coalesce(e.amount, 0) - coalesce(c.amount, 0)) > 1
    ) then
      raise exception 'Queue ticket services do not match this visit. Reload POS before charging.';
    end if;
    if abs(v_handoff_svc_sum - coalesce(v_handoff_amount, 0)) > 1 then
      raise exception 'Queue ticket service total (%) does not match handoff amount (%)',
        v_handoff_svc_sum, coalesce(v_handoff_amount, 0);
    end if;
  end if;

  if award_count > 1 then
    raise exception 'One loyalty award per sale';
  end if;
  if bday_count > 1 then
    raise exception 'One birthday award per sale';
  end if;

  if award_count > 0 then
    select c.loyalty_stamps into v_stamps from public.customers c where c.id = v_customer;
    select min(m.threshold_points) into v_need
    from public.loyalty_milestones m
    where coalesce(m.is_active, true)
      and m.threshold_points <= coalesce(v_stamps, 0);
    if v_need is null then
      raise exception 'Customer has no redeemable loyalty reward';
    end if;
  end if;

  if bday_count > 0
     and to_regclass('public.customer_birthday_perks') is not null
     and not exists (
       select 1
       from public.customer_birthday_perks p
       where p.customer_id = v_customer
         and p.status = 'available'
         and p.expires_at > clock_timestamp()
     ) then
    raise exception 'No birthday perk available';
  end if;
end;
$function$;

-- ----------------------------------------------------------------------------
-- 4. F7 (4.5): Allow crew reassignment in final_checking and redo
-- ----------------------------------------------------------------------------
create or replace function public.sync_queue_assignments(
  input_booking_id uuid,
  input_staff_ids uuid[]
)
returns table(
  id uuid,
  booking_id uuid,
  staff_id uuid,
  started_at timestamptz,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  caller_id uuid := (select auth.uid());
  caller_role text;
  target_booking public.bookings%rowtype;
  selected_staff_ids uuid[];
  current_staff_ids uuid[];
  invalid_staff_ids uuid[];
  not_timed_in_ids uuid[];
  mutation_time timestamptz := clock_timestamp();
  today_manila date := (timezone('Asia/Manila', now()))::date;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  caller_role := public.current_user_role();
  if caller_role not in ('BossMich', 'team_lead', 'assistant_super_admin', 'operations_lead') then
    raise exception using errcode = '42501',
      message = 'Assignment synchronization is restricted to BossMich, ASA, team lead, or operations lead';
  end if;

  if caller_role = 'assistant_super_admin' and not public.asa_has_grant('queue_all') then
    raise exception using errcode = '42501',
      message = 'Assignment sync requires the queue_all grant';
  end if;

  select b.* into target_booking from public.bookings b
  where b.id = input_booking_id and not coalesce(b.is_archived, false) for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Booking not found';
  end if;
  if caller_role <> 'operations_lead' and not public.user_has_branch_access(target_booking.branch) then
    raise exception using errcode = '42501', message = 'You do not have access to synchronize assignments for this branch';
  end if;

  select coalesce(array_agg(distinct selected_id order by selected_id), array[]::uuid[])
  into selected_staff_ids from unnest(coalesce(input_staff_ids, array[]::uuid[])) selected_id where selected_id is not null;

  select array_agg(selected_id order by selected_id) into invalid_staff_ids
  from unnest(selected_staff_ids) selected_id
  left join public.staff_profiles sp on sp.id = selected_id
  where sp.id is null or sp.role::text not in ('staff', 'team_lead') or not coalesce(sp.is_active, false)
     or coalesce(sp.is_archived, false)
     or (sp.branch_slug is distinct from target_booking.branch
       and not exists (select 1 from public.staff_branch_assignments sba where sba.staff_id = selected_id and sba.branch_slug = target_booking.branch));

  if invalid_staff_ids is not null then
    raise exception using errcode = '23514',
      message = 'Every selected crew member must be active staff or team lead assigned to the booking branch';
  end if;

  select array_agg(selected_id order by selected_id) into not_timed_in_ids
  from unnest(selected_staff_ids) selected_id
  where not exists (
    select 1 from public.staff_attendance sa
    where sa.staff_id = selected_id and sa.attendance_date = today_manila
      and sa.status in ('present', 'late')
      and (sa.branch_slug is null or sa.branch_slug = target_booking.branch)
  );

  if not_timed_in_ids is not null then
    raise exception using errcode = '23514',
      message = 'Crew must time in (present or late) before they can be assigned to a job';
  end if;

  select coalesce(array_agg(qa.staff_id order by qa.staff_id), array[]::uuid[]) into current_staff_ids
  from public.queue_assignments qa where qa.booking_id = input_booking_id and qa.status = 'active';

  if target_booking.status::text not in ('waiting', 'in_progress', 'final_checking', 'redo') then
    if coalesce(current_staff_ids, array[]::uuid[]) = coalesce(selected_staff_ids, array[]::uuid[]) then
      return query select qa.id, qa.booking_id, qa.staff_id, qa.started_at, qa.status::text, qa.created_at
      from public.queue_assignments qa where qa.booking_id = input_booking_id and qa.status = 'active'
      order by qa.created_at, qa.id;
      return;
    end if;
    raise exception using errcode = '23514',
      message = 'Assignments can only change while a booking is waiting, in progress, final checking, or redo';
  end if;

  insert into public.queue_assignments (booking_id, staff_id, assigned_by, status, started_at, created_at, task_name)
  select target_booking.id, selected_id, caller_id, 'active',
    case when target_booking.status::text = 'in_progress' then mutation_time else null end, mutation_time, 'Queue service'
  from unnest(selected_staff_ids) selected_id
  where not exists (select 1 from public.queue_assignments qa where qa.booking_id = target_booking.id and qa.staff_id = selected_id and qa.status = 'active');

  update public.queue_assignments qa
  set status = 'released',
      released_at = coalesce(qa.released_at, mutation_time),
      completed_at = coalesce(qa.completed_at, mutation_time)
  where qa.booking_id = input_booking_id
    and qa.status = 'active'
    and not (qa.staff_id = any(selected_staff_ids));

  update public.bookings b
  set assigned_staff_id = selected_staff_ids[1],
      updated_at = mutation_time
  where b.id = input_booking_id;

  return query select qa.id, qa.booking_id, qa.staff_id, qa.started_at, qa.status::text, qa.created_at
  from public.queue_assignments qa where qa.booking_id = input_booking_id and qa.status = 'active'
  order by qa.created_at, qa.id;
end;
$function$;

revoke all on function public.sync_queue_assignments(uuid, uuid[]) from public, anon;
grant execute on function public.sync_queue_assignments(uuid, uuid[]) to authenticated, service_role;

commit;
