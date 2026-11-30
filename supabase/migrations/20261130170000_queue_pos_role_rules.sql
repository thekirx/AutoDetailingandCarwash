-- =============================================================================
-- Migration: 20261130170000_queue_pos_role_rules.sql
-- Queue, POS and crew-assignment rules decided on 30 Nov 2026.
--
--   1. Direct status changes: allow Mark Redo again (the 15:00 trigger refused
--      final_checking -> redo) and stop final_checking -> completed, which
--      skipped payment.
--   2. Price/service changes: Branch Admin only while the ticket is in POS.
--   3. Override: Branch Admin may only return an unpaid ticket from POS to
--      Final Checking. Never callable by anon.
--   4. Payment: only a Team Lead sends a carwash or Detailing ticket to payment,
--      and only after Final Checking. Re-syncs use the price after any voucher.
--   5. POS checkout: no sales by Operations Lead, and the sale must match the
--      visit service by service, not just in total.
--   6. Crew assignments: remove the all-staff, all-branch write policy. Crew
--      changes go through sync_queue_assignments().
--   7. One SQL list of categories that can start without crew.
--   8. Remove the other all-staff policies added on 27 Nov: customer notes,
--      queue history writes and transaction reads.
--   9. Refuse a second open Detailing booking for the same car, service,
--      branch and day.
--  10. New rows follow the same status and crew rules as changes, and a started
--      crew-exempt job cannot become a carwash without crew.
-- =============================================================================

begin;

do $$
begin
  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'is_super_admin'
  ) then
    raise exception 'public.is_super_admin() is missing — aborting.';
  end if;
  if to_regclass('public.bookings') is null
     or to_regclass('public.pos_handoffs') is null
     or to_regclass('public.queue_assignments') is null
     or to_regprocedure('public.visit_has_present_crew(uuid,uuid)') is null
     or to_regprocedure('public.admin_override_queue_status(uuid,text,text)') is null
     or to_regprocedure('public.send_queue_ticket_to_payment(uuid)') is null
     or to_regprocedure('public.assert_pos_sale_integrity(jsonb)') is null
     or to_regprocedure('public.complete_pos_sale_impl(jsonb)') is null
     or to_regprocedure('public.guard_booking_status_transition()') is null
     or to_regprocedure('public.guard_booking_price_service_modify()') is null
     or to_regprocedure('public.sync_queue_assignments(uuid,uuid[])') is null
     or to_regclass('public.customer_notes') is null
     or to_regclass('public.queue_events') is null
     or to_regclass('public.transactions') is null
     or to_regprocedure('public.current_user_role()') is null
     or to_regprocedure('public.user_has_branch_access(text)') is null
     or to_regprocedure('public.asa_has_grant(text)') is null
     or to_regprocedure('public.can_read_queue_assignment(uuid,uuid)') is null
     or to_regclass('public.staff_profiles') is null
     or to_regprocedure('public.is_operational_staff()') is null
     or to_regprocedure('public.normalize_plate_number(text)') is null
     or to_regprocedure('public.log_queue_status_change()') is null then
    raise exception 'Tables or functions this migration builds on are missing — aborting.';
  end if;
end $$;

-- Replaces exactly one known fragment of a live function. Stops the migration
-- if the function has changed, instead of silently skipping a rule.
create or replace function pg_temp.patch_function(
  p_function regprocedure,
  p_old text,
  p_new text
) returns void
language plpgsql
as $$
declare
  def text := pg_get_functiondef(p_function);
  hits int;
begin
  if position(p_new in def) > 0 then
    return;
  end if;
  hits := (length(def) - length(replace(def, p_old, ''))) / length(p_old);
  if hits <> 1 then
    raise exception '% changed: expected 1 match, found %. Update this migration.', p_function, hits;
  end if;
  execute replace(def, p_old, p_new);
end;
$$;

-- 7. One list of categories that can start without crew. Mirrors
--    CREW_EXEMPT_PAY_CATEGORIES in src/queue/queueLogic.js.
create or replace function public.queue_crew_exempt(p_pay_category text)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select lower(btrim(coalesce(p_pay_category, ''))) in ('ppf', 'detailing');
$$;

revoke all on function public.queue_crew_exempt(text) from public, anon;
grant execute on function public.queue_crew_exempt(text) to authenticated, service_role;

select pg_temp.patch_function(
  'public.require_present_crew_on_start()',
  $old$if lower(coalesce((select s.pay_category from public.services s where s.id = new.service_id), '')) in ('ppf', 'detailing') then$old$,
  $new$if public.queue_crew_exempt((select s.pay_category from public.services s where s.id = new.service_id)) then$new$
);

select pg_temp.patch_function(
  'public.admin_override_queue_status(uuid,text,text)',
  $old$if line_row.pay_category not in ('ppf', 'detailing')$old$,
  $new$if not public.queue_crew_exempt(line_row.pay_category)$new$
);

-- 1. Direct (PostgREST) status changes.
create or replace function public.guard_booking_status_transition()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_old text := old.status::text;
  v_new text := new.status::text;
  v_allowed text[];
begin
  -- Server API and SECURITY DEFINER workflow functions apply their own rules.
  if current_user <> 'authenticated' or v_new is not distinct from v_old then
    return new;
  end if;

  v_role := coalesce(public.current_user_role(), 'anon');
  if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead', 'team_lead', 'detailer') then
    raise exception using
      errcode = '42501',
      message = 'Your role cannot change a booking status directly; use the workflow action.';
  end if;

  if v_old in ('completed', 'cancelled', 'no_show') then
    raise exception using
      errcode = '23514',
      message = format('Cannot change booking status directly after it is %s.', v_old);
  end if;

  -- for_payment is reached only through send_queue_ticket_to_payment(), and
  -- completed only through a paid POS sale.
  v_allowed := case v_old
    when 'pending' then array['confirmed', 'waiting', 'cancelled']
    when 'confirmed' then array['waiting', 'in_progress', 'cancelled']
    when 'waiting' then array['in_progress', 'cancelled', 'no_show']
    when 'in_progress' then array['final_checking', 'redo', 'cancelled']
    when 'redo' then array['in_progress', 'final_checking', 'cancelled']
    when 'final_checking' then array['redo', 'cancelled']
    when 'for_releasing' then array['cancelled']
    when 'for_payment' then array['redo']
    else array[]::text[]
  end;

  if not (v_new = any(v_allowed)) then
    raise exception using
      errcode = '23514',
      message = format('Invalid direct booking status transition from %s to %s.', v_old, v_new);
  end if;

  return new;
end;
$$;

revoke all on function public.guard_booking_status_transition() from public, anon, authenticated;

-- 2. Branch Admin may change only the service and price, and only in POS.
--    This also stops direct archiving and edits to any other Queue detail.
select pg_temp.patch_function(
  'public.guard_booking_price_service_modify()',
  $old$  if new.price_minor is distinct from old.price_minor
     or new.final_price_minor$old$,
  $new$  if public.current_user_role() = 'admin'
     and (to_jsonb(new) - array['service_id', 'price_minor', 'final_price_minor', 'price_edited_by', 'price_edit_reason', 'updated_at'])
         is distinct from
         (to_jsonb(old) - array['service_id', 'price_minor', 'final_price_minor', 'price_edited_by', 'price_edit_reason', 'updated_at']) then
    raise exception 'Branch Admin can only change a ticket''s service or price in POS.'
      using errcode = '42501';
  end if;

  if new.price_minor is distinct from old.price_minor
     or new.final_price_minor$new$
);
select pg_temp.patch_function(
  'public.guard_booking_price_service_modify()',
  $old$    if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead')
       and not public.user_has_branch_access(new.branch::text) then$old$,
  $new$    if v_role = 'admin' and old.status::text <> 'for_payment' then
      raise exception 'Branch Admin can only change a ticket while it is in POS.'
        using errcode = '42501';
    end if;
    if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead')
       and not public.user_has_branch_access(new.branch::text) then$new$
);

-- 3. Branch Admin: POS Return to Queue only.
select pg_temp.patch_function(
  'public.admin_override_queue_status(uuid,text,text)',
  $old$  allowed_next := case prior_status$old$,
  $new$  if caller_role = 'admin'
     and not (prior_status = 'for_payment' and input_next_status = 'final_checking') then
    raise exception using
      errcode = '42501',
      message = 'Branch Admin can only return an unpaid ticket from POS to Final Checking.';
  end if;

  allowed_next := case prior_status$new$
);

-- Archived or inactive staff accounts cannot use the override.
select pg_temp.patch_function(
  'public.admin_override_queue_status(uuid,text,text)',
  $old$select role::text into caller_role from public.staff_profiles where id = auth.uid();$old$,
  $new$caller_role := public.current_user_role();$new$
);

revoke all on function public.admin_override_queue_status(uuid, text, text) from public, anon;
grant execute on function public.admin_override_queue_status(uuid, text, text) to authenticated, service_role;

-- 4. Payment. A paid ticket is never sent again. If any open service on the
--    visit, carwash or Detailing, is not in payment yet, only a Team Lead may
--    send it, and every open service must have finished Final Checking.
--    Checking the whole visit also stops a POS Modify refresh from moving an
--    unfinished service into payment. Other refreshes are unchanged.
select pg_temp.patch_function(
  'public.send_queue_ticket_to_payment(uuid)',
  $old$  select b.* into anchor_booking
  from public.bookings b
  where b.id = group_ids[1];$old$,
  $new$  if from_status = 'completed' then
    raise exception using errcode = '23514', message = 'This ticket is already completed';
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
  where b.id = group_ids[1];$new$
);

-- Operations Lead covers all branches and can only re-sync a POS ticket (checked below).
select pg_temp.patch_function(
  'public.send_queue_ticket_to_payment(uuid)',
  $old$  if not public.user_has_branch_access(target_booking.branch) then$old$,
  $new$  if caller_role <> 'operations_lead' and not public.user_has_branch_access(target_booking.branch) then$new$
);

-- Use the price after any voucher, like sync_pos_handoff_from_booking() and POS.
select pg_temp.patch_function(
  'public.send_queue_ticket_to_payment(uuid)',
  $old$sum(coalesce(b.price_minor, b.final_price_minor, s.price_minor, 0))$old$,
  $new$sum(coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0))$new$
);

-- A voucher can make a ticket free, so zero is allowed only with one applied.
select pg_temp.patch_function(
  'public.send_queue_ticket_to_payment(uuid)',
  $old$  if coalesce(target_amount, 0) <= 0 then$old$,
  $new$  if coalesce(target_amount, 0) <= 0
     and not exists (
       select 1 from public.bookings v
       where v.id = any(group_ids) and v.promo_voucher_id is not null
     ) then$new$
);

-- 5a. Operations Lead uses Modify and Return to Queue, but does not take payments.
select pg_temp.patch_function(
  'public.complete_pos_sale_impl(jsonb)',
  $old$if caller_role not in ('admin', 'BossMich', 'assistant_super_admin', 'operations_lead') then$old$,
  $new$if caller_role not in ('admin', 'BossMich', 'assistant_super_admin') then$new$
);
select pg_temp.patch_function(
  'public.complete_pos_sale_impl(jsonb)',
  $old$message = 'Only Super Admin, Assistant Super Admin, Operations Lead, or Admin may run POS sales';$old$,
  $new$message = 'Only Super Admin, Assistant Super Admin, or Admin may run POS sales';$new$
);
select pg_temp.patch_function(
  'public.complete_pos_sale_impl(jsonb)',
  $old$if caller_role not in ('BossMich', 'operations_lead')$old$,
  $new$if caller_role is distinct from 'BossMich'$new$
);

-- 5b. Compare the sale with the visit service by service. A matching total is
--     not enough: one line priced at the whole visit also matches the total.
select pg_temp.patch_function(
  'public.assert_pos_sale_integrity(jsonb)',
  $old$    IF abs(v_handoff_svc_sum - coalesce(v_handoff_amount, 0)) > 1 THEN$old$,
  $new$    IF EXISTS (
      WITH expected AS (
        SELECT b.service_id,
               count(*)::int AS n,
               sum(coalesce(b.final_price_minor, b.price_minor, s.price_minor, 0))::int AS amount
        FROM public.bookings b
        LEFT JOIN public.services s ON s.id = b.service_id
        LEFT JOIN public.bookings ref ON ref.id = v_handoff_booking
        WHERE NOT coalesce(b.is_archived, false)
          AND b.status::text NOT IN ('completed', 'cancelled')
          AND (
            b.id = v_handoff_booking
            OR (ref.visit_group_id IS NOT NULL AND b.visit_group_id = ref.visit_group_id)
          )
        GROUP BY b.service_id
      ),
      charged AS (
        SELECT nullif(trim(coalesce(l->>'service_id', '')), '')::uuid AS service_id,
               sum(coalesce((l->>'quantity')::int, 1))::int AS n,
               sum(coalesce((l->>'quantity')::int, 1) * coalesce((l->>'unit_price_minor')::int, 0))::int AS amount
        FROM jsonb_array_elements(coalesce(payload->'lines', '[]'::jsonb)) l
        WHERE l->>'item_type' = 'service'
          AND NOT coalesce((l->>'is_loyalty_award')::boolean, false)
          AND NOT coalesce((l->>'is_birthday_award')::boolean, false)
          AND NOT coalesce((l->>'is_membership_included')::boolean, false)
        GROUP BY 1
      )
      SELECT 1
      FROM expected e
      FULL JOIN charged c ON c.service_id = e.service_id
      WHERE e.n IS DISTINCT FROM c.n
         OR abs(coalesce(e.amount, 0) - coalesce(c.amount, 0)) > 1
    ) THEN
      RAISE EXCEPTION 'Queue ticket services do not match this visit. Reload POS before charging.';
    END IF;
    IF abs(v_handoff_svc_sum - coalesce(v_handoff_amount, 0)) > 1 THEN$new$
);

-- 5c. The sale must name the ticket it pays, at that ticket's branch. Without
--     this, a sale could complete a different booking or use another branch.
--     The lock stops Return to Queue from changing the ticket during payment.
select pg_temp.patch_function(
  'public.assert_pos_sale_integrity(jsonb)',
  $old$    FROM public.pos_handoffs ph
    WHERE ph.id = v_handoff;$old$,
  $new$    FROM public.pos_handoffs ph
    WHERE ph.id = v_handoff
    FOR UPDATE;$new$
);
select pg_temp.patch_function(
  'public.assert_pos_sale_integrity(jsonb)',
  $old$      RAISE EXCEPTION 'This queue handoff is no longer pending';
    END IF;
  END IF;$old$,
  $new$      RAISE EXCEPTION 'This queue handoff is no longer pending';
    END IF;
    IF nullif(payload->>'booking_id', '')::uuid IS DISTINCT FROM v_handoff_booking THEN
      RAISE EXCEPTION 'This payment does not match its queue ticket. Reload POS before charging.';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.pos_handoffs ph
      JOIN public.bookings b ON b.id = ph.booking_id
      WHERE ph.id = v_handoff
        AND ph.branch = payload->>'branch'
        AND b.branch = ph.branch
    ) THEN
      RAISE EXCEPTION 'Save this sale to the ticket''s own branch.';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      LEFT JOIN public.bookings ref ON ref.id = v_handoff_booking
      WHERE NOT coalesce(b.is_archived, false)
        AND b.status::text NOT IN ('for_payment', 'completed', 'cancelled', 'no_show')
        AND (
          b.id = v_handoff_booking
          OR (ref.visit_group_id IS NOT NULL AND b.visit_group_id = ref.visit_group_id)
        )
    ) THEN
      RAISE EXCEPTION 'A service on this visit is not ready for payment. Return the ticket to the queue.';
    END IF;
  ELSIF nullif(payload->>'booking_id', '') IS NOT NULL THEN
    RAISE EXCEPTION 'Open the queue ticket in POS before charging it.';
  END IF;$new$
);

-- 6. Crew assignments. Reads and the manager policy stay. sync_queue_assignments()
--    checks the role, branch and attendance for every change.
drop policy if exists "queue_assignments_Operational staff all" on public.queue_assignments;

-- Operations Lead makes Queue changes at every branch, but could see crew
-- assignments only through the policy removed above, and could never see the
-- crew list. Without both, this role cannot assign crew or start a wash.
select pg_temp.patch_function(
  'public.can_read_queue_assignment(uuid,uuid)',
  $old$    or public.is_admin()
$old$,
  $new$    or public.is_admin()
    or public.current_user_role() = 'operations_lead'
$new$
);

-- Names and branches only. A staff_profiles policy would also expose pay,
-- birthdays, phones and login emails.
create or replace function public.queue_crew_options()
returns table (
  id uuid, full_name text, role text, branch_slug text, is_active boolean,
  booking_id uuid, booking_status text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select sp.id, sp.full_name, sp.role::text, sp.branch_slug, true, b.id, b.status::text
  from public.staff_profiles sp
  left join public.queue_assignments qa on qa.staff_id = sp.id and qa.status = 'active'
  left join public.bookings b on b.id = qa.booking_id
    and not coalesce(b.is_archived, false)
    and b.status::text in ('waiting', 'in_progress', 'final_checking', 'redo')
  where public.current_user_role() = 'operations_lead'
    and sp.role::text = 'staff'
    and coalesce(sp.is_active, false)
    and not coalesce(sp.is_archived, false)
  order by sp.full_name;
$$;

revoke all on function public.queue_crew_options() from public, anon;
grant execute on function public.queue_crew_options() to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'queue_assignments' and cmd = 'SELECT'
  ) then
    raise exception 'queue_assignments has no read policy; crew boards would go blank — aborting.';
  end if;
end $$;

-- 8a. Customer notes. The earlier read, add and edit policies stay. Operations
--     Lead edits Queue tickets, where the note box is, so they can still add.
drop policy if exists "customer_notes_Operational staff all" on public.customer_notes;
drop policy if exists customer_notes_insert on public.customer_notes;
create policy customer_notes_insert on public.customer_notes
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.is_super_admin()
      or public.current_user_role() = any (array['admin', 'operations_lead', 'team_lead', 'sales', 'BossMich'])
      or public.asa_has_grant('crm')
      or public.asa_has_grant('queue_all')
    )
  );
revoke all on public.customer_notes from anon;
revoke delete, truncate, references, trigger on public.customer_notes from authenticated;

-- 8b. Queue history is written only by log_queue_status_change() and the
--     override, which both run as the table owner.
drop policy if exists "queue_events_Operational staff insert" on public.queue_events;
drop policy if exists "Queue managers can insert branch events" on public.queue_events;
revoke insert on public.queue_events from anon, authenticated;

drop policy if exists "queue_events_Operational staff select" on public.queue_events;
create policy "queue_events_Operational staff select" on public.queue_events
  for select to authenticated
  using (
    (select public.is_operational_staff())
    and (
      (select public.current_user_role()) in ('BossMich', 'operations_lead', 'sales', 'marketing')
      or public.user_has_branch_access(branch::text)
    )
  );

-- 8c. Payment records: transactions_select (admins) stays. POS writes as owner.
drop policy if exists "transactions_Operational staff select" on public.transactions;
revoke all on public.transactions from anon;
revoke insert, update, delete, truncate, references, trigger on public.transactions from authenticated;

do $$
begin
  if not (select prosecdef from pg_proc where oid = 'public.log_queue_status_change()'::regprocedure) then
    raise exception 'log_queue_status_change() must run as owner or status changes would fail — aborting.';
  end if;
  if (
    select count(distinct tablename) from pg_policies
    where schemaname = 'public' and cmd = 'SELECT'
      and tablename in ('customer_notes', 'transactions')
  ) <> 2 then
    raise exception 'customer_notes or transactions has no read policy — aborting.';
  end if;
end $$;

-- 9. Duplicate Detailing bookings. The lock makes two saves at the same moment
--    run one after the other, so the second one sees the first. Lines added to
--    the same visit are not duplicates.
create or replace function public.guard_duplicate_detailing_booking()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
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
      and (new.visit_group_id is null or b.visit_group_id is distinct from new.visit_group_id)
  ) then
    raise exception using
      errcode = '23505',
      message = 'This car already has a booking for this service at this branch on this day.';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_duplicate_detailing_booking() from public, anon, authenticated;

drop trigger if exists trg_guard_duplicate_detailing_booking on public.bookings;
create trigger trg_guard_duplicate_detailing_booking
  before insert on public.bookings
  for each row execute function public.guard_duplicate_detailing_booking();

-- 10a. The status trigger only sees changes, so a new row could skip straight to
--      a later stage. A service may join a visit that has already started.
create or replace function public.guard_booking_insert_stage()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if current_user <> 'authenticated'
     or new.status::text in ('pending', 'confirmed', 'waiting') then
    return new;
  end if;

  if new.status::text <> 'in_progress'
     or new.visit_group_id is null
     or not exists (
       select 1 from public.bookings b
       where b.visit_group_id = new.visit_group_id
         and b.branch = new.branch
         and b.status::text = 'in_progress'
         and not coalesce(b.is_archived, false)
         and public.normalize_plate_number(b.vehicle_plate) = public.normalize_plate_number(new.vehicle_plate)
     ) then
    raise exception using errcode = '23514',
      message = 'New tickets start in Waiting or as a booking.';
  end if;

  if not public.queue_crew_exempt((select s.pay_category from public.services s where s.id = new.service_id))
     and not exists (
       select 1 from public.bookings b
       join public.services s on s.id = b.service_id
       where b.visit_group_id = new.visit_group_id
         and b.status::text = 'in_progress'
         and not coalesce(b.is_archived, false)
         and not public.queue_crew_exempt(s.pay_category)
     )
     and not public.visit_has_present_crew(new.id, new.visit_group_id) then
    raise exception using errcode = '23514',
      message = 'Assign at least one present crew member before starting service.';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_booking_insert_stage() from public, anon, authenticated;

drop trigger if exists trg_guard_booking_insert_stage on public.bookings;
create trigger trg_guard_booking_insert_stage
  before insert on public.bookings
  for each row execute function public.guard_booking_insert_stage();

-- 10b. Changing the service must not be a way around the crew rule.
create or replace function public.guard_started_service_crew()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if current_user = 'authenticated'
     and new.status::text = 'in_progress'
     and old.status::text = 'in_progress'
     and new.service_id is distinct from old.service_id
     and public.queue_crew_exempt((select s.pay_category from public.services s where s.id = old.service_id))
     and not public.queue_crew_exempt((select s.pay_category from public.services s where s.id = new.service_id))
     and not public.visit_has_present_crew(new.id, new.visit_group_id) then
    raise exception using errcode = '23514',
      message = 'Assign at least one present crew member before changing to this service.';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_started_service_crew() from public, anon, authenticated;

drop trigger if exists trg_guard_started_service_crew on public.bookings;
create trigger trg_guard_started_service_crew
  before update of service_id on public.bookings
  for each row execute function public.guard_started_service_crew();

commit;
