-- D-036 (owner decision 28 Dec 2026): Void a wrong sale in the app.
--   * A Branch Admin asks, for a sale of their own branch, with a reason (5+ letters).
--   * Only the Owner or an assistant owner (ASA with the finance_write grant; on 28 Dec Lucy, Robert and B... all
--     hold it) approves or rejects. The Owner or an assistant owner may void directly (asked + approved at once).
--   * Approving undoes what the sale did: the sale becomes 'voided' (so Finance, the Daily Sheet and commissions,
--     which all count only paid sales, drop it; the referral trigger un-qualifies a referral), sold stock goes back,
--     the points it earned or spent are reversed, the stamps it gave or took are reversed (sales from this
--     migration on record them), a walk-in voucher use is given back, and the car goes back to "For payment" so
--     it can be rung up again (unless another paid sale still covers it).
--   * Refused when Finance already accepted that day's Daily Sheet, or that day's pay period is locked.
--   * Every ask, approval and rejection is in audit_logs; approvers and the asker get a bell notification.
-- The request table is read-only to the browser; all writes go through the functions below.
-- Undo: scripts/rollback/20261228120000_sale_void_requests.revert.sql
begin;

do $guard$
begin
  if not exists (select 1 from pg_proc where oid = to_regprocedure('public.is_super_admin()')::oid) then
    raise exception 'public.is_super_admin() is missing; review before adding Void sale';
  end if;
  if to_regprocedure('public.asa_has_grant(text)') is null or to_regprocedure('public.current_user_role()') is null
     or to_regprocedure('public.user_has_branch_access(text)') is null
     or to_regprocedure('public.complete_pos_sale_impl(jsonb)') is null
     or to_regprocedure('public.redeem_pos_loyalty_awards(jsonb)') is null then
    raise exception 'a helper Void sale needs (asa_has_grant, current_user_role, user_has_branch_access, complete_pos_sale_impl, redeem_pos_loyalty_awards) is missing';
  end if;
  if md5(pg_get_functiondef('public.complete_pos_sale(jsonb)'::regprocedure)) <> 'b07c7b11f41d42c4761bb466f3aaf69f' then
    raise exception 'public.complete_pos_sale(jsonb) changed since 28 Dec; review before replacing it';
  end if;
  if (select md5(pg_get_constraintdef(oid)) from pg_constraint
      where conname = 'product_stock_movements_movement_type_check' and conrelid = 'public.product_stock_movements'::regclass)
     is distinct from 'c5a449db5e7a78f7aeeb798a9b444d4e' then
    raise exception 'product_stock_movements_movement_type_check changed since 28 Dec; review before widening it';
  end if;
  if to_regclass('public.sale_void_requests') is not null then
    raise exception 'public.sale_void_requests already exists; this migration ran before';
  end if;
end
$guard$;

-- 1. Each sale records the stamps it gave and took (null on sales before this migration: a void leaves stamps).
alter table public.sales add column if not exists stamps_awarded integer;
alter table public.sales add column if not exists stamps_redeemed integer;

-- 2. Stock that a void returns is its own movement type.
alter table public.product_stock_movements drop constraint product_stock_movements_movement_type_check;
alter table public.product_stock_movements add constraint product_stock_movements_movement_type_check
  check (movement_type = any (array['sale', 'restock', 'recon_adjust', 'owner_set', 'coffee_recipe', 'transfer',
    'points_claim', 'points_return', 'sale_void']));

-- 3. Requests.
create table public.sale_void_requests (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id),
  branch text not null,
  reason text not null check (length(trim(reason)) >= 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  reversed jsonb
);
create unique index sale_void_requests_one_open on public.sale_void_requests (sale_id) where status = 'pending';
create index sale_void_requests_status_branch on public.sale_void_requests (status, branch);

-- Who may approve: the Owner, or an assistant owner with finance_write.
CREATE OR REPLACE FUNCTION public.can_approve_sale_void()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.is_super_admin() or public.asa_has_grant('finance_write');
$function$;

alter table public.sale_void_requests enable row level security;
revoke all on public.sale_void_requests from anon, authenticated;
grant select on public.sale_void_requests to authenticated;
create policy sale_void_requests_read on public.sale_void_requests for select to authenticated
  using (
    (select public.can_approve_sale_void())
    or ((select public.current_user_role()) = 'admin' and public.user_has_branch_access(branch))
  );

-- 4. The sale records its stamps. Same steps as before; only the two stamp counts are new.
CREATE OR REPLACE FUNCTION public.complete_pos_sale(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  result jsonb;
  sale uuid;
  v_discount integer;
  v_customer uuid := nullif(payload->>'customer_id', '')::uuid;
  v_before integer;
  v_after integer;
begin
  perform public.assert_branch_admin_pos_cart(payload);
  perform public.assert_pos_sale_integrity(payload);
  result := public.complete_pos_sale_impl(payload);
  sale := nullif(result->>'sale_id', '')::uuid;
  v_discount := greatest(coalesce((payload->>'discount_minor')::int, 0), 0);
  if v_customer is not null then
    select c.loyalty_stamps into v_before from public.customers c where c.id = v_customer;
  end if;
  perform public.redeem_pos_loyalty_awards(payload);
  if v_customer is not null then
    select c.loyalty_stamps into v_after from public.customers c where c.id = v_customer;
  end if;
  if sale is not null then
    update public.sales
    set
      payment_ref = nullif(trim(coalesce(payload->>'payment_ref', '')), ''),
      discount_reason = nullif(trim(coalesce(payload->>'discount_reason', '')), ''),
      discount_minor = v_discount,
      subtotal_minor = total_minor + v_discount,
      stamps_awarded = greatest(coalesce((result->>'stamps_awarded')::int, 0), 0),
      stamps_redeemed = greatest(coalesce(v_before, 0) - coalesce(v_after, 0), 0)
    where id = sale;
  end if;
  return result;
end;
$function$;

-- 5. The one place a void is undone. Not callable from the browser.
CREATE OR REPLACE FUNCTION public.apply_sale_void(p_sale uuid, p_actor uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  s public.sales%rowtype;
  v_day date;
  v_sheet text;
  mv record;
  red record;
  v_size text;
  v_sizes integer;
  v_rows integer;
  v_stock integer := 0;
  v_stock_unsure integer := 0;
  v_points integer := 0;
  v_stamps integer := 0;
  v_stamps_unknown boolean := false;
  v_vouchers integer := 0;
  v_tickets integer := 0;
  v_reversed jsonb;
begin
  select * into s from public.sales where id = p_sale for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Sale not found.';
  end if;
  if s.status <> 'paid' then
    raise exception using errcode = '23514', message = format('This sale is %s, not paid, so there is nothing to void.', s.status);
  end if;

  v_day := (s.occurred_at at time zone 'Asia/Manila')::date;
  select ds.status into v_sheet from public.daily_sheets ds where ds.branch = s.branch and ds.business_date = v_day limit 1;
  if v_sheet = 'approved' then
    raise exception using errcode = '23514',
      message = 'Finance already accepted this day''s Daily Sheet. Return the sheet first, then void.';
  end if;
  if exists (
    select 1 from public.payroll_period_locks l
    where l.branch = s.branch and v_day between l.period_start and l.period_end
  ) then
    raise exception using errcode = '23514', message = 'Pay for this day is locked. Unlock the pay period first, then void.';
  end if;

  -- Money: the sale leaves every paid total (Finance, Daily Sheet, commissions, KPIs).
  update public.sales
  set status = 'voided',
      notes = trim(both ' · ' from coalesce(notes, '') || ' · voided: ' || p_reason),
      updated_at = clock_timestamp()
  where id = s.id;

  -- Stock: put back what the sale took, for resellable items, on the same size row.
  perform set_config('hakum.allow_stock_decrease', '1', true);
  for mv in
    select m.product_id, m.delta, m.branch_slug, m.size_key, p.usage_kind
    from public.product_stock_movements m
    join public.products p on p.id = m.product_id
    where m.sale_id = s.id and m.movement_type = 'sale' and m.delta < 0
  loop
    if coalesce(mv.usage_kind, 'resellable') <> 'resellable' then
      continue;
    end if;
    v_size := mv.size_key;
    if v_size is null then
      select min(pbs.size_key), count(*) into v_size, v_sizes
      from public.product_branch_stock pbs
      where pbs.product_id = mv.product_id and pbs.branch_slug = coalesce(mv.branch_slug, s.branch);
      if v_sizes <> 1 then
        v_stock_unsure := v_stock_unsure - mv.delta;
        continue;
      end if;
    end if;
    update public.product_branch_stock pbs
    set qty = pbs.qty - mv.delta, updated_at = clock_timestamp()
    where pbs.product_id = mv.product_id
      and pbs.branch_slug = coalesce(mv.branch_slug, s.branch)
      and pbs.size_key = v_size;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      v_stock_unsure := v_stock_unsure - mv.delta;
      continue;
    end if;
    insert into public.product_stock_movements (product_id, delta, reason, sale_id, created_by, movement_type, branch_slug, size_key)
    values (mv.product_id, -mv.delta, 'pos_void', s.id, p_actor, 'sale_void', coalesce(mv.branch_slug, s.branch), v_size);
    v_stock := v_stock - mv.delta;
  end loop;
  perform set_config('hakum.allow_stock_decrease', '', true);

  -- Points and stamps.
  if s.customer_id is not null then
    select coalesce(sum(l.delta), 0) into v_points
    from public.loyalty_ledger l
    where l.sale_id = s.id and l.customer_id = s.customer_id;
    if v_points <> 0 then
      insert into public.loyalty_ledger (customer_id, delta, reason, sale_id)
      values (s.customer_id, -v_points, 'sale_void', s.id);
      update public.customers
      set loyalty_points = greatest(loyalty_points - v_points, 0), updated_at = clock_timestamp()
      where id = s.customer_id;
    end if;

    if s.stamps_awarded is null then
      v_stamps_unknown := true;
    else
      v_stamps := coalesce(s.stamps_awarded, 0) - coalesce(s.stamps_redeemed, 0);
      if v_stamps <> 0 then
        update public.customers
        set loyalty_stamps = greatest(loyalty_stamps - v_stamps, 0), updated_at = clock_timestamp()
        where id = s.customer_id;
      end if;
    end if;
  end if;

  -- Vouchers used at the counter on this sale (a voucher tied to the booking stays with the booking).
  for red in
    select r.id, r.voucher_id from public.promo_voucher_redemptions r
    where r.sale_id = s.id and r.booking_id is null
  loop
    update public.promo_vouchers
    set uses_count = greatest(uses_count - 1, 0), updated_at = clock_timestamp()
    where id = red.voucher_id;
    delete from public.promo_voucher_redemptions where id = red.id;
    v_vouchers := v_vouchers + 1;
  end loop;

  -- The car goes back to "For payment", unless another paid sale still covers it.
  if not exists (
    select 1 from public.sales o
    where o.id <> s.id and o.status = 'paid'
      and ((s.booking_id is not null and o.booking_id = s.booking_id)
        or (s.pos_handoff_id is not null and o.pos_handoff_id = s.pos_handoff_id))
  ) then
    if s.pos_handoff_id is not null then
      update public.pos_handoffs
      set status = 'pending', completed_at = null, updated_at = clock_timestamp()
      where id = s.pos_handoff_id and status = 'completed';
      update public.transactions t
      set status = 'pending_payment', updated_at = clock_timestamp()
      where t.status = 'completed'
        and (t.pos_handoff_id = s.pos_handoff_id or (s.booking_id is not null and t.booking_id = s.booking_id));
    end if;
    if s.booking_id is not null then
      with reopened as (
        update public.bookings b
        set status = 'for_payment', completed_at = null, updated_at = clock_timestamp()
        where b.status = 'completed'
          and (
            b.id = s.booking_id
            or (
              b.visit_group_id is not null
              and b.visit_group_id = (select vb.visit_group_id from public.bookings vb where vb.id = s.booking_id)
              and b.completed_at between s.created_at - interval '5 seconds' and s.created_at + interval '2 minutes'
            )
          )
        returning 1
      )
      select count(*) into v_tickets from reopened;
    end if;
  end if;

  v_reversed := jsonb_build_object(
    'stock_returned', v_stock,
    'stock_unsure', v_stock_unsure,
    'points_removed', v_points,
    'stamps_removed', v_stamps,
    'stamps_unknown', v_stamps_unknown,
    'vouchers_returned', v_vouchers,
    'tickets_reopened', v_tickets
  );

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  values (
    p_actor,
    public.current_user_role(),
    'sale.voided',
    'sale',
    s.id::text,
    format('Voided sale · %s · %s', coalesce(s.branch, '?'), to_char(s.total_minor / 100.0, 'FM999,999,990.00')),
    jsonb_build_object('branch', s.branch, 'total_minor', s.total_minor, 'payment_method', s.payment_method,
      'occurred_at', s.occurred_at, 'reason', p_reason, 'reversed', v_reversed)
  );

  return v_reversed;
end;
$function$;

-- 6. Ask (Branch Admin) or void at once (Owner / assistant owner).
CREATE OR REPLACE FUNCTION public.request_sale_void(p_sale_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text := public.current_user_role();
  v_reason text := trim(coalesce(p_reason, ''));
  v_approver boolean := public.can_approve_sale_void();
  s record;
  v_id uuid;
  v_reversed jsonb;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'Sign in first.';
  end if;
  if length(v_reason) < 5 then
    raise exception using errcode = '22023', message = 'Write the reason (at least 5 letters).';
  end if;
  select id, branch, status, total_minor into s from public.sales where id = p_sale_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Sale not found.';
  end if;
  if not (v_approver or (v_role = 'admin' and public.user_has_branch_access(s.branch))) then
    raise exception using errcode = '42501',
      message = 'Only this branch''s Branch Admin, the Owner or an assistant owner can ask to void this sale.';
  end if;
  if s.status <> 'paid' then
    raise exception using errcode = '23514', message = format('This sale is %s, not paid, so there is nothing to void.', s.status);
  end if;
  if exists (select 1 from public.sale_void_requests r where r.sale_id = p_sale_id and r.status = 'pending') then
    raise exception using errcode = '23505', message = 'A void for this sale is already waiting for approval.';
  end if;

  insert into public.sale_void_requests (sale_id, branch, reason, requested_by)
  values (p_sale_id, s.branch, v_reason, v_uid)
  returning id into v_id;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  values (v_uid, v_role, 'sale.void_requested', 'sale', p_sale_id::text,
    format('Void asked · %s · %s', coalesce(s.branch, '?'), to_char(s.total_minor / 100.0, 'FM999,999,990.00')),
    jsonb_build_object('request_id', v_id, 'branch', s.branch, 'total_minor', s.total_minor, 'reason', v_reason));

  if v_approver then
    v_reversed := public.apply_sale_void(p_sale_id, v_uid, v_reason);
    update public.sale_void_requests
    set status = 'approved', decided_by = v_uid, decided_at = clock_timestamp(), reversed = v_reversed
    where id = v_id;
    return jsonb_build_object('request_id', v_id, 'status', 'approved', 'reversed', v_reversed);
  end if;

  insert into public.user_notifications (user_id, kind, title, body, url, tag)
  select sp.id, 'system', 'A Branch Admin asked to void a sale',
    format('%s · %s · %s', coalesce(s.branch, '?'), to_char(s.total_minor / 100.0, 'FM999,999,990.00'), v_reason),
    '/operations/finance?tab=approvals', 'sale-void-' || v_id
  from public.staff_profiles sp
  where coalesce(sp.is_active, false) and not coalesce(sp.is_archived, false)
    and (sp.role::text = 'BossMich'
      or (sp.role::text = 'assistant_super_admin' and coalesce((sp.permission_grants ->> 'finance_write')::boolean, false)));

  return jsonb_build_object('request_id', v_id, 'status', 'pending');
end;
$function$;

-- 7. Approve or reject (Owner / assistant owner).
CREATE OR REPLACE FUNCTION public.decide_sale_void(p_request_id uuid, p_approve boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  r public.sale_void_requests%rowtype;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_reversed jsonb;
begin
  if v_uid is null or not public.can_approve_sale_void() then
    raise exception using errcode = '42501', message = 'Only the Owner or an assistant owner can approve or reject a void.';
  end if;
  select * into r from public.sale_void_requests where id = p_request_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Void request not found.';
  end if;
  if r.status <> 'pending' then
    raise exception using errcode = '23514', message = format('This request was already %s.', r.status);
  end if;

  if coalesce(p_approve, false) then
    v_reversed := public.apply_sale_void(r.sale_id, v_uid, r.reason);
    update public.sale_void_requests
    set status = 'approved', decided_by = v_uid, decided_at = clock_timestamp(), decision_note = v_note, reversed = v_reversed
    where id = r.id;
  else
    update public.sale_void_requests
    set status = 'rejected', decided_by = v_uid, decided_at = clock_timestamp(), decision_note = v_note
    where id = r.id;
    insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
    values (v_uid, public.current_user_role(), 'sale.void_rejected', 'sale', r.sale_id::text,
      format('Void rejected · %s', coalesce(r.branch, '?')),
      jsonb_build_object('request_id', r.id, 'branch', r.branch, 'reason', r.reason, 'note', v_note));
  end if;

  insert into public.user_notifications (user_id, kind, title, body, url, tag)
  values (r.requested_by, 'system',
    case when coalesce(p_approve, false) then 'Void approved' else 'Void rejected' end,
    coalesce(v_note, r.reason), '/operations/pos', 'sale-void-' || r.id);

  return jsonb_build_object('request_id', r.id, 'status', case when coalesce(p_approve, false) then 'approved' else 'rejected' end,
    'reversed', v_reversed);
end;
$function$;

revoke all on function public.apply_sale_void(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.request_sale_void(uuid, text) from public, anon;
revoke all on function public.decide_sale_void(uuid, boolean, text) from public, anon;
revoke all on function public.can_approve_sale_void() from public, anon;
grant execute on function public.request_sale_void(uuid, text) to authenticated;
grant execute on function public.decide_sale_void(uuid, boolean, text) to authenticated;
grant execute on function public.can_approve_sale_void() to authenticated;

commit;
