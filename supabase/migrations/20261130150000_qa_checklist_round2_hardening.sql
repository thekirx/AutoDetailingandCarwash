-- =============================================================================
-- Migration: 20261130150000_qa_checklist_round2_hardening.sql
-- Addresses Hakum QA Checklist (2026-11-30) items:
--   1.3: Grant `operations_lead` all-branch POS sale checkout execution inside
--        complete_pos_sale_impl(jsonb) alongside `BossMich`.
--   4.2: Harden assert_pos_sale_integrity(jsonb) so handoff checkouts MUST
--        supply valid service_id lines matching pos_handoffs.amount_minor and
--        rejects zero-amount handoff sales unless a promo_voucher_id is linked.
--   2.7 & 7.5: Add guard_booking_status_transition() trigger on public.bookings
--        (BEFORE UPDATE OF status) so direct PostgREST `authenticated` updates
--        cannot skip queue transitions or allow admin/staff/marketing/investor
--        to bypass queue workflow RPCs.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.bookings') is null
     or to_regclass('public.pos_handoffs') is null
     or to_regclass('public.services') is null
     or to_regprocedure('public.complete_pos_sale_impl(jsonb)') is null
     or to_regprocedure('public.assert_pos_sale_integrity(jsonb)') is null
     or to_regprocedure('public.current_user_role()') is null
     or to_regprocedure('public.user_has_branch_access(text)') is null then
    raise exception 'Required tables or functions for QA Round 2 hardening are missing — aborting.';
  end if;
end $$;

-- 1. Grant operations_lead POS sale execution & all-branch access inside complete_pos_sale_impl(jsonb)
do $patch$
declare
  def text;
  old_role_check text := $old$if caller_role not in ('admin', 'BossMich', 'assistant_super_admin') then$old$;
  neu_role_check text := $neu$if caller_role not in ('admin', 'BossMich', 'assistant_super_admin', 'operations_lead') then$neu$;
  old_role_msg text := $old$message = 'Only Super Admin, Assistant Super Admin, or Admin may run POS sales';$old$;
  neu_role_msg text := $neu$message = 'Only Super Admin, Assistant Super Admin, Operations Lead, or Admin may run POS sales';$neu$;
  old_branch_check text := $old$if caller_role is distinct from 'BossMich'$old$;
  neu_branch_check text := $neu$if caller_role not in ('BossMich', 'operations_lead')$neu$;
begin
  def := pg_get_functiondef('public.complete_pos_sale_impl(jsonb)'::regprocedure);
  if position('operations_lead' in def) > 0 then
    return;
  end if;
  if position(old_role_check in def) = 0 or position(old_branch_check in def) = 0 then
    raise exception 'complete_pos_sale_impl role/branch gate shape changed; update this migration';
  end if;
  def := replace(def, old_role_check, neu_role_check);
  def := replace(def, old_role_msg, neu_role_msg);
  def := replace(def, old_branch_check, neu_branch_check);
  execute def;
end
$patch$;

-- 2. Harden assert_pos_sale_integrity(jsonb) so handoff service lines & totals are validated server-side
CREATE OR REPLACE FUNCTION public.assert_pos_sale_integrity(payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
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
BEGIN
  SELECT CASE
    WHEN jsonb_typeof(payment_methods) = 'array' AND jsonb_array_length(payment_methods) > 0
      THEN payment_methods
    ELSE '[{"value":"cash"},{"value":"gcash"},{"value":"card"}]'::jsonb
  END
  INTO v_methods
  FROM public.ops_pos_settings
  WHERE id = 1;

  IF v_methods IS NULL THEN
    v_methods := '[{"value":"cash"},{"value":"gcash"},{"value":"card"}]'::jsonb;
  END IF;

  IF v_method = 'split' THEN
    IF coalesce((payload->>'cash_minor')::int, 0) <= 0
       OR coalesce((payload->>'gcash_minor')::int, 0) <= 0 THEN
      RAISE EXCEPTION 'Split the ticket between cash and GCash';
    END IF;
    v_allowed := true;
  ELSE
    SELECT exists (
      SELECT 1
      FROM jsonb_array_elements(v_methods) AS m
      WHERE lower(trim(coalesce(
        CASE WHEN jsonb_typeof(m) = 'object' THEN m->>'value' ELSE m #>> '{}' END,
        ''
      ))) = v_method
    ) INTO v_allowed;
  END IF;

  IF NOT coalesce(v_allowed, false) THEN
    RAISE EXCEPTION 'Payment method is not enabled in POS settings';
  END IF;

  IF v_method <> 'cash' AND length(v_ref) < 4 THEN
    RAISE EXCEPTION 'Payment reference required for %', v_method;
  END IF;

  IF v_handoff IS NOT NULL THEN
    SELECT ph.amount_minor, ph.status, ph.booking_id
      INTO v_handoff_amount, v_handoff_status, v_handoff_booking
    FROM public.pos_handoffs ph
    WHERE ph.id = v_handoff;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'POS handoff not found';
    END IF;
    IF v_handoff_status <> 'pending' THEN
      RAISE EXCEPTION 'This queue handoff is no longer pending';
    END IF;
  END IF;

  FOR line IN SELECT * FROM jsonb_array_elements(coalesce(payload->'lines', '[]'::jsonb))
  LOOP
    qty := coalesce((line->>'quantity')::int, 1);
    IF qty < 1 OR qty > 99 THEN
      RAISE EXCEPTION 'Quantity must be between 1 and 99';
    END IF;
    unit := coalesce((line->>'unit_price_minor')::int, 0);
    IF unit < 0 THEN
      RAISE EXCEPTION 'Negative line price is not allowed';
    END IF;

    IF coalesce((line->>'is_loyalty_award')::boolean, false)
       AND NOT coalesce((line->>'is_birthday_award')::boolean, false) THEN
      award_count := award_count + 1;
      IF v_customer IS NULL THEN
        RAISE EXCEPTION 'Link a customer before redeeming loyalty';
      END IF;
      IF unit <> 0 THEN
        RAISE EXCEPTION 'Loyalty award lines must be free';
      END IF;
    END IF;

    IF coalesce((line->>'is_birthday_award')::boolean, false) THEN
      bday_count := bday_count + 1;
      IF v_customer IS NULL THEN
        RAISE EXCEPTION 'Link a customer before redeeming a birthday perk';
      END IF;
    END IF;

    IF coalesce((line->>'is_loyalty_award')::boolean, false)
       OR coalesce((line->>'is_birthday_award')::boolean, false)
       OR coalesce((line->>'is_membership_included')::boolean, false) THEN
      CONTINUE;
    END IF;

    item_type := line->>'item_type';
    IF v_handoff IS NOT NULL AND item_type = 'service' THEN
      v_svc_id := nullif(trim(coalesce(line->>'service_id', '')), '')::uuid;
      IF v_svc_id IS NULL THEN
        RAISE EXCEPTION 'Queue ticket service line is missing service_id';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.services s WHERE s.id = v_svc_id) THEN
        RAISE EXCEPTION 'Queue ticket service not found';
      END IF;
      v_handoff_svc_sum := v_handoff_svc_sum + (unit * qty);
      v_handoff_svc_count := v_handoff_svc_count + 1;
      CONTINUE;
    END IF;

    IF item_type = 'product' THEN
      v_size := nullif(trim(coalesce(line->>'size_label', '')), '');
      SELECT p.price_minor, coalesce(p.size_options, '[]'::jsonb)
        INTO catalog_price, v_opts
      FROM public.products p
      WHERE p.id = (line->>'product_id')::uuid AND p.is_active AND NOT p.is_archived;
      IF catalog_price IS NULL THEN
        RAISE EXCEPTION 'Product not found or inactive';
      END IF;
      IF v_size IS NOT NULL THEN
        SELECT (elem->>'price_minor')::int INTO v_sized
        FROM jsonb_array_elements(v_opts) elem
        WHERE lower(trim(coalesce(elem->>'label', ''))) = lower(v_size)
        LIMIT 1;
        IF v_sized IS NULL THEN
          RAISE EXCEPTION 'That size is not on this product';
        END IF;
        catalog_price := v_sized;
      ELSIF jsonb_typeof(v_opts) = 'array' AND jsonb_array_length(v_opts) > 0 THEN
        RAISE EXCEPTION 'Pick a size for this product';
      END IF;
    ELSIF item_type = 'service' THEN
      v_size := nullif(trim(coalesce(line->>'vehicle_size', '')), '');
      catalog_price := NULL;
      IF v_size IS NOT NULL THEN
        SELECT ssp.price_minor INTO catalog_price
        FROM public.service_size_prices ssp
        JOIN public.services s ON s.id = ssp.service_id
        WHERE ssp.service_id = (line->>'service_id')::uuid
          AND ssp.size_slug = v_size
          AND s.is_active
          AND NOT s.is_archived;
      END IF;
      IF catalog_price IS NULL THEN
        SELECT s.price_minor INTO catalog_price
        FROM public.services s
        WHERE s.id = (line->>'service_id')::uuid AND s.is_active AND NOT s.is_archived;
      END IF;
      IF catalog_price IS NULL THEN
        RAISE EXCEPTION 'Service not found or inactive';
      END IF;
    ELSE
      CONTINUE;
    END IF;

    IF unit > catalog_price THEN
      RAISE EXCEPTION 'Line priced above catalog';
    END IF;
    IF unit < catalog_price AND length(v_reason) < 3 THEN
      RAISE EXCEPTION 'Discount needs a reason (3+ characters)';
    END IF;
  END LOOP;

  IF v_handoff IS NOT NULL THEN
    IF v_handoff_svc_count < 1 THEN
      RAISE EXCEPTION 'Queue handoff checkout must include a linked service line';
    END IF;
    SELECT exists (
      SELECT 1
      FROM public.bookings b
      LEFT JOIN public.bookings ref ON ref.id = v_handoff_booking
      WHERE b.promo_voucher_id IS NOT NULL
        AND (
          b.id = v_handoff_booking
          OR (ref.visit_group_id IS NOT NULL AND b.visit_group_id = ref.visit_group_id)
        )
    ) INTO v_has_promo;
    IF coalesce(v_handoff_amount, 0) <= 0 AND NOT coalesce(v_has_promo, false) THEN
      RAISE EXCEPTION 'Queue handoff ticket total cannot be zero without a promo voucher';
    END IF;
    IF abs(v_handoff_svc_sum - coalesce(v_handoff_amount, 0)) > 1 THEN
      RAISE EXCEPTION 'Queue ticket service total (%) does not match handoff amount (%)',
        v_handoff_svc_sum, coalesce(v_handoff_amount, 0);
    END IF;
  END IF;

  IF award_count > 1 THEN
    RAISE EXCEPTION 'One loyalty award per sale';
  END IF;
  IF bday_count > 1 THEN
    RAISE EXCEPTION 'One birthday award per sale';
  END IF;

  IF award_count > 0 THEN
    SELECT c.loyalty_stamps INTO v_stamps FROM public.customers c WHERE c.id = v_customer;
    SELECT min(m.threshold_points) INTO v_need
    FROM public.loyalty_milestones m
    WHERE coalesce(m.is_active, true)
      AND m.threshold_points <= coalesce(v_stamps, 0);
    IF v_need IS NULL THEN
      RAISE EXCEPTION 'Customer has no redeemable loyalty reward';
    END IF;
  END IF;

  IF bday_count > 0
     AND to_regclass('public.customer_birthday_perks') IS NOT NULL
     AND NOT exists (
       SELECT 1
       FROM public.customer_birthday_perks p
       WHERE p.customer_id = v_customer
         AND p.status = 'available'
         AND p.expires_at > clock_timestamp()
     ) THEN
    RAISE EXCEPTION 'No birthday perk available';
  END IF;
END;
$function$;

revoke all on function public.assert_pos_sale_integrity(jsonb) from public, anon, authenticated;

-- 3. Enforce valid status transitions & role restrictions on direct PostgREST bookings updates
create or replace function public.guard_booking_status_transition()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_role text;
  v_old text;
  v_new text;
  v_allowed text[];
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  v_old := old.status::text;
  v_new := new.status::text;

  if v_new is not distinct from v_old then
    return new;
  end if;

  v_role := public.current_user_role();
  if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead', 'team_lead', 'detailer', 'sales') then
    raise exception using
      errcode = '42501',
      message = 'Direct booking status updates are not permitted for your role; use the workflow action.';
  end if;

  if v_old in ('completed', 'cancelled', 'no_show') then
    raise exception using
      errcode = '23514',
      message = format('Cannot change booking status directly after it is %s.', v_old);
  end if;

  v_allowed := case v_old
    when 'pending' then array['confirmed', 'waiting', 'cancelled']
    when 'confirmed' then array['waiting', 'in_progress', 'cancelled']
    when 'waiting' then array['in_progress', 'cancelled', 'no_show']
    when 'in_progress' then array['final_checking', 'redo', 'cancelled']
    when 'redo' then array['in_progress', 'final_checking', 'cancelled']
    when 'final_checking' then array['completed', 'cancelled']
    when 'for_releasing' then array['completed', 'cancelled']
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

drop trigger if exists trg_guard_booking_status_transition on public.bookings;
create trigger trg_guard_booking_status_transition
  before update of status on public.bookings
  for each row
  execute function public.guard_booking_status_transition();

commit;
