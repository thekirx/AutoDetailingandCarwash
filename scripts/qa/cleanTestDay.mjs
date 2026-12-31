// Removes what a whole test day (e2e/live/full-day.spec.js) leaves in money and ranking tables for the QA accounts:
// their pay line on the returned [E2E] sheet (then the empty sheet) and their released assignments on cancelled tickets.
// Nothing else: no sale, no payroll, no real person. Pure SQL text, unit tested in tests/cleanTestDay.test.js.
export const CLEAN_TEST_DAY_SQL = `begin;
with qa as (select id from auth.users where email ~* '^qa[.-]')
delete from public.daily_sheet_lines l
 using public.daily_sheets s
 where l.sheet_id = s.id and s.status = 'returned' and s.review_note like '%[E2E]%'
   and l.staff_id in (select id from qa);
delete from public.daily_sheets s
 where s.status = 'returned' and s.review_note like '%[E2E]%'
   and not exists (select 1 from public.daily_sheet_lines l where l.sheet_id = s.id);
with qa as (select id from auth.users where email ~* '^qa[.-]')
delete from public.queue_assignments a
 using public.bookings b
 where a.booking_id = b.id and a.status = 'released' and b.status = 'cancelled'
   and a.staff_id in (select id from qa);
commit;`
