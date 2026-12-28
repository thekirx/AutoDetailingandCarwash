-- Undo for supabase/migrations/20261226120000_rls_set_based_reads.sql (D-048), built 26 Dec from the live policy text
-- before it was applied. Not a migration: run it only if scripts/rls-visibility-snapshot.mjs --compare shows a difference.
begin;
alter policy "staff_attendance_select" on public.staff_attendance using (((staff_id = ( SELECT auth.uid() AS uid)) OR can_manage_branch(branch_slug)));
alter policy "Authorized users can read queue assignments" on public.queue_assignments using (((staff_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_admin() AS is_admin) OR (( SELECT current_user_role() AS current_user_role) = 'operations_lead'::text) OR (( SELECT is_investor() AS is_investor) AND (EXISTS ( SELECT 1
   FROM bookings b
  WHERE ((b.id = queue_assignments.booking_id) AND (b.branch = ANY (( SELECT accessible_branch_slugs() AS accessible_branch_slugs)::text[])))))) OR (( SELECT is_team_lead() AS is_team_lead) AND can_read_queue_assignment(staff_id, booking_id))));
alter policy "bookings_select" on public.bookings using (((customer_id = ( SELECT auth.uid() AS uid)) OR (( SELECT current_user_role() AS current_user_role) = ANY (ARRAY['admin'::text, 'team_lead'::text, 'marketing'::text, 'sales'::text])) OR ((( SELECT current_user_role() AS current_user_role) = ANY (ARRAY['staff'::text, 'detailer'::text, 'video_editor'::text])) AND (branch = ANY (( SELECT accessible_branch_slugs() AS accessible_branch_slugs)::text[]))) OR (branch = ANY (( SELECT manageable_branch_slugs() AS manageable_branch_slugs)::text[])) OR staff_is_assigned_to_booking(id) OR (( SELECT is_investor() AS is_investor) AND user_has_branch_access(branch))));
drop function if exists public.my_active_assignment_booking_ids();
commit;
