-- Undo for 20261227130000_drop_twilio_completion_sms.sql: puts back the function and trigger exactly as they
-- were on production on 27 Dec 2026 (read with pg_get_functiondef). The 15 rows set to 'cancelled' are not
-- set back to 'pending' (nothing ever sent them).
begin;

CREATE OR REPLACE FUNCTION public.create_completion_sms_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  service_name text;
  sms_message text;
begin
  if new.status::text = 'completed'
     and old.status is distinct from new.status
     and nullif(trim(new.customer_phone), '') is not null then

    select name
    into service_name
    from public.services
    where id = new.service_id;

    sms_message := 'Thank you for choosing Hakum Auto Care '
      || coalesce(initcap(new.branch), '')
      || '. Your '
      || coalesce(service_name, 'service')
      || ' is now completed.';

    insert into public.sms_events (
      booking_id,
      customer_id,
      vehicle_id,
      phone,
      event_type,
      message,
      provider,
      status,
      created_at
    )
    select
      new.id,
      new.customer_id,
      new.vehicle_id,
      new.customer_phone,
      'post_service_completed',
      sms_message,
      'twilio',
      'pending',
      now()
    where not exists (
      select 1
      from public.sms_events
      where booking_id = new.id
        and event_type = 'post_service_completed'
    );
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_create_completion_sms_event on public.bookings;
CREATE TRIGGER trg_create_completion_sms_event AFTER UPDATE OF status ON public.bookings FOR EACH ROW EXECUTE FUNCTION create_completion_sms_event();

commit;
