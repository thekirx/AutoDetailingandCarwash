begin;
set local statement_timeout = '15s';
do $qa$
declare
  qa_voucher uuid := gen_random_uuid();
  qa_sale uuid := gen_random_uuid();
  qa_staff uuid;
  qa_branch text;
  qa_service uuid;
  qa_code text := 'QA' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  result jsonb;
  used_count integer;
  refused boolean := false;
begin
  select id into qa_staff from public.staff_profiles
    where role::text='BossMich' and is_active and not is_archived limit 1;
  select slug into qa_branch from public.branches
    where is_active and not is_archived and not coming_soon and is_public limit 1;
  select id into qa_service from public.services where is_active and not is_archived limit 1;
  if qa_staff is null or qa_branch is null or qa_service is null then raise exception 'Required QA lookup missing'; end if;
  perform set_config('request.jwt.claim.sub',qa_staff::text,true);
  insert into public.promo_vouchers(id,code,title,discount_percent,max_uses,created_by)
    values(qa_voucher,qa_code,'QA VOUCHER ROLLBACK ONLY',10,2,qa_staff);
  result := public.preview_pos_promo_voucher(qa_code,array[qa_service],10000,null);
  if not coalesce((result->>'ok')::boolean,false) or (result->>'discount_minor')::int <> 1000
    then raise exception 'Expected ten percent discount: %',result; end if;
  update public.promo_vouchers set is_active=false where id=qa_voucher;
  result := public.preview_pos_promo_voucher(qa_code,array[qa_service],10000,null);
  if coalesce((result->>'ok')::boolean,false) then raise exception 'Inactive code accepted'; end if;
  update public.promo_vouchers set is_active=true,ends_on=current_date-1 where id=qa_voucher;
  result := public.preview_pos_promo_voucher(qa_code,array[qa_service],10000,null);
  if coalesce((result->>'ok')::boolean,false) then raise exception 'Expired code accepted'; end if;
  update public.promo_vouchers set ends_on=null,starts_on=current_date+1 where id=qa_voucher;
  result := public.preview_pos_promo_voucher(qa_code,array[qa_service],10000,null);
  if coalesce((result->>'ok')::boolean,false) then raise exception 'Future code accepted'; end if;
  update public.promo_vouchers set starts_on=null where id=qa_voucher;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin
    perform public.preview_pos_promo_voucher(qa_code,array[qa_service],10000,null);
  exception when others then
    if sqlerrm not like '%authorized staff%' then raise; end if;
    refused := true;
  end;
  if not refused then raise exception 'Non-staff POS voucher preview allowed'; end if;
  perform set_config('request.jwt.claim.sub',qa_staff::text,true);
  insert into public.sales(id,branch,status,subtotal_minor,total_minor,discount_minor,payment_method,occurred_at)
    values(qa_sale,qa_branch,'paid',10000,9000,1000,'cash','2000-01-03T12:00Z');
  result := public.consume_pos_sale_promo_voucher(qa_code,qa_sale,null,1000);
  if not coalesce((result->>'ok')::boolean,false) then raise exception 'Consumption failed: %',result; end if;
  result := public.consume_pos_sale_promo_voucher(qa_code,qa_sale,null,1000);
  if not coalesce((result->>'already')::boolean,false) then raise exception 'Repeat was not idempotent'; end if;
  select uses_count into used_count from public.promo_vouchers where id=qa_voucher;
  if used_count <> 1 then raise exception 'Voucher count must increment once: %',used_count; end if;
  if (select count(*) from public.promo_voucher_redemptions where voucher_id=qa_voucher) <> 1
    then raise exception 'Duplicate redemption'; end if;
end $qa$;
rollback;
select 'PASS: staff promo preview math, inactive/expired/future refusal, non-staff denial, POS consume and retry idempotency. All fixture sales/vouchers rolled back; browser booking flow remains separate.' as qa_result;
