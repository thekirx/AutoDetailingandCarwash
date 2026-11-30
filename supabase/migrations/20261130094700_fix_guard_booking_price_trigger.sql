-- =============================================================================
-- Migration: 20261130094700_fix_guard_booking_price_trigger.sql
-- Fix guard_booking_price_service_modify() to inspect only real columns on
-- public.bookings (price_minor, final_price_minor, service_id — removing
-- nonexistent base_price_minor).
-- =============================================================================

begin;

create or replace function public.guard_booking_price_service_modify()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_role text;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  if new.price_minor is distinct from old.price_minor
     or new.final_price_minor is distinct from old.final_price_minor
     or new.service_id is distinct from old.service_id then
    v_role := public.current_user_role();
    if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead', 'admin', 'team_lead') then
      raise exception 'Only authorized operations or POS managers may modify booking service or price.'
        using errcode = '42501';
    end if;
    if v_role not in ('BossMich', 'assistant_super_admin', 'operations_lead')
       and not public.user_has_branch_access(new.branch::text) then
      raise exception 'Cross-branch booking service or price modification denied.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_booking_price_service_modify() from public, anon, authenticated;

commit;
