-- Not a migration. Undo for supabase/migrations/20261227120000_branch_attendance_settings_write.sql (D-094).
-- Run only if the owner asks to take the change back.
begin;
drop policy if exists branches_update_attendance_settings on public.branches;
revoke update (geofence_radius_m, shift_start, shift_end, updated_at) on public.branches from authenticated;
commit;
