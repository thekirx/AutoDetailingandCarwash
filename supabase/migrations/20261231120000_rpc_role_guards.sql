-- Server guards the RPC sweep found missing (31 Dec 2026, scripts/prove-rpc-guards.mjs, rolled back on production).
-- Test: tests/rpcRoleGuards.test.js. Defects: D-122, D-123, D-124.
--
-- D-122 archive_branch / reactivate_branch let any is_admin() caller through, and is_admin() includes the Branch
--       Admin role. A Branch Admin at Dasmarinas could archive Batangas and switch Imus (coming soon) on, which puts it
--       on the public site and lets POS sell there. Now the same rule as create_branch and the screen
--       (canCreateBranches): the Owner, or an assistant owner with the branches grant.
-- D-123 write_audit_event accepted any signed-in caller, customers included. Every app caller is a staff screen, so
--       a caller with no active staff profile is refused before anything is written.
-- D-124 sync_product_stock_group is security definer with no role check and nothing calls it; client roles lose
--       execute (the service role and the database itself keep it).

-- Undo: scripts/rollback/20261231120000_rpc_role_guards.revert.sql
begin;

do $guard$
declare v_drift text;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'is_super_admin') then raise exception 'public.is_super_admin() is missing; review before narrowing branch archive';
  end if;
  if to_regprocedure('public.asa_has_grant(text)') is null or to_regprocedure('public.is_assistant_super_admin()') is null then
    raise exception 'asa_has_grant(text) or is_assistant_super_admin() is missing; review before narrowing branch archive';
  end if;
  if to_regprocedure('public.sync_product_stock_group(uuid)') is null then
    raise exception 'sync_product_stock_group(uuid) is missing; review before revoking it';
  end if;
  -- The bodies this was written against (read from production 31 Dec 2026). Anything else: stop and review.
  v_drift := nullif(array_to_string(array_remove(array[
    case when position('not public.is_admin()' in (select prosrc from pg_proc where oid = to_regprocedure('public.archive_branch(text)'))) = 0 then 'archive_branch' end,
    case when position('not public.is_admin()' in (select prosrc from pg_proc where oid = to_regprocedure('public.reactivate_branch(text)'))) = 0 then 'reactivate_branch' end,
    case when position('insert into public.audit_logs' in (select prosrc from pg_proc where oid = to_regprocedure('public.write_audit_event(text,text,text,text,jsonb)'))) = 0 then 'write_audit_event' end
  ], null), ', '), '');
  if v_drift is not null then
    raise exception 'production differs from what this migration was written against: %', v_drift;
  end if;
end
$guard$;

create or replace function public.archive_branch(input_branch_slug text)
 returns public.branches
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  caller_id uuid := (select auth.uid());
  archived_branch public.branches%rowtype;
begin
  if caller_id is null
     or not (
       public.is_super_admin()
       or (public.is_assistant_super_admin() and public.asa_has_grant('branches'))
     )
  then
    raise exception using errcode = '42501', message = 'Only the Owner, or an assistant owner with the branches permission, may archive a branch';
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

create or replace function public.reactivate_branch(input_branch_slug text)
 returns public.branches
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  caller_id uuid := (select auth.uid());
  reactivated_branch public.branches%rowtype;
begin
  if caller_id is null
     or not (
       public.is_super_admin()
       or (public.is_assistant_super_admin() and public.asa_has_grant('branches'))
     )
  then
    raise exception using errcode = '42501', message = 'Only the Owner, or an assistant owner with the branches permission, may reopen a branch';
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

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  select caller_id, sp.role, 'reactivate', 'branch', reactivated_branch.slug,
         'Reopened branch ' || reactivated_branch.name,
         '{}'::jsonb
  from public.staff_profiles sp where sp.id = caller_id;

  return reactivated_branch;
end;
$function$;

create or replace function public.write_audit_event(input_action text, input_entity_type text, input_entity_id text, input_summary text, input_meta jsonb default '{}'::jsonb)
 returns public.audit_logs
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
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

  if caller_role is null then raise exception using errcode = '42501', message = 'Only active staff write audit events';
  end if;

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

revoke execute on function public.sync_product_stock_group(uuid) from public, anon, authenticated;

commit;
