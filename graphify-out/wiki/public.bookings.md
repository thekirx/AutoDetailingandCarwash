# public.bookings

> 35 nodes · cohesion 0.14

## Key Concepts

- **public.bookings** (30 connections)
- **public** (19 connections)
- **public.services** (17 connections)
- **anon** (16 connections)
- **authenticated** (11 connections)
- **20261130170000_queue_pos_role_rules.sql** (10 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.guard_booking_status_transition()** (10 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.guard_booking_insert_stage()** (7 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.guard_duplicate_detailing_booking()** (7 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.require_present_crew_on_start()** (6 connections) — `supabase/migrations/20261128205500_fix_require_present_crew_trigger.sql`
- **public.guard_started_service_crew()** (6 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.get_public_queue_floor()** (5 connections) — `supabase/migrations/20261121180000_security_advisor_cleanup_and_grants.sql`
- **public.guard_finished_ticket()** (5 connections) — `supabase/migrations/20261201120000_lock_finished_tickets.sql`
- **public.complete_pos_sale()** (5 connections) — `supabase/migrations/20261203100000_pos_sale_breakdown_sync.sql`
- **20261121180000_security_advisor_cleanup_and_grants.sql** (4 connections) — `supabase/migrations/20261121180000_security_advisor_cleanup_and_grants.sql`
- **public.get_public_queue_numbers()** (4 connections) — `supabase/migrations/20261121180000_security_advisor_cleanup_and_grants.sql`
- **public.guard_booking_price_service_modify()** (4 connections) — `supabase/migrations/20261129213500_qa_audit_hardening.sql`
- **public.guard_booking_price_service_modify()** (4 connections) — `supabase/migrations/20261130094700_fix_guard_booking_price_trigger.sql`
- **public.guard_booking_status_transition()** (4 connections) — `supabase/migrations/20261130150000_qa_checklist_round2_hardening.sql`
- **public.queue_crew_exempt()** (4 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.queue_crew_options()** (4 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- **public.get_public_queue_counts()** (3 connections) — `supabase/migrations/20261121180000_security_advisor_cleanup_and_grants.sql`
- **trg_require_present_crew_on_start** (3 connections) — `supabase/migrations/20261128205500_fix_require_present_crew_trigger.sql`
- **20261129213500_qa_audit_hardening.sql** (3 connections) — `supabase/migrations/20261129213500_qa_audit_hardening.sql`
- **trg_guard_booking_insert_stage** (3 connections) — `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- *... and 10 more nodes in this community*

## Relationships

- [public.staff_profiles](public.staff_profiles.md) (17 shared connections)
- [public.assert_pos_sale_integrity](public.assert_pos_sale_integrity.md) (10 shared connections)
- [public.send_queue_ticket_to_payment](public.send_queue_ticket_to_payment.md) (10 shared connections)
- [public.sync_pos_handoff_from_booking](public.sync_pos_handoff_from_booking.md) (7 shared connections)
- [public.submit_public_ops_form](public.submit_public_ops_form.md) (2 shared connections)
- [public.link_booking_to_masterlist](public.link_booking_to_masterlist.md) (2 shared connections)

## Source Files

- `supabase/migrations/20261121180000_security_advisor_cleanup_and_grants.sql`
- `supabase/migrations/20261128205500_fix_require_present_crew_trigger.sql`
- `supabase/migrations/20261129213500_qa_audit_hardening.sql`
- `supabase/migrations/20261130094700_fix_guard_booking_price_trigger.sql`
- `supabase/migrations/20261130150000_qa_checklist_round2_hardening.sql`
- `supabase/migrations/20261130170000_queue_pos_role_rules.sql`
- `supabase/migrations/20261201120000_lock_finished_tickets.sql`
- `supabase/migrations/20261203100000_pos_sale_breakdown_sync.sql`

## Audit Trail

- EXTRACTED: 131 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*