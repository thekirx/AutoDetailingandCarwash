# Graphify DB full dump (live)

Verified **2026-12-06** via Supabase Management API (`lybxhpzzqqyqswvuwpxv`, **321** migrations through `20261203100000_pos_sale_breakdown_sync`).
Live counts: **100** tables (all RLS enabled), **14** views, **158** public functions/RPCs, **52** user triggers, **185** public FKs, **283** public RLS policies + **16** storage RLS policies (**299** total).

## Enums

- `booking_status`: pending, confirmed, in_progress, completed, cancelled, no_show, waiting, final_checking, for_payment, redo, for_releasing
- `profile_role`: customer, staff, admin, team_lead, cashier, BossMich, marketing, sales, assistant_super_admin, detailer, video_editor, investor, operations_lead
- `transaction_type`: sale, refund, expense, adjustment

## Public RPCs & functions (158)

| Function | Args | Returns | Security |
|---|---|---|---|
| `accessible_branch_slugs` | `—` | `text[]` | DEFINER |
| `acknowledge_queue_assignment` | `p_assignment_id uuid` | `queue_assignments` | DEFINER |
| `admin_override_queue_status` | `input_booking_id uuid, input_next_status text, input_reason text` | `jsonb` | DEFINER |
| `apply_booking_promo_voucher` | `p_booking_id uuid, p_code text` | `jsonb` | DEFINER |
| `apply_coffee_recipe` | `—` | `trigger` | DEFINER |
| `approve_cash_advance` | `payload jsonb` | `jsonb` | DEFINER |
| `archive_branch` | `input_branch_slug text` | `branches` | DEFINER |
| `archive_instead_of_delete` | `—` | `trigger` | DEFINER |
| `asa_has_grant` | `grant_key text` | `boolean` | DEFINER |
| `assert_branch_admin_pos_cart` | `payload jsonb` | `void` | DEFINER |
| `assert_cash_advance_release` | `p_branch text, p_reason text, p_amount integer, p_sheet uuid` | `void` | DEFINER |
| `assert_pos_sale_integrity` | `payload jsonb` | `void` | DEFINER |
| `assign_daily_queue_number` | `p_branch text, p_queue_date date` | `integer` | DEFINER |
| `assign_persistent_queue_number` | `p_branch text` | `integer` | DEFINER |
| `assign_queue_ticket_customer` | `p_booking_id uuid, p_customer_id uuid` | `jsonb` | DEFINER |
| `attendance_staff_directory` | `p_branch text` | `TABLE` | DEFINER |
| `award_loyalty_stamps` | `input_customer_id uuid, input_service_id uuid, input_quantity integer` | `integer` | DEFINER |
| `birthday_code_matches` | `p_customer_id uuid, p_code text` | `boolean` | DEFINER |
| `booking_is_detailing` | `service uuid` | `boolean` | INVOKER |
| `booking_payable_minor` | `p_price integer, p_final integer` | `integer` | INVOKER |
| `bookings_friend_referral_after` | `—` | `trigger` | DEFINER |
| `bookings_friend_referral_before` | `—` | `trigger` | DEFINER |
| `can_access_ops_roadmap` | `—` | `boolean` | DEFINER |
| `can_edit_planning` | `—` | `boolean` | INVOKER |
| `can_edit_queue_branch` | `input_branch text` | `boolean` | INVOKER |
| `can_manage_branch` | `target_branch text` | `boolean` | DEFINER |
| `can_manage_site_content` | `—` | `boolean` | DEFINER |
| `can_read_customer_contacts` | `—` | `boolean` | DEFINER |
| `can_read_queue_assignment` | `p_staff_id uuid, p_booking_id uuid` | `boolean` | DEFINER |
| `can_submit_ops_form` | `p_kind text` | `boolean` | INVOKER |
| `can_view_queue_branch` | `input_branch text` | `boolean` | INVOKER |
| `cash_advance_ledger` | `p_branch text, p_staff uuid` | `jsonb` | DEFINER |
| `catalog_line_kind` | `p_item_type text, p_pay_category text, p_slug text` | `text` | INVOKER |
| `claim_birthday_perk` | `p_customer_id uuid, p_sale_id uuid, p_code text` | `jsonb` | DEFINER |
| `claim_referral_reward` | `p_customer_id uuid, p_reward_id uuid, p_sale_id uuid` | `jsonb` | DEFINER |
| `complete_payment` | `input_booking_id uuid, input_payment_method text, input_reference_number text, input_payment_notes text` | `jsonb` | DEFINER |
| `complete_pos_sale` | `payload jsonb` | `jsonb` | DEFINER |
| `complete_pos_sale_impl` | `payload jsonb` | `jsonb` | DEFINER |
| `complete_queue_assignment` | `p_assignment_id uuid` | `queue_assignments` | DEFINER |
| `consume_booking_promo_voucher` | `p_booking_id uuid, p_sale_id uuid` | `jsonb` | DEFINER |
| `create_branch` | `input_name text, input_slug text, input_code text, input_address text, input_latitude float8, input_longitude float8, input_coming_soon boolean, input_is_active boolean` | `branches` | DEFINER |
| `create_completion_sms_event` | `—` | `trigger` | INVOKER |
| `crew_day_card_snapshot` | `p_branch text` | `jsonb` | DEFINER |
| `current_user_branch` | `—` | `text` | DEFINER |
| `current_user_branch_slug` | `—` | `text` | INVOKER |
| `current_user_branch_slugs` | `—` | `text[]` | DEFINER |
| `current_user_role` | `—` | `text` | DEFINER |
| `customers_lock_birthday` | `—` | `trigger` | INVOKER |
| `daily_sheet_can_edit` | `p_branch text` | `boolean` | DEFINER |
| `daily_sheet_can_review` | `—` | `boolean` | DEFINER |
| `daily_sheet_server_totals` | `p_sheet uuid` | `jsonb` | DEFINER |
| `enforce_staff_attendance_geofence` | `—` | `trigger` | DEFINER |
| `expire_redemptions` | `—` | `integer` | DEFINER |
| `geo_clock_in` | `p_branch_slug text, p_lat float8, p_lng float8, p_accuracy_m float8, p_client_flags text[]` | `jsonb` | DEFINER |
| `get_branch_throughput` | `input_start_date date, input_end_date date, input_branch_slug text` | `TABLE` | DEFINER |
| `get_crew_kpi` | `input_start_date date, input_end_date date, input_branch_slug text` | `TABLE` | DEFINER |
| `get_my_queue_work` | `—` | `TABLE` | DEFINER |
| `get_public_chatbot_settings` | `—` | `jsonb` | DEFINER |
| `get_public_home_stats` | `—` | `TABLE` | DEFINER |
| `get_public_ops_form` | `p_slug text` | `jsonb` | DEFINER |
| `get_public_queue_counts` | `p_branch text` | `TABLE` | DEFINER |
| `get_public_queue_floor` | `p_branch text` | `TABLE` | DEFINER |
| `get_public_queue_numbers` | `p_branch text` | `TABLE` | DEFINER |
| `get_public_service_starting_prices` | `—` | `TABLE` | DEFINER |
| `get_public_shop_catalog` | `—` | `TABLE` | DEFINER |
| `guard_booking_insert_stage` | `—` | `trigger` | INVOKER |
| `guard_booking_price_service_modify` | `—` | `trigger` | INVOKER |
| `guard_booking_status_transition` | `—` | `trigger` | INVOKER |
| `guard_branch_stock_ba_increase` | `—` | `trigger` | INVOKER |
| `guard_branch_stock_count` | `—` | `trigger` | INVOKER |
| `guard_duplicate_detailing_booking` | `—` | `trigger` | DEFINER |
| `guard_finished_ticket` | `—` | `trigger` | INVOKER |
| `guard_inventory_crud_lock` | `—` | `trigger` | INVOKER |
| `guard_plan_card_assignee_self_update` | `—` | `trigger` | DEFINER |
| `guard_salary_expense_category` | `—` | `trigger` | INVOKER |
| `guard_staff_daily_rate` | `—` | `trigger` | INVOKER |
| `guard_started_service_crew` | `—` | `trigger` | INVOKER |
| `handle_queue_timestamps` | `—` | `trigger` | INVOKER |
| `handover_redemption` | `p_branch text, p_code text, p_staff uuid` | `jsonb` | DEFINER |
| `haversine_meters` | `lat1 float8, lng1 float8, lat2 float8, lng2 float8` | `float8` | INVOKER |
| `is_admin` | `—` | `boolean` | INVOKER |
| `is_assistant_super_admin` | `—` | `boolean` | INVOKER |
| `is_inquiry_reader` | `—` | `boolean` | DEFINER |
| `is_investor` | `—` | `boolean` | DEFINER |
| `is_operational_staff` | `—` | `boolean` | DEFINER |
| `is_staff` | `—` | `boolean` | DEFINER |
| `is_super_admin` | `—` | `boolean` | INVOKER |
| `is_team_lead` | `—` | `boolean` | INVOKER |
| `link_booking_to_masterlist` | `—` | `trigger` | INVOKER |
| `list_birthday_customers` | `p_month smallint, p_day smallint` | `TABLE` | DEFINER |
| `log_queue_status_change` | `—` | `trigger` | DEFINER |
| `manageable_branch_slugs` | `—` | `text[]` | DEFINER |
| `mark_payslip_received` | `p_id uuid` | `jsonb` | DEFINER |
| `mint_pickup_code` | `—` | `text` | INVOKER |
| `normalize_plate_number` | `input_plate text` | `text` | INVOKER |
| `ops_lab_audit_catalog_trg` | `—` | `trigger` | DEFINER |
| `ops_lab_audit_items_trg` | `—` | `trigger` | DEFINER |
| `ops_lab_write_audit` | `p_action text, p_entity_type text, p_entity_id text, p_summary text, p_meta jsonb` | `void` | DEFINER |
| `payroll_period_containing` | `p_on date` | `TABLE` | INVOKER |
| `qualify_referral_for_sale` | `p_sale_id uuid` | `void` | DEFINER |
| `queue_crew_exempt` | `p_pay_category text` | `boolean` | INVOKER |
| `queue_crew_options` | `—` | `TABLE` | DEFINER |
| `reactivate_branch` | `input_branch_slug text` | `branches` | DEFINER |
| `redeem_accessory` | `p_customer uuid, p_product uuid, p_branch text, p_size text` | `jsonb` | DEFINER |
| `redeem_pos_loyalty_awards` | `payload jsonb` | `void` | DEFINER |
| `referral_program_settings` | `—` | `TABLE` | DEFINER |
| `reopen_daily_sheet` | `payload jsonb` | `jsonb` | DEFINER |
| `request_restock` | `p_product uuid, p_branch text, p_qty integer` | `jsonb` | DEFINER |
| `require_present_crew_on_start` | `—` | `trigger` | INVOKER |
| `resolve_ops_lab_notify_user_ids` | `exclude_user uuid` | `uuid[]` | DEFINER |
| `review_daily_sheet` | `payload jsonb` | `jsonb` | DEFINER |
| `review_expense_report` | `payload jsonb` | `jsonb` | DEFINER |
| `review_restock` | `p_id uuid, p_decision text` | `jsonb` | DEFINER |
| `review_shift_close` | `payload jsonb` | `jsonb` | DEFINER |
| `run_payroll` | `payload jsonb` | `jsonb` | DEFINER |
| `sale_line_items_qualify_referral` | `—` | `trigger` | DEFINER |
| `sale_service_points` | `p_sale uuid` | `integer` | DEFINER |
| `sales_referral_status_change` | `—` | `trigger` | DEFINER |
| `save_daily_sheet` | `payload jsonb` | `jsonb` | DEFINER |
| `save_own_staff_birthday` | `p_date date` | `jsonb` | DEFINER |
| `save_own_staff_phone` | `p_phone text` | `jsonb` | DEFINER |
| `send_payslip` | `p_staff uuid, p_branch text, p_start date, p_end date, p_salary integer, p_incentive integer, p_paid_from text, p_note text` | `jsonb` | DEFINER |
| `send_queue_ticket_to_payment` | `input_booking_id uuid` | `jsonb` | DEFINER |
| `set_branch_google_review_url` | `input_slug text, input_url text` | `void` | DEFINER |
| `set_branch_hours` | `input_branch_slug text, input_opens_at time without time zone, input_closes_at time without time zone, input_closed_weekdays smallint[]` | `branches` | DEFINER |
| `set_payroll_period_lock` | `p_branch text, p_start date, p_end date, p_lock boolean` | `jsonb` | DEFINER |
| `set_staff_monthly_salary` | `p_staff_id uuid, p_monthly_salary_minor integer` | `jsonb` | DEFINER |
| `set_updated_at` | `—` | `trigger` | INVOKER |
| `sign_payslip` | `p_id uuid, p_name text` | `jsonb` | DEFINER |
| `staff_birthdays_month` | `p_branch text, p_month integer` | `jsonb` | DEFINER |
| `staff_display_names` | `p_ids uuid[]` | `TABLE` | DEFINER |
| `staff_is_assigned_to_booking` | `p_booking_id uuid` | `boolean` | DEFINER |
| `staff_is_assigned_to_booking_vehicle` | `p_vehicle_id uuid` | `boolean` | DEFINER |
| `stamp_ops_form_resolved_at` | `—` | `trigger` | INVOKER |
| `stamp_sale_line_kind` | `—` | `trigger` | DEFINER |
| `start_assignments_on_booking_progress` | `—` | `trigger` | DEFINER |
| `start_late_queue_assignment` | `—` | `trigger` | INVOKER |
| `submit_daily_sheet` | `payload jsonb` | `jsonb` | DEFINER |
| `submit_expense_report` | `payload jsonb` | `jsonb` | DEFINER |
| `submit_public_ops_form` | `p_slug text, p_payload jsonb, p_calendar_at timestamp with time zone, p_respondent_label text` | `jsonb` | DEFINER |
| `submit_shift_close` | `payload jsonb` | `jsonb` | DEFINER |
| `sync_cms_content_row` | `—` | `trigger` | INVOKER |
| `sync_customer_full_name` | `—` | `trigger` | INVOKER |
| `sync_pos_handoff_from_booking` | `—` | `trigger` | DEFINER |
| `sync_product_stock_group` | `p_product_id uuid` | `void` | DEFINER |
| `sync_product_total_stock_qty` | `—` | `trigger` | DEFINER |
| `sync_queue_assignments` | `input_booking_id uuid, input_staff_ids uuid[]` | `TABLE` | DEFINER |
| `transfer_branch_stock` | `p_product uuid, p_from text, p_to text, p_qty integer` | `jsonb` | DEFINER |
| `transition_expense` | `p_expense_id uuid, p_new_status text, p_notes text` | `expenses` | DEFINER |
| `trg_assign_booking_queue_number` | `—` | `trigger` | DEFINER |
| `trg_products_sync_stock_group` | `—` | `trigger` | DEFINER |
| `unqualify_referral_for_sale` | `p_sale_id uuid` | `void` | DEFINER |
| `update_branch` | `input_branch_slug text, input_name text, input_code text, input_address text, input_is_active boolean, input_latitude float8, input_longitude float8, input_coming_soon boolean` | `branches` | DEFINER |
| `update_office_payslip` | `p_id uuid, p_salary integer, p_incentive integer, p_paid_from text, p_note text` | `jsonb` | DEFINER |
| `user_has_branch_access` | `input_branch text` | `boolean` | DEFINER |
| `validate_service_package_links` | `—` | `trigger` | INVOKER |
| `visit_has_present_crew` | `p_booking_id uuid, p_visit_group_id uuid` | `boolean` | DEFINER |
| `write_audit_event` | `input_action text, input_entity_type text, input_entity_id text, input_summary text, input_meta jsonb` | `audit_logs` | DEFINER |

## User triggers (52)

| Table | Trigger | Timing | Events | Function |
|---|---|---|---|---|
| `blogs` | `trg_blogs_sync_cms_row` | BEFORE | INSERT OR UPDATE | `sync_cms_content_row` |
| `bookings` | `a_guard_finished_ticket` | BEFORE | UPDATE | `guard_finished_ticket` |
| `bookings` | `bookings_friend_referral_after` | AFTER | INSERT OR UPDATE | `bookings_friend_referral_after` |
| `bookings` | `bookings_friend_referral_before` | BEFORE | INSERT OR UPDATE | `bookings_friend_referral_before` |
| `bookings` | `bookings_set_updated_at` | BEFORE | UPDATE | `set_updated_at` |
| `bookings` | `bookings_soft_delete` | BEFORE | DELETE | `archive_instead_of_delete` |
| `bookings` | `trg_assign_booking_queue_number` | BEFORE | INSERT | `trg_assign_booking_queue_number` |
| `bookings` | `trg_create_completion_sms_event` | AFTER | UPDATE | `create_completion_sms_event` |
| `bookings` | `trg_guard_booking_insert_stage` | BEFORE | INSERT | `guard_booking_insert_stage` |
| `bookings` | `trg_guard_booking_price_service_modify` | BEFORE | UPDATE | `guard_booking_price_service_modify` |
| `bookings` | `trg_guard_booking_status_transition` | BEFORE | UPDATE | `guard_booking_status_transition` |
| `bookings` | `trg_guard_duplicate_detailing_booking` | BEFORE | INSERT | `guard_duplicate_detailing_booking` |
| `bookings` | `trg_guard_started_service_crew` | BEFORE | UPDATE | `guard_started_service_crew` |
| `bookings` | `trg_handle_queue_timestamps` | BEFORE | UPDATE | `handle_queue_timestamps` |
| `bookings` | `trg_link_booking_to_masterlist` | BEFORE | INSERT OR UPDATE | `link_booking_to_masterlist` |
| `bookings` | `trg_log_queue_status_change` | AFTER | UPDATE | `log_queue_status_change` |
| `bookings` | `trg_require_present_crew_on_start` | BEFORE | UPDATE | `require_present_crew_on_start` |
| `bookings` | `trg_start_assignments_on_booking_progress` | AFTER | UPDATE | `start_assignments_on_booking_progress` |
| `bookings` | `trg_sync_pos_handoff_from_booking` | AFTER | INSERT OR UPDATE | `sync_pos_handoff_from_booking` |
| `customers` | `customers_lock_birthday` | BEFORE | UPDATE | `customers_lock_birthday` |
| `customers` | `customers_set_updated_at` | BEFORE | UPDATE | `set_updated_at` |
| `customers` | `customers_soft_delete` | BEFORE | DELETE | `archive_instead_of_delete` |
| `customers` | `customers_sync_full_name` | BEFORE | INSERT OR UPDATE | `sync_customer_full_name` |
| `events` | `trg_events_sync_cms_row` | BEFORE | INSERT OR UPDATE | `sync_cms_content_row` |
| `expense_categories` | `expense_categories_guard_salary` | BEFORE | DELETE OR UPDATE | `guard_salary_expense_category` |
| `inventory_recons` | `inventory_recons_inventory_crud_lock` | BEFORE | INSERT OR UPDATE | `guard_inventory_crud_lock` |
| `ops_form_submissions` | `trg_stamp_ops_form_resolved_at` | BEFORE | INSERT OR UPDATE | `stamp_ops_form_resolved_at` |
| `ops_lab_statuses` | `trg_ops_lab_audit_statuses` | AFTER | INSERT OR DELETE OR UPDATE | `ops_lab_audit_catalog_trg` |
| `ops_lab_types` | `trg_ops_lab_audit_types` | AFTER | INSERT OR DELETE OR UPDATE | `ops_lab_audit_catalog_trg` |
| `ops_roadmap_items` | `trg_ops_lab_audit_items` | AFTER | INSERT OR DELETE OR UPDATE | `ops_lab_audit_items_trg` |
| `plan_card_assignees` | `trg_guard_plan_card_assignee_self_update` | BEFORE | UPDATE | `guard_plan_card_assignee_self_update` |
| `product_branch_stock` | `product_branch_stock_ba_guard` | BEFORE | UPDATE | `guard_branch_stock_ba_increase` |
| `product_branch_stock` | `product_branch_stock_count_guard` | BEFORE | INSERT OR UPDATE | `guard_branch_stock_count` |
| `product_branch_stock` | `product_branch_stock_inventory_crud_lock` | BEFORE | INSERT OR DELETE OR UPDATE | `guard_inventory_crud_lock` |
| `product_branch_stock` | `product_branch_stock_sync_total` | AFTER | INSERT OR DELETE OR UPDATE | `sync_product_total_stock_qty` |
| `product_stock_movements` | `product_stock_movements_coffee_recipe` | AFTER | INSERT | `apply_coffee_recipe` |
| `product_stock_movements` | `product_stock_movements_inventory_crud_lock` | BEFORE | INSERT | `guard_inventory_crud_lock` |
| `products` | `products_inventory_crud_lock` | BEFORE | INSERT OR DELETE OR UPDATE | `guard_inventory_crud_lock` |
| `products` | `products_sync_stock_group` | AFTER | UPDATE | `trg_products_sync_stock_group` |
| `queue_assignments` | `trg_start_late_queue_assignment` | BEFORE | INSERT | `start_late_queue_assignment` |
| `sale_line_items` | `sale_line_items_qualify_referral` | AFTER | INSERT | `sale_line_items_qualify_referral` |
| `sale_line_items` | `sale_line_items_stamp_kind` | BEFORE | INSERT OR UPDATE | `stamp_sale_line_kind` |
| `sales` | `sales_referral_status_change` | AFTER | UPDATE | `sales_referral_status_change` |
| `services` | `services_inventory_crud_lock` | BEFORE | INSERT OR DELETE OR UPDATE | `guard_inventory_crud_lock` |
| `services` | `services_set_updated_at` | BEFORE | UPDATE | `set_updated_at` |
| `services` | `services_soft_delete` | BEFORE | DELETE | `archive_instead_of_delete` |
| `services` | `services_validate_package_links` | BEFORE | INSERT OR UPDATE | `validate_service_package_links` |
| `staff_attendance` | `staff_attendance_geofence` | BEFORE | INSERT OR UPDATE | `enforce_staff_attendance_geofence` |
| `staff_attendance` | `staff_attendance_set_updated_at` | BEFORE | UPDATE | `set_updated_at` |
| `staff_profiles` | `staff_profiles_guard_daily_rate` | BEFORE | INSERT OR UPDATE | `guard_staff_daily_rate` |
| `transactions` | `transactions_set_updated_at` | BEFORE | UPDATE | `set_updated_at` |
| `transactions` | `transactions_soft_delete` | BEFORE | DELETE | `archive_instead_of_delete` |

## Critical CHECK highlights

- `bookings.vehicle_type` ∈ `small|medium|large|extra_large|sedan|suv|pickup|van|motorcycle|other`
- `services.pay_category` ∈ `general|wash|addon|package|ppf|detailing`
- `service_size_prices.size_slug` / `vehicle_catalog.size_slug` ∈ `small|medium|large|extra_large`
- `sales.status` ∈ `pending|paid|cancelled|refunded|voided`
- `daily_sheets.status` ∈ `draft|submitted|approved|returned`
- `shift_close_reports.status` (legacy) ∈ `draft|submitted|accepted|rejected|locked`
- `payroll_runs.run_kind` (legacy) ∈ `floor|fixed`; `status` ∈ `confirmed|paid|void`
- `expenses.status` ∈ `draft|pending_approval|approved|pending_payment|paid|posted`
- `queue_assignments.status` ∈ `active|released|cancelled`
- `plan_card_assignees.status` ∈ `todo|in_progress|for_review|done`

## FK map (all 185 — compact by table)

Format: `from_table.col(s) → to_table.col(s) [ON DELETE]`.

- **accessory_redemptions**: `branch_slug`→`branches.slug`, `customer_id`→`customers.id` [RESTRICT], `fulfilled_by`→`staff_profiles.id`, `product_id`→`products.id` [RESTRICT]
- **attendance_location_alerts**: `staff_id`→`staff_profiles.id` [CASCADE]
- **audit_logs**: `actor_id`→`users.id` [SET NULL]
- **blogs**: `created_by`→`users.id` [SET NULL]
- **bookings**: `assigned_staff_id`→`staff_profiles.id` [SET NULL], `branch`→`branches.slug`, `created_by`→`users.id`, `customer_id`→`customers.id` [RESTRICT], `final_checked_by`→`staff_profiles.id` [SET NULL], `price_edited_by`→`users.id` [SET NULL], `promo_applied_by`→`staff_profiles.id` [SET NULL], `promo_voucher_id`→`promo_vouchers.id` [SET NULL], `redo_by`→`staff_profiles.id`, `referred_by_staff_id`→`staff_profiles.id` [SET NULL], `referred_customer_id`→`customers.id` [SET NULL], `sent_to_payment_by`→`staff_profiles.id` [SET NULL], `service_id`→`services.id` [RESTRICT], `team_lead_id`→`staff_profiles.id` [RESTRICT], `vehicle_id`→`vehicles.id` [SET NULL]
- **branch_operating_hours**: `branch_slug`→`branches.slug` [CASCADE]
- **branches**: `created_by`→`users.id` [SET NULL], `updated_by`→`users.id` [SET NULL]
- **complaints**: `booking_id`→`bookings.id` [SET NULL], `branch`→`branches.slug`
- **corporate_balances**: `created_by`→`staff_profiles.id` [SET NULL]
- **customer_birthday_perks**: `customer_id`→`customers.id` [CASCADE]
- **customer_memberships**: `customer_id`→`customers.id` [CASCADE], `tier_id`→`membership_tiers.id` [RESTRICT]
- **customer_notes**: `complaint_id`→`complaints.id` [SET NULL], `created_by`→`users.id` [SET NULL], `customer_id`→`customers.id` [SET NULL], `vehicle_id`→`vehicles.id` [SET NULL]
- **customer_referral_rewards**: `claimed_sale_id`→`sales.id` [SET NULL], `customer_id`→`customers.id` [CASCADE], `referral_id`→`customer_referrals.id` [CASCADE]
- **customer_referrals**: `friend_id`→`customers.id` [CASCADE], `qualifying_sale_id`→`sales.id` [SET NULL], `referrer_id`→`customers.id` [CASCADE]
- **daily_sheet_lines**: `account_id`→`expense_categories.id` [SET NULL], `sheet_id`→`daily_sheets.id` [CASCADE], `staff_id`→`staff_profiles.id` [SET NULL]
- **daily_sheets**: `branch`→`branches.slug`, `created_by`→`staff_profiles.id` [SET NULL], `reviewed_by`→`staff_profiles.id` [SET NULL], `submitted_by`→`staff_profiles.id` [SET NULL]
- **data_center_events**: `actor_id`→`users.id` [SET NULL]
- **event_registrations**: `event_id`→`events.id` [CASCADE]
- **events**: `branch`→`branches.slug`, `form_id`→`ops_forms.id` [SET NULL]
- **expense_report_lines**: `category_id`→`expense_categories.id` [RESTRICT], `expense_id`→`expenses.id` [SET NULL], `report_id`→`expense_reports.id` [CASCADE]
- **expense_reports**: `branch`→`branches.slug` [RESTRICT], `reviewed_by`→`users.id` [SET NULL], `submitted_by`→`users.id` [SET NULL]
- **expense_status_events**: `expense_id`→`expenses.id` [CASCADE]
- **expenses**: `branch`→`branches.slug`, `category_id`→`expense_categories.id`, `daily_sheet_line_id`→`daily_sheet_lines.id` [SET NULL], `payslip_id`→`payslips.id`, `vendor_id`→`vendors.id` [SET NULL]
- **finance_quotes**: `created_by`→`staff_profiles.id` [SET NULL], `customer_id`→`customers.id` [SET NULL]
- **inventory_recon_lines**: `product_id`→`products.id` [RESTRICT], `recon_id`→`inventory_recons.id` [CASCADE]
- **inventory_recons**: `branch_slug`→`branches.slug` [CASCADE], `reviewed_by`→`staff_profiles.id` [SET NULL], `submitted_by`→`staff_profiles.id` [SET NULL]
- **loyalty_ledger**: `customer_id`→`customers.id` [RESTRICT], `sale_id`→`sales.id` [SET NULL]
- **notification_broadcasts**: `branch_slug`→`branches.slug` [SET NULL], `sent_by`→`users.id`
- **notification_settings**: `branch_slug`→`branches.slug` [CASCADE], `created_by`→`users.id`, `service_id`→`services.id` [CASCADE]
- **ops_form_submissions**: `booking_id`→`bookings.id` [SET NULL], `created_by`→`users.id` [SET NULL], `form_id`→`ops_forms.id` [CASCADE], `plan_card_id`→`plan_cards.id` [SET NULL]
- **ops_forms**: `created_by`→`users.id` [SET NULL], `event_id`→`events.id` [SET NULL]
- **ops_lab_statuses**: `created_by`→`staff_profiles.id` [SET NULL], `updated_by`→`staff_profiles.id` [SET NULL]
- **ops_lab_types**: `created_by`→`staff_profiles.id` [SET NULL], `updated_by`→`staff_profiles.id` [SET NULL]
- **ops_roadmap_boards**: `created_by`→`staff_profiles.id` [SET NULL], `linked_form_submission_id`→`ops_form_submissions.id` [SET NULL], `updated_by`→`staff_profiles.id` [SET NULL]
- **ops_roadmap_items**: `board_id`→`ops_roadmap_boards.id` [CASCADE], `created_by`→`staff_profiles.id` [SET NULL], `updated_by`→`staff_profiles.id` [SET NULL]
- **payroll_run_lines**: `branch`→`branches.slug`, `expense_id`→`expenses.id` [SET NULL], `run_id`→`payroll_runs.id` [CASCADE], `staff_id`→`staff_profiles.id` [RESTRICT]
- **payroll_run_sales**: `run_id`→`payroll_runs.id` [CASCADE], `sale_id`→`sales.id` [RESTRICT]
- **payroll_runs**: `branch`→`branches.slug`
- **payslips**: `staff_id`→`staff_profiles.id`
- **plan_boards**: `created_by`→`users.id` [SET NULL]
- **plan_card_assignees**: `assigned_by`→`users.id` [SET NULL], `card_id`→`plan_cards.id` [CASCADE], `staff_id`→`staff_profiles.id` [CASCADE]
- **plan_cards**: `category_id`→`plan_categories.id` [SET NULL], `created_by`→`users.id` [SET NULL], `form_id`→`ops_forms.id` [SET NULL], `list_id`→`plan_lists.id` [CASCADE]
- **plan_checklist_items**: `card_id`→`plan_cards.id` [CASCADE]
- **plan_checklist_template_items**: `template_id`→`plan_checklist_templates.id` [CASCADE]
- **plan_lists**: `board_id`→`plan_boards.id` [CASCADE]
- **pos_handoffs**: `booking_id`→`bookings.id` [CASCADE], `branch`→`branches.slug` [RESTRICT], `customer_id`→`customers.id` [SET NULL], `handed_off_by`→`users.id` [SET NULL], `transaction_id`→`transactions.id` [SET NULL], `vehicle_id`→`vehicles.id` [SET NULL]
- **product_branch_stock**: `branch_slug`→`branches.slug` [CASCADE], `product_id`→`products.id` [RESTRICT]
- **product_stock_movements**: `branch_slug`→`branches.slug` [SET NULL], `product_id`→`products.id` [RESTRICT]
- **products**: `branch_slug`→`branches.slug` [SET NULL]
- **promo_voucher_redemptions**: `applied_by`→`staff_profiles.id` [SET NULL], `booking_id`→`bookings.id` [CASCADE], `customer_id`→`customers.id` [SET NULL], `voucher_id`→`promo_vouchers.id` [CASCADE]
- **promo_vouchers**: `created_by`→`staff_profiles.id` [SET NULL], `service_id`→`services.id` [SET NULL]
- **push_subscriptions**: `user_id`→`users.id` [CASCADE]
- **queue_assignments**: `assigned_by`→`users.id` [SET NULL], `booking_id`→`bookings.id` [CASCADE], `cancelled_by`→`users.id` [SET NULL], `staff_id`→`staff_profiles.id` [SET NULL]
- **queue_events**: `booking_id`→`bookings.id` [CASCADE], `branch`→`branches.slug` [RESTRICT], `changed_by`→`users.id` [SET NULL]
- **referral_credits**: `applied_booking_id`→`bookings.id` [SET NULL], `referrer_customer_id`→`customers.id` [RESTRICT], `source_booking_id`→`bookings.id` [RESTRICT]
- **restock_requests**: `product_id`→`products.id`
- **sale_line_items**: `product_id`→`products.id` [RESTRICT], `sale_id`→`sales.id` [CASCADE], `service_id`→`services.id` [RESTRICT]
- **sales**: `booking_id`→`bookings.id` [SET NULL], `branch`→`branches.slug`, `customer_id`→`customers.id` [SET NULL], `pos_handoff_id`→`pos_handoffs.id` [SET NULL]
- **service_reviews**: `booking_id`→`bookings.id` [SET NULL], `customer_id`→`customers.id` [SET NULL]
- **service_size_prices**: `service_id`→`services.id` [CASCADE]
- **services**: `parent_service_id`→`services.id` [SET NULL]
- **shift_close_reports**: `branch`→`branches.slug` [RESTRICT], `reviewed_by`→`users.id` [SET NULL], `submitted_by`→`users.id` [SET NULL]
- **sms_events**: `booking_id`→`bookings.id` [CASCADE], `customer_id`→`customers.id` [SET NULL], `vehicle_id`→`vehicles.id` [SET NULL]
- **staff_attendance**: `branch_slug`→`branches.slug`, `marked_by`→`users.id` [SET NULL], `staff_id`→`staff_profiles.id` [CASCADE]
- **staff_branch_assignments**: `branch_slug`→`branches.slug` [CASCADE], `staff_id`→`staff_profiles.id` [CASCADE]
- **staff_pay_packages**: `branch`→`branches.slug` [RESTRICT], `staff_id`→`staff_profiles.id` [CASCADE]
- **staff_profiles**: `branch_slug`→`branches.slug`, `custom_role_key`→`role_definitions.role_key` [SET NULL], `reports_to`→`staff_profiles.id` [SET NULL]
- **staff_role_overrides**: `branch_slug`→`branches.slug` [CASCADE], `created_by`→`staff_profiles.id` [SET NULL], `staff_id`→`staff_profiles.id` [CASCADE]
- **tint_finder_leads**: `branch`→`branches.slug`
- **transactions**: `booking_id`→`bookings.id` [RESTRICT], `customer_id`→`customers.id` [RESTRICT], `pos_handoff_id`→`pos_handoffs.id` [SET NULL], `recorded_by`→`customers.id` [RESTRICT], `vehicle_id`→`vehicles.id` [SET NULL]
- **user_notifications**: `user_id`→`users.id` [CASCADE]
- **vehicle_maintenance_schedules**: `booking_id`→`bookings.id` [SET NULL], `customer_id`→`customers.id` [SET NULL], `vehicle_id`→`vehicles.id` [SET NULL]
- **vehicles**: `customer_id`→`customers.id` [SET NULL], `first_branch`→`branches.slug` [RESTRICT], `last_branch`→`branches.slug` [RESTRICT]

## Hub money & daily-sheet join path

`bookings` → `pos_handoffs` → `sales` (`subtotal_minor = total_minor + discount_minor` synced via `complete_pos_sale_impl`) → `sale_line_items`; active close-of-day path aggregates paid POS + day expenses into `daily_sheets` / `daily_sheet_lines` → posted `expenses` (`daily_sheet_line_id`).
