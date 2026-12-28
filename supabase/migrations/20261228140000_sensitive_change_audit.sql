-- Owner decision 28 Dec 2026: "full audit for the owner". The assistant owners now have the Owner's access (D-100,
-- D-104). This records every change a signed-in person makes to the money, pay, rights and settings tables in
-- audit_logs (D-105): who, their role, when, which columns, and the old and new values of those columns only. The
-- database writes the record, so no screen, script or browser call can skip it.
--   * Not recorded here: writes with no signed-in person (the server and the scheduled jobs); the server logs its own.
--   * staff_profiles: only rights and pay columns (not phone or birthday).
--   * expenses and payslips: edits and deletes only. New ones come from an approved Daily Sheet or a payroll run,
--     which are already logged.
--   * The record never blocks the change: if writing it fails, the change goes through with a database warning.
-- Undo: scripts/rollback/20261228140000_sensitive_change_audit.revert.sql
begin;

do $guard$
begin
  if to_regclass('public.audit_logs') is null then
    raise exception 'public.audit_logs is missing; review before adding the change audit';
  end if;
  if to_regprocedure('public.audit_sensitive_change()') is not null then
    raise exception 'public.audit_sensitive_change() already exists; review before replacing it';
  end if;
end
$guard$;

create function public.audit_sensitive_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb;
  v_changed text[];
  v_id text;
begin
  if v_uid is null then
    return null;
  end if;
  select sp.role::text into v_role from public.staff_profiles sp where sp.id = v_uid;
  if v_role is null then
    return null;
  end if;
  v_row := coalesce(v_new, v_old);
  -- Trigger arguments, when given, are the only columns recorded, and only a change to one of them counts.
  select array_agg(k order by k) into v_changed
  from jsonb_object_keys(v_row) as k
  where (tg_nargs = 0 or k = any (tg_argv))
    and k not in ('created_at', 'updated_at')
    and (tg_op <> 'UPDATE' or (v_new -> k) is distinct from (v_old -> k));
  if v_changed is null then
    return null;
  end if;
  v_id := coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'role_key');
  begin
    insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
    values (
      v_uid,
      v_role,
      'change.' || lower(tg_op),
      tg_table_name,
      v_id,
      initcap(lower(tg_op)) || ' ' || replace(tg_table_name, '_', ' ') || coalesce(' ' || v_id, '') || ': ' || array_to_string(v_changed, ', '),
      jsonb_build_object(
        'changed', to_jsonb(v_changed),
        'old', case when v_old is null then null else (select jsonb_object_agg(c, v_old -> c) from unnest(v_changed) as c) end,
        'new', case when v_new is null then null else (select jsonb_object_agg(c, v_new -> c) from unnest(v_changed) as c) end
      )
    );
  exception when others then
    raise warning 'audit_sensitive_change on %: %', tg_table_name, sqlerrm;
  end;
  return null;
end
$fn$;

revoke all on function public.audit_sensitive_change() from public, anon, authenticated;

-- Settings, catalogue, money rules and rights: every insert, edit and delete.
create trigger audit_sensitive_change after insert or update or delete on public.app_settings for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.vehicle_catalog for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.expense_reports for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.payroll_period_locks for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.compensation_settings for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.loyalty_program_settings for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.referral_program_settings for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.tint_finder_settings for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.notification_settings for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.notification_templates for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.role_definitions for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.staff_role_overrides for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.promo_vouchers for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after insert or update or delete on public.membership_tiers for each row execute function public.audit_sensitive_change();
-- Money already booked: edits and deletes.
create trigger audit_sensitive_change after update or delete on public.expenses for each row execute function public.audit_sensitive_change();
create trigger audit_sensitive_change after update or delete on public.payslips for each row execute function public.audit_sensitive_change();
-- People: rights and pay only.
create trigger audit_sensitive_change after update or delete on public.staff_profiles for each row execute function public.audit_sensitive_change(
  'role', 'permission_grants', 'branch_slug', 'is_active', 'is_archived', 'custom_role_key', 'is_supervisor', 'reports_to',
  'employment_type', 'daily_rate_minor', 'monthly_salary_minor'
);

commit;
