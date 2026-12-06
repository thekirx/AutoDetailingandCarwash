# public.staff_profiles

> 19 nodes · cohesion 0.22

## Key Concepts

- **public.staff_profiles** (12 connections)
- **public.pos_handoffs** (11 connections)
- **public.admin_override_queue_status()** (11 connections) — `supabase/migrations/20261129213500_qa_audit_hardening.sql`
- **public.admin_override_queue_status()** (11 connections) — `supabase/migrations/20261202100000_handoff_fixes.sql`
- **public.admin_override_queue_status()** (10 connections) — `supabase/migrations/20261128211000_fix_admin_override_queue_events.sql`
- **public.admin_override_queue_status()** (9 connections) — `supabase/migrations/20261127200000_revision_qa_checklist_fixes.sql`
- **public.transactions** (9 connections)
- **group_ids** (6 connections)
- **20261127200000_revision_qa_checklist_fixes.sql** (5 connections) — `supabase/migrations/20261127200000_revision_qa_checklist_fixes.sql`
- **public.attendance_staff_directory()** (5 connections) — `supabase/migrations/20261202100000_handoff_fixes.sql`
- **booking_row** (4 connections)
- **caller_role** (4 connections)
- **public.queue_events** (4 connections)
- **20261202100000_handoff_fixes.sql** (4 connections) — `supabase/migrations/20261202100000_handoff_fixes.sql`
- **b_branch** (3 connections)
- **public.is_operational_staff()** (2 connections) — `supabase/migrations/20261127200000_revision_qa_checklist_fixes.sql`
- **trg_sync_pos_handoff_from_booking** (2 connections) — `supabase/migrations/20261127200000_revision_qa_checklist_fixes.sql`
- **public.staff_branch_assignments** (1 connections)
- **20261128211000_fix_admin_override_queue_events.sql** (1 connections) — `supabase/migrations/20261128211000_fix_admin_override_queue_events.sql`

## Relationships

- [public.bookings](public.bookings.md) (17 shared connections)
- [public.send_queue_ticket_to_payment](public.send_queue_ticket_to_payment.md) (8 shared connections)
- [public.sync_pos_handoff_from_booking](public.sync_pos_handoff_from_booking.md) (8 shared connections)
- [public.send_payslip](public.send_payslip.md) (4 shared connections)
- [public.assert_pos_sale_integrity](public.assert_pos_sale_integrity.md) (1 shared connections)

## Source Files

- `supabase/migrations/20261127200000_revision_qa_checklist_fixes.sql`
- `supabase/migrations/20261128211000_fix_admin_override_queue_events.sql`
- `supabase/migrations/20261129213500_qa_audit_hardening.sql`
- `supabase/migrations/20261202100000_handoff_fixes.sql`

## Audit Trail

- EXTRACTED: 76 (100%)
- INFERRED: 0 (0%)
- AMBIGUOUS: 0 (0%)

---

*Part of the graphify knowledge wiki. See [index](index.md) to navigate.*