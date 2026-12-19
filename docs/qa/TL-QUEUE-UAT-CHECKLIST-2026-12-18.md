# Team Lead Queue UAT Checklist — 2026-12-18

## Local changes ready for owner UAT

- [x] Keep vehicle intake to three guided steps: Vehicle → Services & price → Review & create.
- [x] State clearly that selecting multiple services creates one queue ticket, with the price calculated from all selected services and packages.
- [x] Keep optional vehicle year out of Team Lead intake; capture plate, make/model, color, and car size.
- [x] Give the already handed-off `For payment` state an explicit end-of-Team-Lead message: Branch Admin or Super Admin completes checkout in POS; no more TL queue action is needed.
- [x] Keep the queue in simple status-grouped cards with a FIFO “NEXT” waiting car.
- [x] Put everyday work in a two-step **Work / Details** flow. Work shows the current state, crew selection, and the next permitted action; optional notes and less common controls stay in Details.
- [x] Keep the same Team Lead flow in the queue modal and the full ticket page.
- [x] Keep the Work screen focused on one decision at a time: when required crew is missing or being changed, show only the crew step; reveal the next status action after crew is saved.
- [x] Show already assigned crew as a compact summary with one **Change crew** action instead of keeping the full crew picker open.
- [x] Keep optional price changes under **Ticket info** and Redo/Cancel collapsed under **More actions**.
- [x] Remove the duplicate Redo restart choice; restarting a redo ticket now offers one **Assign crew and restart service** action for crew-required work.
- [x] Hide rare status corrections behind a collapsed advanced action in Ticket info, with a plain-language explanation.
- [x] For a waiting wash car, require selecting a clocked-in crew member before enabling **Assign crew and start service**. One primary action assigns the crew and starts service.
- [x] If an active wash ticket has no crew, explain the issue in plain language, show the crew picker, and prevent moving the ticket forward until a crew is saved.
- [x] Use clear action names such as **Move to final check**, **Restart service**, and **Send to payment**.
- [x] Hide rare admin overrides from the Team Lead Work screen while keeping them under Details.
- [x] Keep detailing/PPF crew exemptions aligned with the existing queue rule.
- [x] Keep POS handoff available only through the Team Lead’s final-check action path.
- [x] Preserve redo and return-to-floor behavior.
- [x] Use a full-width, single-column ticket editor on narrow screens and keep the main queue actions touch-sized.
- [x] Capture the mobile, tablet, and desktop queue plus both crew recovery/start journeys using synthetic browser responses.
- [x] Validate 10 viewport sizes, including mobile landscape: no horizontal overflow and no touch targets below 44 px.
- [x] Assert in the local journey fixture that the next step stays hidden until required crew is saved, an assigned crew is summarized with a change option, changing crew pauses the next step, price changes are only in Ticket info, less common actions start collapsed, waiting cars require crew selection, start enables after selection, and the full ticket page keeps the same flow.
- [x] Capture synthetic mobile screenshots for vehicle details, multi-service selection, review, waiting/crew assignment, in-progress, final check, and the for-payment POS handoff state.
- [x] Simulate Create Queue Ticket with intercepted API responses: two service lines share one visit group and preserve their ₱250 + ₱350 prices under the ₱600 visit total.
- [x] Recheck 10 viewports after the final UI changes: no horizontal overflow and no touch targets below 44 px.
- [x] Scoped queue/status/pricing tests pass (53/53); production build passes.
- [x] Pre-push regression recheck: full unit suite 3,015/3,015; lint, repository contract checks, production build, browser suite 41/41, and Archify validation pass.
- [x] Re-run the mobile journey capture and responsive matrix after the final UI updates: full intake-to-POS handoff captured; 10 viewports have no overflow or undersized touch targets.

## Manual UAT still required

- [ ] Ask a Team Lead who uses the queue daily to complete the normal flow on a phone without coaching; record any confusing labels or missed actions. The automated fixture cannot establish that the interface is intuitive to real staff.
- [ ] Confirm each visit appears once when a customer has multiple services.
- [ ] In owner UAT, create a visit with two services/packages; confirm the queue shows one car/ticket, the displayed visit total matches the selected lines, and crew can start the visit.
- [ ] Open an in-progress ticket with no crew; confirm only the crew step appears, save a clocked-in person, then verify the final-check action appears.
- [ ] Assign crew to a waiting wash, start service, and verify the ticket moves through In Progress → Final Check.
- [ ] From Final Check, send the car to payment; confirm its queue status changes to For Payment, the Team Lead sees that their queue work is complete, and the Branch Admin can find the same visit in POS.
- [ ] Complete payment in POS and confirm all service lines in the visit become Completed together.
- [ ] Confirm the exception paths: Redo returns to work with one crew-and-restart action; Cancel asks for a reason and does not hard-delete the visit.
- [ ] Confirm failed QA creates a Redo ticket and that the Team Lead can restart it with the crew picker.
- [ ] Confirm only a ticket sent by the Team Lead from Final Check appears in POS; waiting and unassigned tickets must stay out of POS.
- [ ] Repeat the viewport review in owner UAT with the real branch, staff, and device/browser combinations.

## Environment note

This revision remains local and is not deployed. Supabase has no UAT branch; the only branch is production `main`. The previously authorized temporary branch request was refused because development branches require the Supabase Pro plan. No production tickets or database rows were used for these checks. Queue journey screenshots use synthetic local responses and do not prove live Supabase transactions.

## Pre-push verification — 2026-12-19

| Area | Result | Scope |
| --- | --- | --- |
| Frontend build | Pass | Vite production build, PWA output, and 60 prerendered SEO route shells |
| Unit/regression suite | Pass, 3,015/3,015 | Includes queue transitions, POS handoff/add-ons, role permissions, migration contract, points, and vouchers |
| Browser suite | Pass, 41/41 | Existing built-preview browser coverage; it does not submit a live ticket or payment |
| Lint and repo checks | Pass | ESLint and `npm run check` planning, customer portal, settings auth, customer regression, and live-queue contracts |
| Responsive queue review | Pass, 10/10 viewports | No horizontal overflow; no touch target below 44 px |
| Architecture validation | Pass | `npm run archify:check`; 12 architecture specs validate |
| Database/live workflow | Owner UAT remains open | SQL migration contract is covered by tests; no live Supabase ticket, service add-on, payment, points claim, or voucher use was performed in this pre-push pass |

## Screenshot evidence

- `e2e-evidence/team-lead-queue-2026-12-18/` contains viewport captures, the crew assignment/recovery, crew reassignment, Ticket info, full ticket page captures, and `responsive-report.json`.
- `e2e-evidence/team-lead-full-journey-2026-12-18/` contains the mobile intake and status-state captures with a step report. Create is exercised with intercepted mock writes; no live Supabase data is read or changed.
- `.archify/workflow-queue-20261218-193000/visual-final/` contains the validated end-to-end queue-flow diagram and visual-check screenshots.
- The generated screenshots show the proposed Team Lead flow and responsive layout. Compare them with the existing queue reference during manual UAT and confirm that the real Team Leads find the revised flow quicker to use.
