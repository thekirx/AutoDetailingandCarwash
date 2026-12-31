-- B-007: drop database objects nothing uses (31 Dec 2026). Checked on production first (read-only): no app, server or
-- API code, other function, policy, view or trigger used them; event_registrations was empty with nothing linking to it.
-- Kept on purpose: reactivate_branch and sync_product_stock_group (role-checked, proven by scripts/prove-rpc-guards.mjs).
-- Test: tests/deadDbObjectsDrop.test.js. Undo: scripts/rollback/20261231140000_drop_unused_db_objects.revert.sql
begin;

do $guard$
declare n text; used text;
begin
  foreach n in array array['public.get_my_queue_work()', 'public.get_branch_throughput(date, date, text)', 'public.get_public_queue_numbers(text)', 'public.set_branch_hours(text, time, time, smallint[])', 'public.current_user_branch_slug()', 'public.current_user_branch_slugs()', 'public.can_view_queue_branch(text)', 'public.can_edit_queue_branch(text)'] loop
    if to_regprocedure(n) is null then
      raise exception '% is missing; review before dropping', n;
    end if;
  end loop;
  select string_agg(p.proname, ', ') into used from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname <> all (array['get_my_queue_work', 'get_branch_throughput', 'get_public_queue_numbers', 'set_branch_hours', 'current_user_branch_slug', 'current_user_branch_slugs', 'can_view_queue_branch', 'can_edit_queue_branch'])
     and p.prosrc ~ '\m(get_my_queue_work|get_branch_throughput|get_public_queue_numbers|set_branch_hours|current_user_branch_slugs?|can_view_queue_branch|can_edit_queue_branch|event_registrations)\M';
  if used is not null then
    raise exception 'other functions now use these objects (%); review first', used;
  end if;
  select string_agg(c.relname || '.' || pol.polname, ', ') into used from pg_policy pol join pg_class c on c.oid = pol.polrelid
   where c.relname <> 'event_registrations'
     and coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '')
         ~ '\m(current_user_branch_slugs?|can_view_queue_branch|can_edit_queue_branch|event_registrations)\M';
  if used is not null then
    raise exception 'policies now use these objects (%); review first', used;
  end if;
  if to_regclass('public.event_registrations') is null then
    raise exception 'event_registrations is missing; review first';
  end if;
  if exists (select 1 from public.event_registrations) then
    raise exception 'event_registrations now holds rows; keep it';
  end if;
  if exists (select 1 from pg_constraint where confrelid = 'public.event_registrations'::regclass) then
    raise exception 'another table now links to event_registrations; review first';
  end if;
end
$guard$;

drop function public.get_my_queue_work();
drop function public.get_branch_throughput(date, date, text);
drop function public.get_public_queue_numbers(text);
drop function public.set_branch_hours(text, time without time zone, time without time zone, smallint[]);
drop function public.current_user_branch_slug();
drop function public.current_user_branch_slugs();
drop function public.can_view_queue_branch(text);
drop function public.can_edit_queue_branch(text);
drop table public.event_registrations;

commit;
