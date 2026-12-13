begin;
set local statement_timeout = '20s';
do $qa$
declare
  qa_admin uuid;
  qa_owner uuid;
  qa_branch text;
  qa_account uuid;
  qa_day date := date '2000-02-19';
  qa_sheet uuid;
  payload jsonb;
  result jsonb;
  refused boolean := false;
  paid_total bigint;
begin
  select sp.id,sp.branch_slug into qa_admin,qa_branch from public.staff_profiles sp
    join public.branches b on b.slug=sp.branch_slug
    where sp.role::text='admin' and sp.is_active and not sp.is_archived and b.is_active
    order by sp.created_at limit 1;
  select id into qa_owner from public.staff_profiles
    where role::text='BossMich' and is_active and not is_archived limit 1;
  select id into qa_account from public.expense_categories where code='18' limit 1;
  if qa_admin is null or qa_owner is null or qa_account is null then raise exception 'Missing QA role/account'; end if;
  if exists(select 1 from public.daily_sheets where branch=qa_branch and business_date=qa_day)
     or exists(select 1 from public.sales where branch=qa_branch and (occurred_at at time zone 'Asia/Manila')::date=qa_day)
     then raise exception 'QA date is occupied; no existing rows may be changed'; end if;
  payload := jsonb_build_object('branch',qa_branch,'business_date',qa_day,'opening_float_minor',null,
    'counted_cash_minor',0,'notes','QA ROLLBACK ONLY variance explanation','totals','{}'::jsonb,
    'lines',jsonb_build_array(jsonb_build_object('kind','expense','account_id',qa_account,
      'description','QA ROLLBACK ONLY expense','amount_minor',10000,'paid_from','cash')));
  perform set_config('request.jwt.claim.sub',qa_admin::text,true);
  result := public.save_daily_sheet(payload);
  qa_sheet := (result->>'id')::uuid;
  if qa_sheet is null or result->>'status' <> 'draft' then raise exception 'Draft failed: %',result; end if;
  result := public.submit_daily_sheet(jsonb_build_object('id',qa_sheet));
  if result->>'status' <> 'submitted' then raise exception 'Submit failed: %',result; end if;
  if (result#>>'{totals,expectedCashMinor}')::int <> -10000 then raise exception 'Wrong cash total: %',result; end if;
  begin
    perform public.review_daily_sheet(jsonb_build_object('id',qa_sheet,'action','approve'));
  exception when others then
    if sqlerrm not like '%Only Super Admin%' then raise; end if;
    refused := true;
  end;
  if not refused then raise exception 'Branch admin approved own sheet'; end if;
  perform set_config('request.jwt.claim.sub',qa_owner::text,true);
  result := public.review_daily_sheet(jsonb_build_object('id',qa_sheet,'action','approve'));
  if result->>'status' <> 'approved' or (result->>'posted')::int <> 1 then raise exception 'Approval failed: %',result; end if;
  select coalesce(sum(e.total_minor),0) into paid_total from public.expenses e
    join public.daily_sheet_lines l on l.id=e.daily_sheet_line_id
    where l.sheet_id=qa_sheet and e.status='paid';
  if paid_total <> 10000 then raise exception 'Expense total wrong: %',paid_total; end if;
  result := public.review_daily_sheet(jsonb_build_object('id',qa_sheet,'action','approve'));
  if (result->>'posted')::int <> 0 then raise exception 'Duplicate approval posted twice: %',result; end if;
  result := public.reopen_daily_sheet(jsonb_build_object('id',qa_sheet,'review_note','QA ROLLBACK ONLY reopen'));
  if result->>'status' <> 'returned' or (result->>'voided')::int <> 1 then raise exception 'Reopen failed: %',result; end if;
  select coalesce(sum(e.total_minor),0) into paid_total from public.expenses e
    join public.daily_sheet_lines l on l.id=e.daily_sheet_line_id
    where l.sheet_id=qa_sheet and e.status='paid';
  if paid_total <> 0 then raise exception 'Reopen left paid posting: %',paid_total; end if;
end $qa$;
rollback;
select 'PASS: draft, submit, independent cash expectation, self-approval refusal, owner approve, one expense posting, duplicate approval no-op, reopen removes paid posting. All sheet/expense/audit writes rolled back.' as qa_result;
