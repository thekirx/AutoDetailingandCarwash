-- Executed once through Supabase MCP for synthetic fixture cleanup only.
-- Operational receipt, excluded from fresh schema replay: these exact fixtures must exist.
begin;
set local statement_timeout = '15s';
do $qa$
declare
  ids uuid[] := array['62debea3-b859-4266-b827-f16d9ed37d9d'::uuid,'139ec7c6-4e33-4ec3-8352-b88423bff602'::uuid];
  fk record;
  refs bigint;
begin
  if (select count(*) from public.customers where id=any(ids) and full_name like 'QA POINTS aac49153 %'
      and is_archived and is_disabled and email like 'qa-points-aac49153-%@example.invalid') <> 2 then
    raise exception 'Fixture identity/archival guard failed; refuse cleanup';
  end if;
  if exists(select 1 from auth.users where id=any(ids)) then raise exception 'Fixture Auth cleanup not complete'; end if;
  for fk in
    select c.conrelid::regclass as rel,a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='public.customers'::regclass and array_length(c.conkey,1)=1
  loop
    execute format('select count(*) from %s where %I = any($1)',fk.rel,fk.col) into refs using ids;
    if refs <> 0 then raise exception 'Fixture still referenced by % rows in %',refs,fk.rel; end if;
  end loop;
  -- A transaction-scoped table lock prevents concurrent writes during the
  -- bounded deletion. Restore the archive trigger before committing.
  execute 'alter table public.customers disable trigger customers_soft_delete';
  delete from public.customers where id=any(ids) and full_name like 'QA POINTS aac49153 %' and is_archived;
  execute 'alter table public.customers enable trigger customers_soft_delete';
end $qa$;
commit;
select
  (select count(*) from public.customers where id in ('62debea3-b859-4266-b827-f16d9ed37d9d','139ec7c6-4e33-4ec3-8352-b88423bff602')) as remaining_customers,
  (select count(*) from auth.users where id in ('62debea3-b859-4266-b827-f16d9ed37d9d','139ec7c6-4e33-4ec3-8352-b88423bff602')) as remaining_auth_users,
  (select count(*) from public.products where id='3d7b12a5-9bde-4eb1-9c85-aa86bfbb17d0') as remaining_products,
  (select count(*) from public.accessory_redemptions where id='09ff80c9-4ca5-44d2-b2f7-592746004c23') as remaining_redemptions;
