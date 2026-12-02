begin;

-- Revision QA 2026-12-03:
--   1. Sync sales.subtotal_minor = total_minor + discount_minor inside complete_pos_sale(jsonb)
--      so discounted/promo/membership sales always satisfy subtotal_minor - discount_minor = total_minor.
--   2. Archive the two excess QA Lifecycle duplicate detailing rows on NKA9234 (2026-09-25).

do $$
declare
  v_md5 text;
begin
  select md5(prosrc) into v_md5
  from pg_proc
  where pronamespace = 'public'::regnamespace
    and proname = 'complete_pos_sale'
    and oid::regprocedure::text = 'complete_pos_sale(jsonb)';

  if v_md5 is distinct from 'a8e535fc0a3d1205dc6a85c9ef1346f0' then
    raise exception 'Unexpected complete_pos_sale(jsonb) body (md5=%) — aborting guarded migration', v_md5;
  end if;
end $$;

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
$function$;

REVOKE ALL ON FUNCTION public.complete_pos_sale(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.complete_pos_sale(jsonb) TO authenticated;

update public.bookings
set is_archived = true,
    updated_at = clock_timestamp()
where id in (
  '18dee5b5-4740-4854-b5ae-cf9885f87f9b',
  'a73c5695-b942-4cb9-9b95-46e2f5bd4917'
)
  and customer_name = 'QA Lifecycle'
  and vehicle_plate = 'NKA9234'
  and not coalesce(is_archived, false);

commit;
