-- B-005 (owner approved 28 Dec 2026: "always apply the backend changes"): live updates for sales, expenses,
-- form answers and planner cards.
--
-- D-111 found that Realtime refuses a whole channel when one listener names a table outside the
-- supabase_realtime publication, so those listeners were removed. This adds the six tables to the publication so
-- the listeners can come back (POS today's sales, Owner floor board, forms results board, My tasks, planner).
--
-- Who sees what does not change: Realtime sends an INSERT or UPDATE only to a subscriber whose SELECT policy can
-- read the row (all six have RLS on and a SELECT policy). A DELETE event carries only the primary key.
-- Changes nothing else: no rows, no policies, no grants. Re-running is a no-op (tables already published are skipped).

begin;

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'publication supabase_realtime is missing';
  end if;
  foreach t in array array['sales', 'expenses', 'ops_form_submissions', 'plan_cards', 'plan_lists', 'plan_card_assignees'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'table public.% is missing', t;
    end if;
    if not (select c.relrowsecurity from pg_class c where c.oid = ('public.' || t)::regclass) then
      raise exception 'public.% has RLS off: refusing to publish it', t;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;

commit;
