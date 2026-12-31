-- Undo 20261231150000_notification_delete_own.sql: nobody can delete a notification row again.
begin;
drop policy if exists "Users delete own notifications" on public.user_notifications;
revoke delete on public.user_notifications from authenticated;
commit;
