-- Customer contact access, step 2 of 2. Apply only after step 1 (20261201100000) and
-- after the app that reads booking_contacts is live: older app versions ask for
-- customer_phone on bookings and would get "permission denied".
--
-- New bookings columns need their own SELECT grant from now on:
--   grant select (new_column) on public.bookings to authenticated;
begin;

do $$
declare
  readable text;
begin
  if to_regclass('public.booking_contacts') is null
     or pg_get_viewdef(to_regclass('public.operations_queue_board')) not like '%booking_contacts%'
     or (select prosrc from pg_proc where oid = to_regprocedure('public.link_booking_to_masterlist()'))
        not like '%booking_contacts%' then
    raise exception 'Apply 20261201100000_booking_contact_privacy.sql first — aborting.';
  end if;

  select string_agg(quote_ident(attname), ', ' order by attnum)
  into readable
  from pg_attribute
  where attrelid = 'public.bookings'::regclass
    and attnum > 0
    and not attisdropped
    and attname not in ('customer_phone', 'customer_email');

  execute 'revoke select on public.bookings from authenticated';
  execute format('grant select (%s) on public.bookings to authenticated', readable);

  if has_column_privilege('authenticated', 'public.bookings', 'customer_phone', 'select')
     or has_column_privilege('authenticated', 'public.bookings', 'customer_email', 'select')
     or not has_column_privilege('authenticated', 'public.bookings', 'status', 'select') then
    raise exception 'Contact columns are still readable, or other columns are not — aborting.';
  end if;
end $$;

commit;
