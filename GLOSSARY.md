# Glossary

Shared words for the staff system. Architecture reviews and code use these names. Add a term when a module is named after a concept that is not here yet.

## Shop

| Term | Meaning | In the code |
|---|---|---|
| Ticket | One service on one car in the queue (wash, detail, add-on). | a `bookings` row |
| Visit | All tickets for one car on one trip, paid together. | bookings sharing `visit_group_id` |
| Send to payment | The Team Lead hands a finished visit to the counter. | `send_queue_ticket_to_payment` RPC, status `for_payment` |
| Handoff | The counter's copy of a visit waiting to be charged. | a `pos_handoffs` row |
| Sale | A charge at the counter: paid, refunded or voided. | a `sales` row, created by `complete_pos_sale` |
| Daily Sheet | One branch's close for one business day: sales, cash counted, expenses, pay. Submitted by the branch, reviewed by finance. | `daily_sheets`, server totals in `daily_sheet_server_totals` |
| Owner | The shop owner (role `BossMich`, Super Admin). | `isSuperAdmin(profile)` |
| ASA | Assistant Super Admin: owner-level staff whose rights come from grants. | role `assistant_super_admin` |
| Grant | One right switched on for an ASA (`finance_write`, `content`, `pos`, …). Rights come from role and grants, never from a name (D-056). | `permission_grants`, `asa_has_grant()` |
| Assistant owner | What the shop calls an ASA (Lucy, Robert …). Since 28 Dec an assistant owner with an area's grant has the Owner's access there; the Owner sees all of it in the audit log (D-100). | role `assistant_super_admin` |
| Owner-level | The Owner, or an assistant owner holding the grant for that area. The one check screens and server use for Owner powers. | `isOwnerLevel(profile, grant)` · SQL `is_super_admin() or asa_has_grant(…)` |
| Void | Taking a paid sale back out of the books: stock, points, stamps and vouchers back, the car back to For payment. A Branch Admin asks with a reason; the Owner or an assistant owner with `finance_write` approves. Not after Finance accepts the day (D-036). | `sale_void_requests`, `request_sale_void`, `decide_sale_void`, `apply_sale_void` |

## Code

| Term | Meaning | In the code |
|---|---|---|
| Write module | The one way screens save an update or delete: reads the changed rows back and turns "0 rows" (row-level security hid the row) into "Nothing was saved". | `src/lib/checkedWrite.js` |
| Ratchet test | A test that records how many old-style call sites are left per file and fails if any file gains one; the count may only go down. | `tests/writeModuleRatchet.test.js` |
| Live proof | A check on the production database that changes something through the app's own rules and then reverses it exactly. | `scripts/qa/prove-*.mjs` |
