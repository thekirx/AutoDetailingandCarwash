-- Only Super Admin can change or archive a ticket after it is paid (completed) or
-- cancelled. Decided on 1 Dec 2026.
--
-- This covers every column, so fields added later are protected too.
-- Server actions and SECURITY DEFINER workflow functions (POS, payments, overrides)
-- do not run as "authenticated". They keep their own rules.
-- Named to run before the other BEFORE UPDATE triggers, so people see this message first.
begin;

do $$
begin
  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'is_super_admin'
  ) then
    raise exception 'public.is_super_admin() is missing — aborting.';
  end if;
  if to_regclass('public.bookings') is null
     or not exists (
       select 1 from pg_trigger
       where tgrelid = 'public.bookings'::regclass
         and tgname = 'trg_guard_booking_status_transition' and tgenabled = 'O'
     )
     or not exists (
       select 1 from pg_trigger
       where tgrelid = 'public.bookings'::regclass
         and tgname = 'trg_guard_booking_price_service_modify' and tgenabled = 'O'
     ) then
    raise exception 'The booking checks this migration builds on are missing — aborting.';
  end if;
end $$;

create or replace function public.guard_finished_ticket()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $$
begin
  if current_user = 'authenticated'
     and old.status::text in ('completed', 'cancelled')
     and (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at')
     and not public.is_super_admin() then
    raise exception using
      errcode = '42501',
      message = 'This ticket is paid or cancelled. Only a Super Admin can change it.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_finished_ticket() from public, anon, authenticated;

drop trigger if exists a_guard_finished_ticket on public.bookings;
create trigger a_guard_finished_ticket
  before update on public.bookings
  for each row execute function public.guard_finished_ticket();

-- Stop if any other BEFORE UPDATE trigger would run first.
do $$
declare
  first_trigger text;
begin
  select tgname into first_trigger
  from pg_trigger
  where tgrelid = 'public.bookings'::regclass
    and not tgisinternal
    and (tgtype & 2) = 2    -- BEFORE
    and (tgtype & 16) = 16  -- UPDATE
  order by tgname collate "C"
  limit 1;
  if first_trigger is distinct from 'a_guard_finished_ticket' then
    raise exception 'Another booking check (%) would run first — aborting.', first_trigger;
  end if;
end $$;

commit;
