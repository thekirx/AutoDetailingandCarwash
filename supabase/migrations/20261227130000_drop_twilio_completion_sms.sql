-- D-066: stop the old bookings trigger from logging a "pending Twilio" text on every completed visit.
-- Twilio is no longer used; BusyBee sends the one "done" text. No app code reads these rows.
-- Marks the leftover pending ones cancelled (the same as the 19 cleaned up earlier). Deletes nothing.
-- Undo: scripts/rollback/20261227130000_drop_twilio_completion_sms.revert.sql
begin;

do $guard$
begin
  if exists (select 1 from pg_proc where oid = to_regprocedure('public.create_completion_sms_event()')::oid)
     and pg_get_functiondef(to_regprocedure('public.create_completion_sms_event()')) not ilike '%''twilio''%' then
    raise exception 'public.create_completion_sms_event() no longer inserts Twilio texts; review before dropping it';
  end if;
  if exists (
    select 1 from pg_trigger
    where tgfoid = to_regprocedure('public.create_completion_sms_event()')::oid
      and tgname <> 'trg_create_completion_sms_event'
  ) then
    raise exception 'another trigger uses public.create_completion_sms_event(); review before dropping it';
  end if;
end
$guard$;

drop trigger if exists trg_create_completion_sms_event on public.bookings;
drop function if exists public.create_completion_sms_event();

update public.sms_events set status = 'cancelled'
where provider = 'twilio'
  and event_type = 'post_service_completed'
  and status = 'pending';

commit;
