-- Preserve the reporting projection and let sales RLS scope every caller.
-- Verified against the live catalog on 2026-12-13; no row data changes.
begin;

do $$
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'daily_sales_summary' and c.relkind = 'v'
  ) then
    raise exception 'public.daily_sales_summary view is missing; inspect schema drift';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'sales' and c.relrowsecurity
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'sales' and cmd in ('SELECT', 'ALL')
  ) then
    raise exception 'public.sales RLS/select policy is missing; refuse unscoped reporting';
  end if;
end $$;

alter view public.daily_sales_summary set (security_invoker = true);
revoke all on public.daily_sales_summary from public, anon;
grant select on public.daily_sales_summary to authenticated, service_role;

commit;
