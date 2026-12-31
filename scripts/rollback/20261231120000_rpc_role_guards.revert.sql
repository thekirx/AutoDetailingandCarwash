-- Undo 20261231120000_rpc_role_guards.sql: puts back the three function bodies read from production on 31 Dec 2026
-- and gives sync_product_stock_group back to signed-in users. Reopens D-122, D-123, D-124.
begin;

CREATE OR REPLACE FUNCTION public.archive_branch(input_branch_slug text)
 RETURNS branches
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_id uuid := (select auth.uid());
  archived_branch public.branches%rowtype;
begin
  if caller_id is null or not public.is_admin() then
    raise exception using errcode = '42501', message = 'Only BossMich or admin may archive branches';
  end if;

  update public.branches br
  set is_archived = true,
      is_active = false,
      archived_at = clock_timestamp(),
      updated_by = caller_id,
      updated_at = clock_timestamp()
  where br.slug = lower(trim(input_branch_slug))
    and not br.is_archived
  returning * into archived_branch;

  if not found then
    raise exception using errcode = 'P0002', message = 'Active branch not found';
  end if;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  select caller_id, sp.role, 'archive', 'branch', archived_branch.slug,
         'Archived branch ' || archived_branch.name,
         '{}'::jsonb
  from public.staff_profiles sp where sp.id = caller_id;

  return archived_branch;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reactivate_branch(input_branch_slug text)
 RETURNS branches
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_id uuid := (select auth.uid());
  reactivated_branch public.branches%rowtype;
begin
  if caller_id is null or not public.is_admin() then
    raise exception using errcode = '42501', message = 'Only BossMich or admin may reactivate branches';
  end if;

  update public.branches br
  set is_archived = false,
      is_active = true,
      archived_at = null,
      updated_by = caller_id,
      updated_at = clock_timestamp()
  where br.slug = lower(trim(input_branch_slug))
  returning * into reactivated_branch;

  if not found then
    raise exception using errcode = 'P0002', message = 'Branch not found';
  end if;
  return reactivated_branch;
end;
$function$;

CREATE OR REPLACE FUNCTION public.write_audit_event(input_action text, input_entity_type text, input_entity_id text, input_summary text, input_meta jsonb DEFAULT '{}'::jsonb)
 RETURNS audit_logs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller_id uuid := auth.uid();
  caller_role text;
  row_out public.audit_logs%rowtype;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Sign in required to write audit events';
  end if;
  if nullif(trim(input_action), '') is null or nullif(trim(input_entity_type), '') is null then
    raise exception using errcode = '23514', message = 'action and entity_type are required';
  end if;

  select sp.role into caller_role
  from public.staff_profiles sp
  where sp.id = caller_id and sp.is_active = true and coalesce(sp.is_archived, false) = false
  limit 1;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  values (
    caller_id,
    caller_role,
    trim(input_action),
    trim(input_entity_type),
    nullif(trim(input_entity_id), ''),
    coalesce(nullif(trim(input_summary), ''), trim(input_action) || ' ' || trim(input_entity_type)),
    coalesce(input_meta, '{}'::jsonb)
  )
  returning * into row_out;

  return row_out;
end;
$function$;

grant execute on function public.sync_product_stock_group(uuid) to anon, authenticated;

commit;
