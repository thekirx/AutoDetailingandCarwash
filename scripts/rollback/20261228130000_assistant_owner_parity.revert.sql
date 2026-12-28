-- Undo 20261228130000_assistant_owner_parity.sql: puts back the exact 28 Dec definitions (Owner only).
begin;

CREATE OR REPLACE FUNCTION public.guard_finished_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.guard_inventory_crud_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if public.is_super_admin() then
    return coalesce(new, old);
  end if;
  if coalesce(current_setting('hakum.allow_stock_decrease', true), '') = '1' then
    return coalesce(new, old);
  end if;
  if exists (
    select 1
    from public.app_settings
    where key = 'inventory_crud_lock'
      and coalesce((value->>'locked')::boolean, false)
  ) then
    raise exception using errcode = 'P0001',
      message = 'Inventory is locked. Ask Super Admin to unlock.';
  end if;
  return coalesce(new, old);
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_plan_card_assignee_self_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if tg_op = 'UPDATE'
     and old.staff_id = auth.uid()
     and not public.is_super_admin()
  then
    if new.card_id is distinct from old.card_id then
      raise exception using errcode = '42501', message = 'Cannot reassign planning card';
    end if;
    if new.staff_id is distinct from old.staff_id then
      raise exception using errcode = '42501', message = 'Cannot transfer planning assignment';
    end if;
    if new.status is distinct from old.status
       and not (
         (old.status = 'todo' and new.status = 'in_progress')
         or (old.status = 'in_progress' and new.status in ('for_review', 'done'))
         or (old.status = 'for_review' and new.status = 'done')
       )
    then
      raise exception using errcode = '42501', message = 'Illegal planning status transition';
    end if;
    if new.status is distinct from old.status
       and new.status in ('for_review', 'done')
       and exists (
         select 1 from public.plan_cards c
         where c.id = new.card_id and c.proof_required
       )
       and coalesce(new.proof_url, '') = ''
    then
      raise exception using errcode = '42501', message = 'Photo proof is required for this task';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reopen_daily_sheet(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller uuid := auth.uid();
  v_id uuid := nullif(payload->>'id', '')::uuid;
  v_note text := nullif(trim(coalesce(payload->>'review_note', '')), '');
  s public.daily_sheets;
  v_voided integer := 0;
begin
  if caller is null then raise exception 'Authentication required'; end if;
  if public.current_user_role() is distinct from 'BossMich' then
    raise exception using errcode = '42501', message = 'Only Super Admin may reopen an approved sheet';
  end if;
  if v_note is null or char_length(v_note) < 3 then raise exception 'Reopen needs a note'; end if;
  select * into s from public.daily_sheets where id = v_id for update;
  if s.id is null then raise exception 'Daily sheet not found'; end if;
  if s.status <> 'approved' then raise exception 'Only approved sheets can be reopened'; end if;

  delete from public.expenses
  where daily_sheet_line_id in (select id from public.daily_sheet_lines where sheet_id = s.id);
  get diagnostics v_voided = row_count;

  update public.daily_sheets set
    status = 'returned', review_note = v_note, reviewed_by = caller, reviewed_at = now(), updated_at = now()
  where id = s.id;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  values (caller, 'BossMich', 'daily_sheet.reopen', 'daily_sheets', s.id::text, 'Reopened daily sheet',
    jsonb_build_object('branch', s.branch, 'business_date', s.business_date, 'voided', v_voided, 'note', v_note));

  return jsonb_build_object('id', s.id, 'status', 'returned', 'voided', v_voided);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_daily_sheet(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller uuid := auth.uid();
  v_id uuid := nullif(payload->>'id', '')::uuid;
  v_action text := lower(coalesce(payload->>'action', ''));
  v_note text := nullif(trim(coalesce(payload->>'review_note', '')), '');
  s public.daily_sheets;
  v_salary_account uuid;
  v_posted integer := 0;
  v_cleared integer := 0;
  v_stamp timestamptz;
begin
  if caller is null then raise exception 'Authentication required'; end if;
  if not public.daily_sheet_can_review() then
    raise exception using errcode = '42501', message = 'Only Super Admin or ASA with finance view may approve daily sheets';
  end if;
  if v_action not in ('approve', 'return') then raise exception 'action must be approve or return'; end if;
  if v_action = 'return' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Return needs a note for the Branch Admin';
  end if;

  select * into s from public.daily_sheets where id = v_id for update;
  if s.id is null then raise exception 'Daily sheet not found'; end if;
  if s.status = 'approved' and v_action = 'approve' then
    return jsonb_build_object('id', s.id, 'status', 'approved', 'posted', 0);
  end if;
  if s.status <> 'submitted' then raise exception 'Only submitted sheets can be reviewed'; end if;

  if v_action = 'approve'
     and s.submitted_by is not null
     and s.submitted_by = caller
     and public.current_user_role() is distinct from 'BossMich' then
    raise exception using
      errcode = '42501',
      message = 'You cannot approve a daily sheet you submitted yourself';
  end if;

  if v_action = 'approve' then
    select id into v_salary_account from public.expense_categories where code = '14';
    v_stamp := (s.business_date + time '12:00') at time zone 'Asia/Manila';
    insert into public.expenses (
      title, description, quantity, unit_cost_minor, total_minor, branch, category_id, attachment_path,
      status, created_by, approved_by, paid_by, expense_kind, daily_sheet_line_id, paid_from, created_at, updated_at
    )
    select
      case when l.kind = 'salary' then 'Salary · ' || coalesce(sp.full_name, 'staff') else l.description end,
      'daily_sheet:' || s.id::text || ':' || l.id::text,
      1, l.amount_minor, l.amount_minor, s.branch,
      case when l.kind = 'salary' then v_salary_account else l.account_id end,
      l.receipt_path,
      'paid', s.submitted_by, caller, caller,
      case when l.kind = 'salary' then (case when sp.role::text = 'detailer' then 'salary_detailer' else 'salary_carwash' end) else 'daily' end,
      l.id,
      coalesce(nullif(lower(btrim(l.paid_from)), ''), 'cash'),
      v_stamp, now()
    from public.daily_sheet_lines l
    left join public.staff_profiles sp on sp.id = l.staff_id
    where l.sheet_id = s.id and l.kind in ('expense', 'salary') and l.amount_minor > 0
    on conflict (daily_sheet_line_id) where daily_sheet_line_id is not null do nothing;
    get diagnostics v_posted = row_count;

    delete from public.expenses
    where branch = s.branch and status = 'draft' and daily_sheet_line_id is null
      and description ~* '^(ceramic|detailing):'
      and (created_at at time zone 'Asia/Manila')::date = s.business_date;
    get diagnostics v_cleared = row_count;
  end if;

  update public.daily_sheets set
    status = case when v_action = 'approve' then 'approved' else 'returned' end,
    review_note = case when v_action = 'return' then v_note else coalesce(v_note, review_note) end,
    reviewed_by = caller,
    reviewed_at = now(),
    updated_at = now()
  where id = s.id;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  values (caller, public.current_user_role(), 'daily_sheet.' || v_action, 'daily_sheets', s.id::text,
    case when v_action = 'approve' then 'Approved daily sheet' else 'Returned daily sheet' end,
    jsonb_build_object('branch', s.branch, 'business_date', s.business_date, 'posted', v_posted, 'cleared_drafts', v_cleared, 'note', v_note));

  return jsonb_build_object('id', s.id, 'status', case when v_action = 'approve' then 'approved' else 'returned' end, 'posted', v_posted);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_expense_report(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  caller uuid := auth.uid();
  caller_role text;
  v_id uuid := (payload->>'id')::uuid;
  v_action text := lower(coalesce(payload->>'action', ''));
  v_note text := nullif(trim(coalesce(payload->>'review_note', '')), '');
  v_status text;
  v_next text;
  v_expense_status text;
begin
  if caller is null then raise exception 'Authentication required'; end if;
  caller_role := public.current_user_role();
  if caller_role is distinct from 'BossMich' then
    raise exception using errcode = '42501', message = 'Only Super Admin may approve expense reports';
  end if;
  -- approve: pending_payment (default). approve_paid: paid now. mark_paid: approved → paid. reject.
  if v_action not in ('approve', 'approve_paid', 'mark_paid', 'reject') then
    raise exception 'action must be approve, approve_paid, mark_paid, or reject';
  end if;
  if v_action = 'reject' and v_note is null then raise exception 'Reject requires a note'; end if;

  select status into v_status from public.expense_reports where id = v_id for update;
  if v_status is null then raise exception 'Expense report not found'; end if;

  if v_action = 'mark_paid' then
    if v_status is distinct from 'approved' then
      raise exception 'Only approved reports can be marked paid';
    end if;
    update public.expenses e
    set status = 'paid',
        paid_by = caller,
        updated_at = now()
    from public.expense_report_lines l
    where l.report_id = v_id
      and l.expense_id = e.id
      and e.status = 'pending_payment';

    update public.expense_reports set
      updated_at = now()
    where id = v_id;

    insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
    values (
      caller, caller_role, 'expense_report.mark_paid', 'expense_reports', v_id::text,
      'Marked expense report paid', '{}'::jsonb
    );

    return jsonb_build_object('id', v_id, 'status', 'approved', 'expense_status', 'paid');
  end if;

  if v_status is distinct from 'submitted' then
    raise exception 'Only submitted reports can be reviewed';
  end if;

  v_next := case when v_action = 'reject' then 'rejected' else 'approved' end;
  v_expense_status := case
    when v_action = 'approve_paid' then 'paid'
    when v_action = 'approve' then 'pending_payment'
    else null
  end;

  if v_action in ('approve', 'approve_paid') then
    update public.expenses e
    set status = v_expense_status,
        approved_by = caller,
        paid_by = case when v_expense_status = 'paid' then caller else paid_by end,
        updated_at = now()
    from public.expense_report_lines l
    where l.report_id = v_id
      and l.expense_id = e.id
      and e.status is distinct from 'paid'
      and e.status is distinct from 'posted';
  end if;

  update public.expense_reports set
    status = v_next,
    review_note = coalesce(v_note, review_note),
    reviewed_by = caller,
    reviewed_at = now(),
    updated_at = now()
  where id = v_id;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, summary, meta)
  values (
    caller, caller_role, 'expense_report.review', 'expense_reports', v_id::text,
    'Reviewed expense report',
    jsonb_build_object('action', v_action, 'expense_status', v_expense_status)
  );

  return jsonb_build_object(
    'id', v_id,
    'status', v_next,
    'expense_status', v_expense_status
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.transition_expense(p_expense_id uuid, p_new_status text, p_notes text DEFAULT NULL::text)
 RETURNS expenses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  exp public.expenses;
  caller uuid := auth.uid();
  cat public.expense_categories;
  needs_approval boolean;
begin
  if caller is null then raise exception 'Authentication required'; end if;
  select * into exp from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'Expense not found'; end if;

  select * into cat from public.expense_categories where id = exp.category_id;
  needs_approval := coalesce(cat.is_chemical, false) or exp.total_minor > 500000;

  if p_new_status = 'pending_approval' and exp.status <> 'draft' then
    raise exception 'Only draft expenses can be submitted for approval';
  end if;
  if p_new_status = 'approved' then
    if not public.is_admin() then raise exception 'Only admin can approve'; end if;
    if exp.status <> 'pending_approval' and not (exp.status = 'draft' and not needs_approval) then
      raise exception 'Invalid approval transition';
    end if;
  end if;
  if exp.status in ('approved', 'pending_payment', 'paid', 'posted')
     and p_new_status not in ('pending_payment', 'paid', 'posted')
     and not (select public.current_user_role() = 'BossMich') then
    raise exception 'Approved expenses are locked';
  end if;

  insert into public.expense_status_events (expense_id, old_status, new_status, notes, changed_by)
  values (exp.id, exp.status, p_new_status, p_notes, caller);

  update public.expenses
  set status = p_new_status,
      approved_by = case when p_new_status = 'approved' then caller else approved_by end,
      paid_by = case when p_new_status = 'paid' then caller else paid_by end,
      updated_at = now()
  where id = exp.id
  returning * into exp;

  return exp;
end;
$function$;

alter policy app_settings_staff_insert on public.app_settings with check ((((key <> ALL (ARRAY['attendance_roles'::text, 'chatbot_widget'::text])) AND is_admin()) OR ((key = 'attendance_roles'::text) AND is_super_admin()) OR ((key = 'chatbot_widget'::text) AND is_super_admin())));

alter policy app_settings_staff_update on public.app_settings using ((((key <> ALL (ARRAY['attendance_roles'::text, 'chatbot_widget'::text])) AND is_admin()) OR ((key = 'attendance_roles'::text) AND is_super_admin()) OR ((key = 'chatbot_widget'::text) AND is_super_admin()))) with check ((((key <> ALL (ARRAY['attendance_roles'::text, 'chatbot_widget'::text])) AND is_admin()) OR ((key = 'attendance_roles'::text) AND is_super_admin()) OR ((key = 'chatbot_widget'::text) AND is_super_admin())));

alter policy app_settings_staff_delete on public.app_settings using ((((key <> ALL (ARRAY['attendance_roles'::text, 'chatbot_widget'::text])) AND is_admin()) OR ((key = 'attendance_roles'::text) AND is_super_admin()) OR ((key = 'chatbot_widget'::text) AND is_super_admin())));

alter policy referral_program_settings_staff_read on public.referral_program_settings using ((is_staff() OR is_super_admin()));

alter policy referral_program_settings_sa_write on public.referral_program_settings using (is_super_admin()) with check (is_super_admin());

alter policy role_definitions_select on public.role_definitions using ((is_staff() OR is_super_admin()));

alter policy role_definitions_insert on public.role_definitions with check (is_super_admin());

alter policy role_definitions_update on public.role_definitions using (is_super_admin()) with check (is_super_admin());

alter policy role_definitions_delete on public.role_definitions using (is_super_admin());

alter policy shift_close_field_config_insert on public.shift_close_field_config with check (is_super_admin());

alter policy shift_close_field_config_update on public.shift_close_field_config using (is_super_admin()) with check (is_super_admin());

alter policy shift_close_field_config_delete on public.shift_close_field_config using (is_super_admin());

alter policy shift_close_reports_insert on public.shift_close_reports with check ((is_super_admin() OR ((current_user_role() = 'admin'::text) AND user_has_branch_access(branch))));

alter policy staff_role_overrides_delete on public.staff_role_overrides using (is_super_admin());

alter policy tint_leads_read on public.tint_finder_leads using (( SELECT is_super_admin() AS is_super_admin));

alter policy tint_leads_update on public.tint_finder_leads using (( SELECT is_super_admin() AS is_super_admin)) with check (( SELECT is_super_admin() AS is_super_admin));

alter policy tint_settings_edit on public.tint_finder_settings using (( SELECT is_super_admin() AS is_super_admin)) with check (( SELECT is_super_admin() AS is_super_admin));

alter policy user_notifications_select on public.user_notifications using (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_super_admin() AS is_super_admin)));

alter policy user_notifications_insert on public.user_notifications with check (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_super_admin() AS is_super_admin)));

alter policy vehicle_catalog_insert on public.vehicle_catalog with check (is_super_admin());

alter policy vehicle_catalog_update on public.vehicle_catalog using (is_super_admin()) with check (is_super_admin());

alter policy vehicle_catalog_delete on public.vehicle_catalog using (is_super_admin());

alter policy shift_close_field_config_select on public.shift_close_field_config using (is_staff());

alter policy customer_referral_rewards_select on public.customer_referral_rewards using (((customer_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_staff() AS is_staff)));

alter policy customer_referrals_select on public.customer_referrals using (((referrer_id = ( SELECT auth.uid() AS uid)) OR (friend_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_staff() AS is_staff)));

alter policy referral_credits_select on public.referral_credits using (((referrer_customer_id = ( SELECT auth.uid() AS uid)) OR is_staff()));

commit;
