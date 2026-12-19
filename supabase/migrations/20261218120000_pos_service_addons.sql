begin;

-- Allow catalog service/package add-ons on a real pending queue handoff.
-- Keep the original visit's booked service lines separately marked so the
-- existing visit-total integrity checks continue to cover only those lines.
do $migration$
declare
  fn text;
  updated_fn text;
begin
  select pg_get_functiondef('public.assert_pos_sale_integrity(jsonb)'::regprocedure)
    into fn;
  if fn is null then
    raise exception 'assert_pos_sale_integrity(jsonb) is missing';
  end if;
  if position('coalesce((line->>''is_ticket_service'')::boolean, false)' in fn) > 0 then
    raise exception 'POS service add-on migration is already installed';
  end if;
  if position('if v_handoff is not null and item_type = ''service'' then' in fn) = 0
     or position('where l->>''item_type'' = ''service''' in fn) = 0 then
    raise exception 'Unexpected POS integrity function; refusing an unverified rewrite';
  end if;
  updated_fn := replace(
    fn,
    'if v_handoff is not null and item_type = ''service'' then',
    'if v_handoff is not null and item_type = ''service'' and coalesce((line->>''is_ticket_service'')::boolean, false) then'
  );
  updated_fn := replace(
    updated_fn,
    'where l->>''item_type'' = ''service''',
    'where l->>''item_type'' = ''service'' and coalesce((l->>''is_ticket_service'')::boolean, false)'
  );
  execute updated_fn;
end;
$migration$;

-- Branch Admin service lines must belong to an open queue handoff. They may be
-- either the booked service(s) or active catalog add-ons; walk-in service sales
-- remain unavailable from this role.
create or replace function public.assert_branch_admin_pos_cart(payload jsonb)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  line jsonb;
  v_handoff uuid := nullif(payload->>'pos_handoff_id', '')::uuid;
  v_reason text := trim(coalesce(payload->>'discount_reason', ''));
  v_discount int := coalesce((payload->>'discount_minor')::int, 0);
  v_role text := public.current_user_role();
  v_service uuid;
  v_verified_promo int := 0;
  v_service_allowed boolean;
begin
  if v_role is distinct from 'admin' then
    return;
  end if;

  if v_handoff is not null then
    select coalesce(sum(coalesce(b.promo_discount_minor, 0)), 0)::int
      into v_verified_promo
    from public.pos_handoffs ph
    join public.bookings ref on ref.id = ph.booking_id
    join public.bookings b
      on b.id = ref.id
      or (ref.visit_group_id is not null and b.visit_group_id = ref.visit_group_id)
    where ph.id = v_handoff
      and not coalesce(b.is_archived, false)
      and b.promo_voucher_id is not null;
  end if;

  if v_discount > v_verified_promo
     or (length(v_reason) > 0 and (v_verified_promo <= 0 or v_reason not ilike 'Promo voucher%')) then
    raise exception 'Branch Admin cannot apply POS discounts';
  end if;

  for line in select * from jsonb_array_elements(coalesce(payload->'lines', '[]'::jsonb))
  loop
    if coalesce(line->>'item_type', '') <> 'service' then continue; end if;
    if v_handoff is null then
      raise exception 'Open a queue ticket before adding services or packages';
    end if;
    v_service := nullif(line->>'service_id', '')::uuid;
    if v_service is null then
      raise exception 'Queue service line is missing its catalog service';
    end if;
    select exists (
      select 1 from public.services s
      where s.id = v_service and s.is_active and not coalesce(s.is_archived, false)
    ) into v_service_allowed;
    if not coalesce(v_service_allowed, false) then
      raise exception 'Service or package is not active in the catalog';
    end if;
  end loop;
end;
$function$;

revoke all on function public.assert_branch_admin_pos_cart(jsonb) from public, anon;
grant execute on function public.assert_branch_admin_pos_cart(jsonb) to authenticated;

commit;
