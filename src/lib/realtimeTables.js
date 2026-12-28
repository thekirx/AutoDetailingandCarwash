/**
 * Tables in the `supabase_realtime` publication (live check 28 Dec 2026; B-005 added six the same evening). A screen may
 * listen only to these.
 * D-111: Realtime refuses a channel's whole database subscription when one listener names a table that is not
 * published ("Unable to subscribe to changes"), while the channel still reports SUBSCRIBED. POS listened to
 * `sales`, so it never heard a car arrive and the counter voice never played.
 * To add a table: a guarded migration like 20261228150000_realtime_publish_ops_tables.sql (refuses RLS off), then
 * add it here. `node --env-file=.env scripts/qa/check-realtime-publication.mjs` compares this list with the database.
 */
export const REALTIME_TABLES = Object.freeze([
  'blogs',
  'bookings',
  'events',
  'expenses',
  'ops_form_submissions',
  'ops_roadmap_boards',
  'ops_roadmap_items',
  'plan_card_assignees',
  'plan_cards',
  'plan_lists',
  'pos_handoffs',
  'queue_assignments',
  'queue_events',
  'sales',
  'staff_attendance',
  'staff_branch_assignments',
  'staff_profiles',
  'user_notifications',
  'vehicle_catalog',
])
