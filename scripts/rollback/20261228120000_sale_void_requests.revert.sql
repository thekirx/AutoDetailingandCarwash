-- Undo 20261228120000_sale_void_requests.sql (D-036 Void sale).
-- Warning: run only before any real void. Voided sales stay voided (status is not touched); this removes the
-- request records and the stamp counts on sales. Export public.sale_void_requests first if it has rows.
begin;

drop function if exists public.decide_sale_void(uuid, boolean, text);
drop function if exists public.request_sale_void(uuid, text);
drop function if exists public.apply_sale_void(uuid, uuid, text);
drop table if exists public.sale_void_requests;
drop function if exists public.can_approve_sale_void();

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
begin
  perform public.assert_branch_admin_pos_cart(payload);
  perform public.assert_pos_sale_integrity(payload);
  result := public.complete_pos_sale_impl(payload);
  sale := nullif(result->>'sale_id', '')::uuid;
  v_discount := greatest(coalesce((payload->>'discount_minor')::int, 0), 0);
  if sale is not null then
    update public.sales
    set
      payment_ref = nullif(trim(coalesce(payload->>'payment_ref', '')), ''),
      discount_reason = nullif(trim(coalesce(payload->>'discount_reason', '')), ''),
      discount_minor = v_discount,
      subtotal_minor = total_minor + v_discount
    where id = sale;
  end if;
  perform public.redeem_pos_loyalty_awards(payload);
  return result;
end;
$function$
;

alter table public.sales drop column if exists stamps_awarded;
alter table public.sales drop column if exists stamps_redeemed;

alter table public.product_stock_movements drop constraint product_stock_movements_movement_type_check;
alter table public.product_stock_movements add constraint product_stock_movements_movement_type_check
  check (movement_type = any (array['sale', 'restock', 'recon_adjust', 'owner_set', 'coffee_recipe', 'transfer',
    'points_claim', 'points_return']));

commit;
