-- Undo 20261228140000_sensitive_change_audit.sql: removes the change audit triggers and their function.
-- Rows already written to audit_logs stay (they are the record).
begin;
drop trigger if exists audit_sensitive_change on public.app_settings;
drop trigger if exists audit_sensitive_change on public.vehicle_catalog;
drop trigger if exists audit_sensitive_change on public.expense_reports;
drop trigger if exists audit_sensitive_change on public.payroll_period_locks;
drop trigger if exists audit_sensitive_change on public.compensation_settings;
drop trigger if exists audit_sensitive_change on public.loyalty_program_settings;
drop trigger if exists audit_sensitive_change on public.referral_program_settings;
drop trigger if exists audit_sensitive_change on public.tint_finder_settings;
drop trigger if exists audit_sensitive_change on public.notification_settings;
drop trigger if exists audit_sensitive_change on public.notification_templates;
drop trigger if exists audit_sensitive_change on public.role_definitions;
drop trigger if exists audit_sensitive_change on public.staff_role_overrides;
drop trigger if exists audit_sensitive_change on public.promo_vouchers;
drop trigger if exists audit_sensitive_change on public.membership_tiers;
drop trigger if exists audit_sensitive_change on public.expenses;
drop trigger if exists audit_sensitive_change on public.payslips;
drop trigger if exists audit_sensitive_change on public.staff_profiles;
drop function if exists public.audit_sensitive_change();
commit;
