begin;

-- One open same-day queue ticket per car per branch.
--
-- The Team Lead queue allowed a second ticket for a car that was already waiting,
-- in progress, in final check, for payment or in redo, so the same car showed up
-- twice on the board and at POS. Extra services for the same visit share a
-- visit_group_id and stay allowed; detailing jobs live on the Bookings board and
-- are covered by guard_duplicate_detailing_booking. Existing rows are untouched:
-- this only checks new queue rows.
do $migration$
begin
  if to_regclass('public.bookings') is null or to_regclass('public.services') is null then
    raise exception 'bookings/services are missing; refusing to install the duplicate-plate guard';
  end if;
  if to_regprocedure('public.normalize_plate_number(text)') is null then
    raise exception 'normalize_plate_number(text) is missing; refusing to install the duplicate-plate guard';
  end if;
end;
$migration$;

create or replace function public.guard_duplicate_open_queue_plate()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_plate text := public.normalize_plate_number(new.vehicle_plate);
  v_existing record;
begin
  if v_plate = ''
     or new.service_id is null
     or coalesce(new.is_archived, false)
     or new.status::text not in ('waiting', 'in_progress', 'final_checking', 'redo')
     or exists (
       select 1 from public.services s
       where s.id = new.service_id
         and lower(btrim(coalesce(s.pay_category, ''))) in ('detailing', 'ppf')
     ) then
    return new;
  end if;

  -- Two saves at the same moment run one after the other, so the second sees the first.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'open-queue-plate', v_plate, new.branch), 0));

  select b.queue_number, b.status::text as status
    into v_existing
  from public.bookings b
  join public.services s on s.id = b.service_id
  where public.normalize_plate_number(b.vehicle_plate) = v_plate
    and b.branch = new.branch
    and not coalesce(b.is_archived, false)
    and b.status::text in ('waiting', 'in_progress', 'final_checking', 'for_payment', 'redo')
    and lower(btrim(coalesce(s.pay_category, ''))) not in ('detailing', 'ppf')
    and (new.visit_group_id is null or b.visit_group_id is distinct from new.visit_group_id)
  limit 1;

  if found then
    raise exception using
      errcode = '23505',
      message = format(
        'This car already has an open ticket at this branch (queue #%s, %s). Add a service to it instead.',
        coalesce(v_existing.queue_number::text, '?'),
        v_existing.status
      );
  end if;

  return new;
end;
$$;

revoke all on function public.guard_duplicate_open_queue_plate() from public, anon, authenticated;

drop trigger if exists trg_guard_duplicate_open_queue_plate on public.bookings;
create trigger trg_guard_duplicate_open_queue_plate
  before insert on public.bookings
  for each row execute function public.guard_duplicate_open_queue_plate();

commit;
