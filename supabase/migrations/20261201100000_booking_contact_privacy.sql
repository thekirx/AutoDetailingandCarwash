-- Customer contact access, step 1 of 2. Safe with the app version before this change.
-- Customer phone and email on bookings follow the same role rule as the customers table.
-- Step 2 (20261201101000) removes direct column access. Apply it only after the app
-- that reads booking_contacts is live.
begin;

set local search_path = public, extensions;

-- Stop if the live objects are not the ones this migration was written against.
-- Each check also accepts this migration's own result, so it can run twice.
do $$
declare
  item record;
begin
  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'is_super_admin'
  ) then
    raise exception 'public.is_super_admin() is missing — aborting.';
  end if;
  if to_regprocedure('public.current_user_role()') is null
     or to_regprocedure('public.asa_has_grant(text)') is null
     or to_regprocedure('public.is_investor()') is null
     or to_regprocedure('public.user_has_branch_access(text)') is null
     or to_regprocedure('public.accessible_branch_slugs()') is null
     or to_regprocedure('public.manageable_branch_slugs()') is null
     or to_regprocedure('public.staff_is_assigned_to_booking(uuid)') is null
     or to_regprocedure('public.link_booking_to_masterlist()') is null then
    raise exception 'Functions this migration builds on are missing — aborting.';
  end if;

  for item in
    select * from (values
      ('operations_queue_board', '6a568c758e7ceb987472e9226d39e47c'),
      ('pos_ready_tickets', 'e4df83f8dddc93471ca15857740e4683'),
      ('customer_vehicle_masterlist', '7adc727d2ca9f6da4ef1d5208b10511e')
    ) as expected(name, hash)
  loop
    if to_regclass('public.' || item.name) is null
       or (
         md5(pg_get_viewdef(to_regclass('public.' || item.name), true)) <> item.hash
         and pg_get_viewdef(to_regclass('public.' || item.name), true) not like '%booking_contacts%'
       ) then
      raise exception 'View % has changed — aborting.', item.name;
    end if;
  end loop;

  if (select md5(prosrc) from pg_proc where oid = 'public.link_booking_to_masterlist()'::regprocedure)
     not in ('906ecbd8a9d990a51b3305f530deac14', '469126e99bdb0dd6f011b199bf01d881') then
    raise exception 'link_booking_to_masterlist() has changed — aborting.';
  end if;

  for item in
    select * from (values
      ('bookings', 'bookings_select', 'dbea1ad7f083dbcb5e25a69c5b20aa1c', '0c5c0cc15f44a14d75adaf3aa660151c'),
      ('customer_notes', 'customer_notes_select', '965184908d09ee8305aa1269d3122828', '2b30956e124c9555d7e9d9d1903f0f7c')
    ) as expected(tab, name, before_hash, after_hash)
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = item.tab and policyname = item.name
        and md5(qual) in (item.before_hash, item.after_hash)
    ) or exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = item.tab
        and cmd in ('SELECT', 'ALL') and policyname <> item.name
    ) then
      raise exception 'Read policies on % have changed — aborting.', item.tab;
    end if;
  end loop;
end $$;

-- Same staff roles and grants as customers_select.
create or replace function public.can_read_customer_contacts()
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $$
  select
    public.current_user_role() in ('admin', 'team_lead', 'BossMich', 'marketing', 'sales', 'operations_lead')
    or public.asa_has_grant('crm')
    or public.asa_has_grant('queue_all')
    or public.asa_has_grant('pos');
$$;
revoke all on function public.can_read_customer_contacts() from public, anon;
grant execute on function public.can_read_customer_contacts() to authenticated, service_role;

-- Runs as its owner on purpose: callers lose the two columns on bookings, and the
-- WHERE clause decides who gets them here. Row rules match bookings_select for these roles.
create or replace view public.booking_contacts
with (security_invoker = false, security_barrier = true) as
select b.id, b.customer_phone, b.customer_email
from public.bookings b
where current_user in ('postgres', 'service_role')
   or b.customer_id = (select auth.uid())
   or (
     (select public.can_read_customer_contacts())
     and (
       (select public.current_user_role()) in ('admin', 'team_lead', 'marketing', 'sales')
       or b.branch = any ((select public.manageable_branch_slugs())::text[])
     )
   );
revoke all on public.booking_contacts from public, anon, authenticated, service_role;
grant select on public.booking_contacts to authenticated, service_role;

create or replace view public.operations_queue_board
with (security_invoker = true) as
 SELECT b.id AS booking_id,
    b.branch,
    b.queue_number,
    b.queue_date,
    b.status,
    b.customer_id,
    b.vehicle_id,
    b.customer_name,
    bc.customer_phone,
    bc.customer_email,
    b.vehicle_plate,
    b.vehicle_make,
    b.vehicle_model,
    b.vehicle_year,
    b.vehicle_type,
    b.service_id,
    s.name AS service_name,
    s.price_minor AS base_price_minor,
    b.final_price_minor,
    b.assigned_staff_id,
    sp.full_name AS assigned_staff_name,
    b.scheduled_start,
    b.scheduled_end,
    b.estimated_start,
    b.estimated_end,
    b.actual_start,
    b.actual_end,
    b.created_at,
    b.notes,
    b.visit_group_id,
    b.waiting_at,
    b.in_progress_at,
    b.final_checking_at,
    b.for_payment_at,
    b.completed_at,
    b.cancelled_at,
    b.redo_at,
    b.redo_reason,
    s.pay_category AS service_pay_category,
    s.duration_minutes AS service_duration_minutes,
    s.sla_minutes AS service_sla_minutes
   FROM bookings b
     LEFT JOIN booking_contacts bc ON bc.id = b.id
     LEFT JOIN services s ON s.id = b.service_id
     LEFT JOIN staff_profiles sp ON sp.id = b.assigned_staff_id
  WHERE COALESCE(b.is_archived, false) = false;

create or replace view public.pos_ready_tickets
with (security_invoker = true) as
 SELECT b.id AS booking_id,
    ph.id AS pos_handoff_id,
    ph.transaction_id,
    b.customer_id,
    b.vehicle_id,
    b.branch,
    b.customer_name,
    bc.customer_phone,
    bc.customer_email,
    c.loyalty_points,
    v.plate_number,
    b.vehicle_make,
    b.vehicle_model,
    b.vehicle_year,
    b.vehicle_type,
    s.name AS service_name,
    ph.amount_minor,
    ph.currency,
    ph.status AS handoff_status,
    ph.handed_off_at,
    v.last_visit_at,
    v.total_visits,
    b.notes
   FROM bookings b
     LEFT JOIN booking_contacts bc ON bc.id = b.id
     JOIN pos_handoffs ph ON ph.booking_id = b.id
     LEFT JOIN customers c ON c.id = b.customer_id
     LEFT JOIN vehicles v ON v.id = b.vehicle_id
     LEFT JOIN services s ON s.id = b.service_id
  WHERE b.status::text = 'for_payment'::text AND ph.status = 'pending'::text AND COALESCE(b.is_archived, false) = false;

create or replace view public.customer_vehicle_masterlist
with (security_invoker = true) as
 SELECT v.id AS vehicle_id,
    COALESCE(c.id, lb.customer_id) AS customer_id,
    v.plate_number,
    v.normalized_plate_number,
    COALESCE(c.full_name, lb.customer_name) AS customer_name,
    COALESCE(c.phone, lbc.customer_phone) AS customer_phone,
    COALESCE(c.email, lbc.customer_email) AS customer_email,
    COALESCE(c.loyalty_points, 0) AS loyalty_points,
    COALESCE(v.vehicle_make, lb.vehicle_make) AS vehicle_make,
    COALESCE(v.vehicle_model, lb.vehicle_model) AS vehicle_model,
    COALESCE(v.vehicle_year, lb.vehicle_year) AS vehicle_year,
    COALESCE(v.vehicle_type, lb.vehicle_type) AS vehicle_type,
    v.color AS vehicle_color,
    v.first_branch,
    COALESCE(v.last_branch, lb.branch) AS last_branch,
    v.last_visit_at,
    COALESCE(v.total_visits, 0) AS total_visits,
    lb.id AS last_booking_id,
    s.name AS last_service_name,
    lb.created_at AS last_service_date,
    t.amount_minor AS last_amount_paid,
    t.payment_method AS last_payment_method
   FROM vehicles v
     LEFT JOIN customers c ON c.id = v.customer_id
     LEFT JOIN LATERAL ( SELECT hit.id,
            hit.customer_id,
            hit.service_id,
            hit.customer_name,
            hit.vehicle_make,
            hit.vehicle_model,
            hit.vehicle_year,
            hit.vehicle_type,
            hit.created_at,
            hit.branch
           FROM (( SELECT b.id,
                    b.customer_id,
                    b.service_id,
                    b.customer_name,
                    b.vehicle_make,
                    b.vehicle_model,
                    b.vehicle_year,
                    b.vehicle_type,
                    b.created_at,
                    b.branch
                   FROM bookings b
                  WHERE b.vehicle_id = v.id
                  ORDER BY b.created_at DESC
                 LIMIT 1)
                UNION ALL
                ( SELECT b.id,
                    b.customer_id,
                    b.service_id,
                    b.customer_name,
                    b.vehicle_make,
                    b.vehicle_model,
                    b.vehicle_year,
                    b.vehicle_type,
                    b.created_at,
                    b.branch
                   FROM bookings b
                  WHERE b.vehicle_id IS NULL AND normalize_plate_number(b.vehicle_plate) = v.normalized_plate_number
                  ORDER BY b.created_at DESC
                 LIMIT 1)) hit
          ORDER BY hit.created_at DESC
         LIMIT 1) lb ON true
     LEFT JOIN booking_contacts lbc ON lbc.id = lb.id
     LEFT JOIN services s ON s.id = lb.service_id
     LEFT JOIN LATERAL ( SELECT tr.amount_minor,
            tr.payment_method
           FROM transactions tr
          WHERE tr.booking_id = lb.id AND COALESCE(tr.is_archived, false) = false
          ORDER BY tr.created_at DESC
         LIMIT 1) t ON true
  WHERE v.is_archived = false;

-- This trigger runs as the person saving the ticket and used SELECT * on bookings.
CREATE OR REPLACE FUNCTION public.link_booking_to_masterlist()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  normalized_plate text;
  existing_vehicle public.vehicles%rowtype;
  existing_customer public.customers%rowtype;
  latest_booking record;
begin
  if new.vehicle_plate is null or trim(new.vehicle_plate) = '' then
    return new;
  end if;

  normalized_plate := public.normalize_plate_number(new.vehicle_plate);
  new.vehicle_plate := normalized_plate;

  select *
  into existing_vehicle
  from public.vehicles
  where normalized_plate_number = normalized_plate
    and is_archived = false
  limit 1;

  if found then
    new.vehicle_id := existing_vehicle.id;

    -- If vehicle has linked customer, pull customer details.
    if existing_vehicle.customer_id is not null then
      new.customer_id := coalesce(new.customer_id, existing_vehicle.customer_id);

      select *
      into existing_customer
      from public.customers
      where id = existing_vehicle.customer_id
      limit 1;

      if found then
        new.customer_name := coalesce(new.customer_name, existing_customer.full_name);
        new.customer_email := coalesce(new.customer_email, existing_customer.email);
        new.customer_phone := coalesce(new.customer_phone, existing_customer.phone);
      end if;
    else
      -- If no linked customer, pull latest booking details for this vehicle.
      -- Name the columns: contact columns are not readable from bookings (see booking_contacts).
      select b.customer_name, bc.customer_email, bc.customer_phone
      into latest_booking
      from public.bookings b
      left join public.booking_contacts bc on bc.id = b.id
      where b.vehicle_id = existing_vehicle.id
      order by b.created_at desc
      limit 1;

      if found then
        new.customer_name := coalesce(new.customer_name, latest_booking.customer_name);
        new.customer_email := coalesce(new.customer_email, latest_booking.customer_email);
        new.customer_phone := coalesce(new.customer_phone, latest_booking.customer_phone);
      end if;
    end if;

    new.vehicle_make := coalesce(new.vehicle_make, existing_vehicle.vehicle_make);
    new.vehicle_model := coalesce(new.vehicle_model, existing_vehicle.vehicle_model);
    new.vehicle_year := coalesce(new.vehicle_year, existing_vehicle.vehicle_year);
    new.vehicle_type := coalesce(new.vehicle_type, existing_vehicle.vehicle_type);

    -- Update masterlist if TL provides newer details.
    update public.vehicles
    set customer_id = coalesce(new.customer_id, customer_id),
        vehicle_make = coalesce(new.vehicle_make, vehicle_make),
        vehicle_model = coalesce(new.vehicle_model, vehicle_model),
        vehicle_year = coalesce(new.vehicle_year, vehicle_year),
        vehicle_type = coalesce(new.vehicle_type, vehicle_type),
        last_branch = coalesce(new.branch, last_branch),
        updated_at = now()
    where id = existing_vehicle.id;

  else
    -- New vehicle masterlist record.
    insert into public.vehicles (
      customer_id,
      plate_number,
      normalized_plate_number,
      vehicle_make,
      vehicle_model,
      vehicle_year,
      vehicle_type,
      first_branch,
      last_branch
    )
    values (
      new.customer_id,
      normalized_plate,
      normalized_plate,
      new.vehicle_make,
      new.vehicle_model,
      new.vehicle_year,
      new.vehicle_type,
      new.branch,
      new.branch
    )
    on conflict (normalized_plate_number) do update
    set customer_id = coalesce(excluded.customer_id, public.vehicles.customer_id),
        vehicle_make = coalesce(excluded.vehicle_make, public.vehicles.vehicle_make),
        vehicle_model = coalesce(excluded.vehicle_model, public.vehicles.vehicle_model),
        vehicle_year = coalesce(excluded.vehicle_year, public.vehicles.vehicle_year),
        vehicle_type = coalesce(excluded.vehicle_type, public.vehicles.vehicle_type),
        last_branch = coalesce(excluded.last_branch, public.vehicles.last_branch),
        updated_at = now()
    returning * into existing_vehicle;

    new.vehicle_id := existing_vehicle.id;
    new.customer_id := coalesce(new.customer_id, existing_vehicle.customer_id);
  end if;

  return new;
end;
$function$;

-- Customer history needs every branch for the customer-facing roles only.
-- Crew, Detailer and Video Editor see their own branch, as before 20261108200000.
drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or (select public.current_user_role()) = any (array['admin', 'team_lead', 'marketing', 'sales'])
    or (
      (select public.current_user_role()) = any (array['staff', 'detailer', 'video_editor'])
      and branch = any ((select public.accessible_branch_slugs())::text[])
    )
    or branch = any ((select public.manageable_branch_slugs())::text[])
    or public.staff_is_assigned_to_booking(id)
    or ((select public.is_investor()) and public.user_has_branch_access(branch))
  );

drop policy if exists customer_notes_select on public.customer_notes;
create policy customer_notes_select on public.customer_notes
  for select to authenticated
  using (
    archived_at is null
    and (
      (select public.current_user_role()) = any (array['admin', 'team_lead', 'marketing', 'sales', 'operations_lead'])
      or (select public.is_super_admin())
      or (select public.asa_has_grant('crm'))
      or (select public.asa_has_grant('queue_all'))
    )
  );

commit;
