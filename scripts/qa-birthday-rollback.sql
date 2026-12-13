begin;
set local statement_timeout = '15s';
do $qa$
declare
  qa_customer uuid := gen_random_uuid();
  qa_other uuid := gen_random_uuid();
  result jsonb;
  denied boolean := false;
begin
  insert into public.customers(id,full_name,notify_sms,notify_push)
    values(qa_customer,'QA BIRTHDAY ROLLBACK ONLY',false,false),
          (qa_other,'QA BIRTHDAY ROLLBACK ONLY',false,false);
  insert into public.customer_birthday_perks(customer_id,perk_year,status,expires_at,code)
    values(qa_customer,extract(year from now())::int,'available',now()+interval '1 day','BDQZ89');
  if not has_function_privilege('authenticated','public.claim_birthday_perk(uuid,uuid,text)','EXECUTE')
    then raise exception 'Authenticated claim grant missing'; end if;
  perform set_config('request.jwt.claim.sub',qa_other::text,true);
  begin
    perform public.claim_birthday_perk(qa_customer,null,'BDQZ89');
  exception when others then
    if sqlerrm <> 'forbidden' then raise; end if;
    denied := true;
  end;
  if not denied then raise exception 'Other customer could consume birthday perk'; end if;
  perform set_config('request.jwt.claim.sub',qa_customer::text,true);
  result := public.claim_birthday_perk(qa_customer,null,'BDWR22');
  if coalesce((result->>'ok')::boolean,false) then raise exception 'Wrong birthday code accepted'; end if;
  result := public.claim_birthday_perk(qa_customer,null,'BDQZ89');
  if not coalesce((result->>'ok')::boolean,false) then raise exception 'Own birthday code rejected: %',result; end if;
  result := public.claim_birthday_perk(qa_customer,null,'BDQZ89');
  if coalesce((result->>'ok')::boolean,false) then raise exception 'Birthday code consumed twice'; end if;
end $qa$;
rollback;
select 'PASS: birthday RPC own-code consumption, wrong-code denial, cross-customer denial and repeated-use denial; fixtures rolled back. Portal birthday-date gate and paid POS flow require separate browser coverage.' as qa_result;
