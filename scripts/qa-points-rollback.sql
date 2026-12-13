begin;
set local statement_timeout = '15s';
do $qa$
#variable_conflict use_variable
declare
  customer_id uuid := gen_random_uuid();
  product_id uuid := gen_random_uuid();
  pickup_branch text;
  claim jsonb;
  points integer;
  qty integer;
  rejected boolean;
begin
  select slug into pickup_branch from public.branches
    where is_active and not is_archived and not coming_soon and is_public limit 1;
  if pickup_branch is null then raise exception 'QA needs an operational branch'; end if;
  insert into public.customers(id, full_name, loyalty_points, notify_sms, notify_push)
    values(customer_id,'QA ROLLBACK ONLY',150,false,false);
  insert into public.products(id,name,price_minor,points_price,show_in_app,show_in_pos)
    values(product_id,'QA ROLLBACK ONLY',100,100,true,false);
  perform set_config('hakum.restock_approve','1',true);
  insert into public.product_branch_stock(product_id,branch_slug,size_key,qty)
    values(product_id,pickup_branch,'',1);
  perform set_config('hakum.restock_approve','0',true);
  claim := public.redeem_accessory(customer_id,product_id,pickup_branch,'');
  if not coalesce((claim->>'ok')::boolean,false) then raise exception 'Claim failed'; end if;
  select loyalty_points into points from public.customers where id=customer_id;
  select s.qty into qty from public.product_branch_stock s where s.product_id=product_id and branch_slug=pickup_branch and size_key='';
  if points <> 50 or qty <> 0 then raise exception 'Wrong points/stock after claim: %/%',points,qty; end if;
  if (select count(*) from public.loyalty_ledger where public.loyalty_ledger.customer_id=customer_id and delta=-100 and reason='accessory_redeem') <> 1 then
    raise exception 'Missing single points debit';
  end if;
  rejected := false;
  begin
    perform public.redeem_accessory(customer_id,product_id,pickup_branch,'');
  exception when others then
    if sqlerrm not like '%Not enough points%' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Insufficient points allowed'; end if;
  update public.customers set loyalty_points=150 where id=customer_id;
  rejected := false;
  begin
    perform public.redeem_accessory(customer_id,product_id,pickup_branch,'');
  exception when others then
    if sqlerrm not like '%out of stock%' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Out-of-stock claim allowed'; end if;
  select loyalty_points into points from public.customers where id=customer_id;
  if points <> 150 then raise exception 'Failed claim deducted points'; end if;
  rejected := false;
  begin
    perform public.redeem_accessory(customer_id,product_id,'qa-nonexistent-branch','');
  exception when others then
    if sqlerrm not like '%open pickup branch%' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Invalid pickup branch allowed'; end if;
  rejected := false;
  begin
    perform public.redeem_accessory(customer_id,product_id,pickup_branch,'invalid-size');
  exception when others then
    if sqlerrm not like '%no sizes%' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Invalid size allowed'; end if;
  if (select count(*) from public.accessory_redemptions r where r.customer_id=customer_id) <> 1 then
    raise exception 'Failed requests created duplicate redemptions';
  end if;
end $qa$;
rollback;
select 'PASS: points debit, stock decrement, ledger, insufficient funds, out-of-stock rollback, branch and size refusal; all fixtures rolled back' as qa_result;
