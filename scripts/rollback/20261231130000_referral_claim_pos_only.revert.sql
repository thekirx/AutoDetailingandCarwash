-- Undo 20261231130000_referral_claim_pos_only.sql: the body read from production on 31 Dec 2026 (reopens D-126).
begin;

CREATE OR REPLACE FUNCTION public.claim_referral_reward(p_customer_id uuid, p_reward_id uuid, p_sale_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  rw public.customer_referral_rewards%rowtype;
  s public.sales%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not public.is_staff() then
    raise exception 'forbidden';
  end if;

  select * into rw
  from public.customer_referral_rewards
  where id = p_reward_id and customer_id = p_customer_id
  for update;
  if rw.id is null or rw.status <> 'available' or rw.expires_at <= clock_timestamp() then
    return jsonb_build_object('ok', false, 'error', 'No refer-a-friend reward to use');
  end if;

  select * into s from public.sales where id = p_sale_id;
  if s.id is null or s.customer_id is distinct from p_customer_id or s.status <> 'paid' then
    return jsonb_build_object('ok', false, 'error', 'Sale not found for this customer');
  end if;

  if not exists (
    select 1
    from public.sale_line_items li
    join public.services sv on sv.id = li.service_id
    where li.sale_id = s.id and sv.referral_eligible
  ) then
    return jsonb_build_object('ok', false, 'error', 'Refer-a-friend rewards are for detailing and up, not carwash');
  end if;

  update public.customer_referral_rewards
  set status = 'claimed', claimed_at = now(), claimed_sale_id = s.id
  where id = rw.id;

  return jsonb_build_object('ok', true, 'reward_id', rw.id);
end;
$function$;

commit;
