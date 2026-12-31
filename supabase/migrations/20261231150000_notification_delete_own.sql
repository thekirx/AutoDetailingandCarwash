-- D-128 follow-up (31 Dec 2026): a person may delete their OWN notifications from the bell and the My inbox history.
-- Before this, the table had read and update policies but no delete policy or grant, so nobody could remove a row.
-- Adds one policy and one grant; narrows nothing. What was sent stays in notification_broadcasts (the sender's history).
-- Test: tests/notificationDeleteMigration.test.js. Undo: scripts/rollback/20261231150000_notification_delete_own.revert.sql
begin;

do $guard$
begin
  if to_regclass('public.user_notifications') is null then
    raise exception 'public.user_notifications is missing; review before adding a delete policy';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.user_notifications'::regclass) then
    raise exception 'row level security is off on user_notifications; review first';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_notifications' and cmd in ('DELETE', 'ALL')) then
    raise exception 'user_notifications already has a delete policy; review first';
  end if;
end
$guard$;

create policy "Users delete own notifications" on public.user_notifications
  for delete to authenticated
  using (user_id = (select auth.uid()));

grant delete on public.user_notifications to authenticated;

commit;
