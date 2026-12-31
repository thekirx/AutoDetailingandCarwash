-- D-126: claim_referral_reward let any staff member use up a customer's refer-a-friend reward, at any branch (is_staff()).
-- Proven on production 31 Dec 2026 (scripts/prove-flow-contracts.mjs, rolled back): QA Crew A Batangas claimed one.
-- Only the POS screen claims rewards, so now: the Owner, a Branch Admin, or an assistant owner with the POS grant, and
-- only for a sale at a branch they may use. Test: tests/rpcRoleGuards.test.js.
-- Undo: scripts/rollback/20261231130000_referral_claim_pos_only.revert.sql
begin;

do $guard$
begin
  if to_regprocedure('public.claim_referral_reward(uuid,uuid,uuid)') is null then
    raise exception 'claim_referral_reward(uuid,uuid,uuid) is missing; review before replacing it';
  end if;
  if to_regprocedure('public.user_has_branch_access(text)') is null or to_regprocedure('public.asa_has_grant(text)') is null then
    raise exception 'user_has_branch_access(text) or asa_has_grant(text) is missing; review first';
  end if;
  if position('if not public.is_staff() then' in (select prosrc from pg_proc where oid = to_regprocedure('public.claim_referral_reward(uuid,uuid,uuid)'))) = 0 then
    raise exception 'production claim_referral_reward differs from what this migration was written against; review first';
  end if;
end
$guard$;

create or replace function public.claim_referral_reward(p_customer_id uuid, p_reward_id uuid, p_sale_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_role text := public.current_user_role();
  rw public.customer_referral_rewards%rowtype;
  s public.sales%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  -- D-126: POS roles only (the screen is POS); before, is_staff() let crew use up a customer's reward.
  if caller_role not in ('admin', 'BossMich', 'assistant_super_admin') then
    raise exception 'forbidden';
  end if;
  if caller_role = 'assistant_super_admin' and not public.asa_has_grant('pos') then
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
  if not public.user_has_branch_access(s.branch) then
    raise exception 'forbidden';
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
