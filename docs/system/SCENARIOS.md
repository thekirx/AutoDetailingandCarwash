# Every scenario, and what proves it

The one list of what Hakum Auto Care must do, for whom, and the test that proves it. Read with [FLOWS.md](FLOWS.md) (the shop day in order), [ROUTES.md](ROUTES.md) (who may open which screen), [DEFECTS.md](DEFECTS.md) (what was found) and [TESTING.md](TESTING.md) (how to run and fix).

`tests/scenarioCatalog.test.js` keeps this page honest: every file named here must exist, every scenario marked `covered` must name a test, and every ticket status and `/api` entry point in the code must be listed. Adding a status, an API or a flow without a row here fails `npm test`.

**State** — `covered`: a test proves it on every run · `partial`: proven in part (named) · `gap`: no test yet · `owner`: waits on an owner decision (DEFECTS id) · `manual`: needs a person or a real device (DEVICE-CHECK.md) · `blocked`: waits on a download or key you must approve.

**Where proven** — `unit` = `tests/*.test.js` (`npm test`, seconds) · `mock` = `e2e/mock/whole-system.spec.js` (scripted backend, all six device sizes, `npm run e2e:mock`) · `matrix` = `e2e/matrix/*.spec.js` (generated: every role × branch × screen × device; mock or live) · `live` = `e2e/live/*.spec.js` (the real system, tagged writes, reversed through the app).

Latest runs, 26 Dec 2026: unit 3,441, 0 fail (1 known to-do: D-055) · live page walk + tab walk on the Vercel link, every role and branch, no buttons pressed: 616 passed, 1 failed (D-088, public page, parked), 0 RLS / 401 / 403 / 5xx. Before that, 24 Dec: unit 3,331 pass · mock 1,950 / 1,950 (150 skipped by design) · live daily operation 5 / 5, live maintenance visit 3 / 3, live paid visit: the ₱250 sale run passed every step it reached (its read-back had a helper bug, fixed), then the re-check run 4 passed / 3 skipped by design (no second sale); all BusyBee texts to the owner's number sent · live matrix 3,202 / 3,202 (27 accounts, 4 branches, 6 devices) · live daily operation 5 / 5 (Bacoor, Batangas).

Finance in depth (every tab, who sees it, where each number comes from): [FINANCE.md](FINANCE.md).

## Ticket statuses

| Status | Meaning | Reached by | Leaves to |
|---|---|---|---|
| `pending` | online booking request, not yet at a branch | customer books | `confirmed`, `waiting`, `cancelled` |
| `confirmed` | booking assigned to a branch | Branch Admin / Owner on the detailing board | `waiting`, `in_progress` (detailing only), `cancelled` |
| `waiting` | car is at the shop, in the queue | Team Lead intake, maintenance **Arrive**, booking check-in | `in_progress`, `cancelled`, `no_show` (detailing board only) |
| `in_progress` | crew washing / working | **Assign crew and start service** (clocked-in crew only) | `final_checking`, `redo` (detailing), `cancelled` |
| `final_checking` | Team Lead quality check | **Move to final check** | `for_payment` (only via the POS hand-off), `redo` (Mark redo), `cancelled` |
| `redo` | failed the check, back to the crew | **Mark redo** | `in_progress`, `final_checking`, `cancelled` |
| `for_payment` | waiting at POS | **Send to payment** (Team Lead, D-031) | `completed` (only a paid POS sale), back to queue (POS **Return to Queue**), `cancelled` (Super Admin) |
| `for_releasing` | retired lane; old rows only | — | `cancelled`, or to POS |
| `completed` | paid | `complete_pos_sale` | nothing (locked; Super Admin may correct) |
| `cancelled` | stopped with a reason, never deleted | any open status | nothing (locked) |
| `no_show` | booked customer never came | detailing board | nothing |

The wash-bay queue (`src/queue/queueLogic.js`) is stricter than the detailing board (`src/lib/detailingBoardStatuses.js`): it has no `no_show`, and `confirmed` must pass through `waiting`. The server applies the detailing-board ladder plus the payment rules (`server/bookingStatusTransitions.mjs`). All 121 status pairs are pinned in `tests/statusTransitionModel.test.js`.

## A. Signing in and access

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| A01 | Staff sign in and land on their home | every staff role, 4 branches | role home opens, no errors | `e2e/live/accounts.spec.js` · `tests/demoLoginQaKey.test.js` | covered |
| A02 | Every operations screen allows exactly the roles it should | 27 accounts × 113 routes | allowed → screen; refused → "not allowed" page | `e2e/matrix/route-access.spec.js` · `tests/routeGateMatchesPage.test.js` · `tests/rbacMatrix.test.js` | covered |
| A03 | Every screen renders for every role on 6 sizes with 0 RLS, CORS, 5xx or console errors | all | clean page, no overflow | `e2e/matrix/page-walk.spec.js` | covered |
| A04 | Customer signs in by phone code | customer | one canonical login per PH mobile | `tests/customerAuth.test.js` (the code itself is typed by a person) | manual (needs the owner's phone to receive the code) |
| A05 | New phone signs up; a CRM walk-in claims a login on the same record | customer | one account, no duplicate | `tests/customerAccountLifecycle.test.js` · `tests/provisionIdentity.test.js` | covered |
| A06 | Set or reset a password | staff, customer | setup forces a new password; reset does not | `tests/passwordReset.test.js` | covered |
| A07 | QA sign-in is refused on hakumautocare.com and needs a key on Vercel | — | 404 on .com, key on *.vercel.app | `tests/demoLoginQaKey.test.js` · `tests/demoSignInNoBundleLeak.test.js` | covered |
| A08 | A guest opening a customer page is asked to sign in | guest | sign-in page | `e2e/mock/whole-system.spec.js` | covered |
| A09 | A coming-soon branch (Dasmariñas, Imus) works for staff, not for customer booking | staff, customer | staff screens open; booking refused | `tests/futureBranchReady.test.js` · `e2e/matrix/route-access.spec.js` | covered |
| A10 | Sign out ends the session everywhere it is kept | all | back to sign-in | `tests/authSignOutContract.test.js` | covered |
| A11 | Each of the 11 staff roles has its own home, sidebar and written guide | all staff roles | role lands on its locked home; every sidebar entry is documented in that role's guide; no role guide advertises a retired feature | `tests/rolePersonaCoverage.test.js` · `tests/roleGuideParity.test.js` · `tests/sidebarAllRolesCompleteness.test.js` | covered |
| A12 | The Owner gives an Assistant Super Admin or General Admin extra permissions (grants) | Owner | every grant key listed once; unknown keys dropped; presets; the grant opens exactly the pages it names | `tests/assistantGrantsEditor.test.js` · `tests/internalRoles.test.js` | covered |
| A13 | A refused screen shows "not allowed" without a sign-in loop; a deep link survives sign-in | all | access-denied and sign-in pages never bounce; query kept; a link the role cannot open is ignored | `tests/authRedirect.test.js` · `e2e/matrix/route-access.spec.js` | covered |
| A14 | Setting a password says what really went wrong | customer, staff | an expired link points back to the email; "same as old password" is not called a wrong password; a network error says so | `tests/passwordUpdateErrorHonesty.test.js` | covered |
| A15 | Customer sign-up wizard | customer | terms must be accepted; birthday perk explained; a Team Lead can finish their own setup from sign-in | `tests/signupTerms.test.js` | covered |
| A16 | The installed app opens the app; a phone browser keeps the website; offline falls back | customer, staff | home-screen launch goes to the customer or staff app; the shell checks for a new version before the offline copy | `tests/appShell.test.js` · `tests/prodShellContract.test.js` · `tests/pwaUpdatesAndNotifications.test.js` | covered |

## B. A car through the queue (Team Lead)

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| B01 | Add a car of an existing customer | Team Lead | one `waiting` ticket on that customer, right branch and price, 1 SMS, the TV shows it | `e2e/live/daily-operation.spec.js` (car linked in CRM) · mock: `finds a car the customer added in their garage` | covered |
| B19 | Add a car seen for the first time (walk-in, no contact) | Team Lead | the car is saved with no owner and one `waiting` ticket; the Branch Admin saves the customer at POS | `e2e/mock/whole-system.spec.js` (`creates one queue ticket after vehicle, service, and review steps`) | covered |
| B20 | A car the customer added in My garage is found by plate at intake | Team Lead | "Existing customer found"; no second car; the ticket is saved on that customer and car | `e2e/mock/whole-system.spec.js` (`finds a car the customer added in their garage`) | covered |
| B02 | Missing vehicle details | Team Lead | sent back to the step, no ticket | `e2e/mock/whole-system.spec.js` | covered |
| B03 | Same plate already open today at this branch | Team Lead | warned, no second ticket | `tests/queueDuplicatePlate.test.js` | covered |
| B04 | Daily queue number per branch | — | numbers restart daily, visits share one | `tests/queueNumberAllocator.test.js` | covered |
| B05 | The customer-message service never answers | Team Lead | the screen moves on within seconds (D-042) | `e2e/mock/whole-system.spec.js` · `tests/webPushTimeout.test.js` | covered |
| B06 | The new ticket opens from its link (`?open=`) | Team Lead | ticket window opens (D-044) | `e2e/mock/whole-system.spec.js` | covered |
| B07 | Start work needs clocked-in crew | Team Lead | blocked until crew is ticked | `e2e/mock/whole-system.spec.js` | covered |
| B08 | Washing → final check → send to payment | Team Lead | `in_progress` → `final_checking` → `for_payment` | `e2e/mock/whole-system.spec.js` · `tests/queuePaymentHandoff.test.js` | covered |
| B09 | Failed check: Mark redo, then back to washing and final check | Team Lead | `redo` → `in_progress` → `final_checking`, no message to the customer | `tests/teamLeadStatusScenarios.test.js` · `e2e/mock/whole-system.spec.js` | covered |
| B10 | Cancel with a reason from any open status | Team Lead | `cancelled` + reason, nothing deleted, no customer message (D-037) | `e2e/live/daily-operation.spec.js` · `tests/statusTransitionModel.test.js` | covered |
| B11 | Illegal jumps (waiting → completed, a bare `for_payment`) | anyone, incl. the API | refused | `tests/statusTransitionModel.test.js` · `tests/bookingStatusTransitions.test.js` | covered |
| B12 | A paid or cancelled ticket is locked | all but Super Admin | no edits, in the app and the database | `tests/finishedTicketLock.test.js` | covered |
| B13 | In-progress ticket without saved crew | Team Lead | must save crew before the next action | `e2e/mock/whole-system.spec.js` | covered |
| B14 | Booked customer never came | Branch Admin (detailing board) | `no_show` | `tests/bookingStatusTransitions.test.js` | covered |
| B15 | Shop TV and the customer queue page | public | TV lists cars; a phone on the TV link gets the customer queue | `e2e/matrix/tv-board.spec.js` · `e2e/mock/whole-system.spec.js` · `e2e/live/daily-operation.spec.js` | covered |
| B16 | Two people change the same board at once | Team Lead, Branch Admin | no lost update, live refresh coalesced | `tests/concurrencyGuards.test.js` · `tests/opsConcurrency.test.js` | covered |
| B17 | Crew open a ticket by its address | Crew | refused (D-050) | `tests/routeGateMatchesPage.test.js` · `e2e/mock/whole-system.spec.js` | covered |
| B18 | Real washing, final check and send-to-payment at a branch | Team Lead | as B08, live: assigned crew, server times in order | `e2e/live/full-visit.spec.js` (24 Dec, Bacoor, owner's test car) | covered |
| B21 | Crew left on an earlier day's unfinished ticket | Team Lead | can still be given today's car; crew on today's open ticket cannot (D-063) | `tests/crewBusyToday.test.js` · `e2e/mock/whole-system.spec.js` | covered |
| B22 | The device clock is ahead of the server | Team Lead | Send to payment still works; start time is the server's (D-064) | `tests/queueStatusPatch.test.js` · `e2e/live/full-visit.spec.js` | covered |
| B23 | A booking is confirmed and given a branch on the detailing board | Branch Admin, Customer Rep, Operations Lead, Owner | Assign to branch opens for confirmed moves; the booking-status API accepts the branch change for these roles only | `tests/bookingAssignBranch.test.js` · `tests/bookingStatusTransitions.test.js` | covered |
| B24 | A Detailer works bookings only at their own branch and never sends to payment | Detailer | allowed inside own branch; refused outside it or with no branch; send to payment is the Team Lead's | `tests/bookingStatusRoles.test.js` | covered |
| B25 | Booking calendar and smart search | Branch Admin, Customer Rep | the calendar keeps the chosen date and view; search finds bookings, customers and plates within the role's branches | `tests/bookingCalendarControlled.test.js` · `tests/bookingSmartSearch.test.js` · `tests/smartSearchRbac.test.js` | covered |

## C. Payment (Branch Admin, POS)

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| C01 | Open the waiting-to-pay ticket, look at Today, come back without selling | Branch Admin | no sale started | `e2e/mock/whole-system.spec.js` | covered |
| C02 | Add a service and a package to the same ticket | Branch Admin | one ticket, both lines | `e2e/mock/whole-system.spec.js` · `tests/posCombinedCheckout.test.js` | covered |
| C03 | Cash sale, cash received validated | Branch Admin | sale paid, ticket `completed`, customer told | `e2e/mock/whole-system.spec.js` · `tests/posSale.test.js` | covered |
| C04 | GCash and split payments | Branch Admin | each part in its own bucket; unknown methods never counted as cash | `tests/paymentMethodBucketing.test.js` · `tests/dailySheetCashBucketParity.test.js` | covered |
| C05 | Voucher or promo code | Branch Admin, customer | right discount, window and service checked | `tests/promoVoucher.test.js` | covered |
| C06 | Sell only for own branch | Branch Admin | other branch refused | `tests/posBranchScope.test.js` · `tests/queuePaymentHandoff.test.js` | covered |
| C07 | Return a ticket from POS to the queue | Branch Admin | back on the board, lines kept in sync | `tests/posModifySync.test.js` · `tests/bookingStatusTransitions.test.js` | covered |
| C08 | Hand-off makes a transaction POS can settle | — | settleable status | `tests/transactionsSettlement.test.js` | covered |
| C09 | Payment announcement to the floor | Branch Admin | team sees the paid car | `tests/paymentAnnouncement.test.js` | covered |
| C10 | Void a wrong sale | Branch Admin asks, Owner or assistant owner approves | reason required; refused after Finance accepts the day; stock, points, stamps, vouchers back; car back to For payment; audited | `e2e/mock/sale-void.spec.js` · `tests/saleVoid.test.js` · `scripts/qa/prove-sale-void.mjs` (live, rolled back) · `e2e/live/full-visit.spec.js` (live 28 Dec, E2E-202612281127: asked with a reason, Owner approved, sale voided, stamp back, car back at For payment, approvers belled) | covered |
| C11 | Real cash sale at POS | Branch Admin | one paid sale, lines add up, hand-off closed, visit complete, one stamp, "done" text | `e2e/live/full-visit.spec.js` (₱250, Bacoor, 24 Dec; re-runs only re-check, never sell again) | covered |
| C12 | The POS menu: wash services and packages on the bay, detailing apart, flat or by-size prices | Branch Admin | right tab per item; a flat price needs no size table | `tests/posCatalogTabs.test.js` · `tests/visitPricingAndScope.test.js` | covered |
| C13 | POS Today: cars waiting to pay, how long, today's takings; Settings tab only for allowed roles | Branch Admin, Owner | totals and waiting times right; no Settings tab for others | `tests/posInsights.test.js` | covered |
| C14 | Points-shop pickup handed over at the counter | Branch Admin | the pickup code is accepted with or without `HK-`, spaces or a dash; wrong claim, branch, status or an expired hold refused | `tests/pointsShop.test.js` · `tests/pointsShopServer.test.js` | covered |
| C15 | Change a ticket's service or price at the POS (Modify) | Owner, assistant owner with the grant | the form opens on the assigned service and its price; Cancel saves nothing; Save writes the new price to that booking line | `e2e/mock/whole-system.spec.js` (Owner POS ticket Modify, desktop and phone; broken on purpose once, 1 Jan) · `tests/visibleFixes.test.js` · `tests/posModifySync.test.js` | covered |

## D. End of day and finance

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| D01 | Daily Sheet adds up the day to the peso | Branch Admin | net, cash left, GCash left, profit | `e2e/mock/whole-system.spec.js` · `tests/dailySheet.test.js` · `tests/sheetFormulas.test.js` | covered |
| D02 | Submit only a draft or returned sheet; locked once submitted | Branch Admin | edits refused after submit | `tests/dailySheetApprovalLadder.test.js` | covered |
| D03 | Owner approves or returns; ASA cannot approve their own; Branch Admin has no review inbox | Owner, ASA, Branch Admin | as stated | `e2e/mock/whole-system.spec.js` · `tests/dailySheetReturnedAndRoles.test.js` | covered |
| D04 | Approving posts paid expenses once | Owner | no double expense | `tests/sheetPostedExpenseProtection.test.js` | covered |
| D05 | Finance Home, Sales, Reports, Profit and loss, Daily sheets agree | Owner, ASA | same day, same peso | `e2e/mock/whole-system.spec.js` · `tests/financeBooks.test.js` | covered |
| D06 | Investor sees own branch, read-only | Investor | no writes, no other branch | `tests/investorBoundaryFreshness.test.js` · `tests/authzMoneyGates.test.js` | covered |
| D07 | Shift close: counted cash, over/short, advances collected | Branch Admin | right sums, negatives refused | `tests/shiftClose.test.js` | covered |
| D08 | Export sheets and finance | Owner | file matches the screen | `tests/financeExports.test.js` · `tests/dailySheetExports.test.js` | covered |
| D09 | A sheet left unsubmitted is flagged | Owner | shown as stranded | `tests/strandedSheetDetection.test.js` | covered |
| D10 | Live money check: before → sale → after → void → baseline | — | exact change on all tabs | `e2e/live/full-visit.spec.js` (31 Dec, live: ₱250 cash sale on the owner's test car, void asked by the Branch Admin and approved by the Owner, sale `voided`, ticket cancelled, no open ticket left) · `scripts/qa/prove-sale-void.mjs` (rolled-back proof of money, points, stock and audit) | covered |
| D11 | The written money rules are the rules the code runs | — | the drawer formula in MONEY-CONTRACT.md gives the same totals as the code on 300 generated days | `tests/moneyContractMatchesCode.test.js` | covered |
| D12 | Each role sees exactly the Finance tabs written in FINANCE.md, and each tab opens with its own title | Owner, ASA, Branch Admin, Ops Lead, Investor | no missing or extra tab; no silent fall-back to Home | `tests/moneyContractMatchesCode.test.js` · `e2e/matrix/tab-walk.spec.js` | covered |
| D13 | Every Finance amount is shown to the centavo, the same way on every tab | Owner | ₱32,102.50 on Sales and on Daily sheets, losses in brackets | `tests/financeMoneyFormat.test.js` | covered |
| D14 | The stored sheet gross matches the screen on a day with a refund | Owner | same gross | `tests/moneyContractMatchesCode.test.js`; live check after the D-055 migration: 38/38 refund-day sheets match | covered |
| D15 | Finance access comes only from role and grant, never from a person's name | Owner | an ASA named Robert without the grant gets no review | `tests/financeAccessByGrantOnly.test.js`; screen and database fixed 27 Dec (D-056); each person's rights checked signed in as them | covered |
| D16 | Finance totals show the shop's real trading, not sample history | Owner | 2026 figures built from real sales and expenses | not built: hiding the sample rows means changing the database views `daily_sales_summary` and the profit and loss views (Finance reads totals from them), which is a production schema change; needs the owner's yes (D-051) | owner |
| D17 | Daily Sheet history by week and month | Branch Admin, Owner | weeks start Monday, newest first, totals and status counts per period | `tests/dailySheetHistory.test.js` | covered |
| D18 | Daily Sheet pay rules (Settings → Daily sheet) | Owner | the rules the sheet suggests pay from are edited in one place and used by the sheet; a save sends one `compensation_settings` upsert with the new value, a refused save says so, a value over 100 % is refused by the form | `tests/payrollFullStack.test.js` · `tests/sheetFormulas.test.js` (rules used) · `e2e/mock/daily-sheet-rules.spec.js` (edit, save, refused save, out of range) · `e2e/matrix/tab-walk.spec.js` (page opens) | covered |
| D19 | Reports: branch compare and sales by service | Owner, ASA, Investor | figures match the bookings they come from | `tests/reportsAudit.test.js` | covered |
| D20 | KPI: wait-to-start time, service time, cars per crew | Owner, Branch Admin | averages only over stamped tickets, each ticket once | `tests/kpiPart8.test.js` | covered |

## E. Attendance

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| E01 | Clock in inside the branch geofence | Crew, Detailer, Team Lead | one attendance row with branch and location | `e2e/mock/whole-system.spec.js` | covered |
| E02 | Clock in 1.7 km away | Crew | refused with the distance, server never called | `e2e/mock/whole-system.spec.js` | covered |
| E03 | Faked location | Crew | plain blocked message | `e2e/mock/whole-system.spec.js` · `tests/attendanceGeo.test.js` | covered |
| E04 | Who may clock and who may override | Branch Admin, Team Lead | BA overrides; TL clocks, no override | `tests/attendanceSystem.test.js` | covered |
| E05 | Switch Employees → Attendance → Register | Branch Admin | no crash (D-049) | `e2e/matrix/page-walk.spec.js` · `tests/opsConcurrency.test.js` | covered |
| E06 | Clock in at Dasmariñas (Imus skipped by the owner on 30 Dec) | staff there | the branch's map pin is set (Dasmariñas 29 Dec; Imus has none and is out of scope). A refused fix 89 m away, another branch, typed or pasted coordinates and an automated browser are blocked and the Owner is told; a fix 7 m from the pin is accepted as source geo, and tapping twice keeps one row | `scripts/prove-clock-in.mjs` (live at Dasmariñas, always rolled back, 31 Dec: 12 of 12) · `tests/clockInProof.test.js` · committed and cleaned in `e2e/live/full-day.spec.js` (Batangas). Whether a real phone's GPS lands inside 20 m stays on the device check (G10) | covered |
| E07 | Branch Admin clocks a crew member in and out (Register → Override) | Branch Admin | saved as source `admin` with who marked it; marked absent clears the times | `e2e/live/full-visit.spec.js` | covered |
| E08 | Employees hub: Attendance, Register, Employee list, RBAC & roles, Settings in one place; head count on site | Owner, Branch Admin | the old Attendance and People links lead here; floor crew and office staff counted apart | `tests/employeesHub.test.js` · `tests/attendanceInsights.test.js` | covered |
| E09 | Owner sets one geofence radius and shift hours for every branch (Attendance settings) | Owner, ASA with the branches grant | the save changes every branch; 0 branches changed says "Nothing was saved" | `e2e/mock/network-attendance-settings.spec.js` · `scripts/qa/prove-branch-settings-write.mjs` (live, reversed) · `tests/branchAttendanceSettingsWrite.test.js` · `tests/attendanceSystem.test.js` | covered |

## F. Pay

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| F01 | Wash pool: 35 % of car-wash line totals shared by the crew on the car | — | discounts do not reduce it (D-028) | `tests/fullDaySimulation.test.js` | covered |
| F02 | Payslip: salary + incentive, semi-monthly periods | Owner, staff (own) | no tax taken | `tests/payslip.test.js` | covered |
| F03 | Payroll run: overlap and double pay refused | Owner | named errors | `tests/payrollFullStack.test.js` · `tests/payrollIntegrityFixes.test.js` | covered |
| F04 | Cash advance: request, approve, deduct, balance | staff, Owner | balance = given − paid back | `tests/cashAdvanceBalance.test.js` · `tests/myCashAdvances.test.js` | covered |
| F05 | Payroll in the browser: Owner sends a payslip, the employee receives and signs it | Owner, office staff | office staff listed, day crew not; ₱10,000 + ₱500 = ₱10,500 take-home; send_payslip gets the right person, branch, cut-off and amounts; employee marks it received, then signs | `e2e/mock/whole-system.spec.js` (desktop, iPhone) · `e2e/matrix/page-walk.spec.js` | covered |
| F08 | Today's Daily Sheet suggests the crew's pay from the real sale | Branch Admin | Crew One ₱87.50 = the app's own rules on the ₱250 sale (35% wash pool); opening the sheet saves nothing; marked absent → no pay line | `e2e/live/full-visit.spec.js` | covered |
| F06 | QA staff never in payroll, KPI or leaderboards | — | the 12 QA accounts (`qa.<role>.<branch>`) have no payroll line, payslip, Daily Sheet pay line, pay package or crew KPI row | `tests/qaFootprintProbe.test.js` · `scripts/probe-qa-footprint.mjs` (read-only, 31 Dec: 12 accounts, 0 rows in every money table) · part of `npm run ready` | covered |
| F07 | Day crew (crew, Team Lead, detailer) see their own daily pay | crew, TL, detailer (own) | My pay lists only their own salary lines from submitted (waiting) and approved (paid) sheets, newest first; draft and returned sheets and cash advances are left out; a changed amount shows the suggestion and the reason; requests stay short as history grows | `tests/myDayPay.test.js` · `tests/myDayPayAccess.test.js` · `tests/fullDaySimulation.test.js` (Day sim 5) · mock: `Day crew see their own pay` | covered |

## G. Telling the customer

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| G01 | Each status change: one SMS, one bell notice, one push attempt | customer | exactly once each | `tests/customerNotificationsFlow.test.js` · `tests/notifyBooking.test.js` · `e2e/live/daily-operation.spec.js` | covered |
| G02 | SMS wording: first name, the car, 20 rotating lines per status | customer | no walk-in labels | `tests/queueStatusSms.test.js` | covered |
| G03 | Staff told about a booking at their branch only | staff | Bacoor booking → Bacoor staff + global roles | `tests/notificationRecipients.test.js` | covered |
| G04 | Customer without a login (counter-created) | customer | SMS only; no bell, no push (D-045) | `e2e/live/daily-operation.spec.js` | covered |
| G05 | Customer muted SMS or app notices | customer | that channel skipped, said why | `tests/customerNotificationsFlow.test.js` · `tests/smsNotificationsToggle.test.js` | covered |
| G06 | A dead phone for push | — | gives up in seconds, never blocks (D-042) | `tests/webPushTimeout.test.js` | covered |
| G07 | Tapping a notice opens the right page, inside the app | customer, staff | right link | `tests/notificationTargetUrl.test.js` · `tests/notificationHrefContainment.test.js` · `tests/pushSwClick.test.js` · `e2e/mock/notification-click-redirects.spec.js` (customer, Team Lead, outside link) | covered |
| G08 | The bell shows unread messages | customer | count and list | `e2e/mock/whole-system.spec.js` | covered |
| G09 | No owner daily SMS, no inbound replies (SMS policy) | — | reminders and status only | `tests/busybeeReminderSms.test.js` · `tests/busybeeEgressMode.test.js` | covered |
| G10 | Push arrives on the iPhone home-screen app, Android, desktop | owner's devices | notice shown | `docs/system/DEVICE-CHECK.md` | manual |
| G11 | Tell the customer when a carwash ticket is cancelled | customer | not sent (D-037) | `e2e/live/status-notices.spec.js` (live 28 Dec: no text and no bell after a Team Lead cancel) | covered (decided 28 Dec, D-037: a walk-in is told in person at the counter, no text; online bookings keep their message) |
| G12 | A detailing booking is cancelled | customer | one SMS "Your <service> at <branch> was cancelled. Rebook anytime." (unlike carwash, G11) | `e2e/live/maintenance-visit.spec.js` | covered |
| G13 | Real status texts reach the owner's phone: queued, waiting, in progress, final check, cancelled | owner's number only | each `sent` by BusyBee, one per status | `e2e/live/daily-operation.spec.js` · `e2e/live/maintenance-visit.spec.js` | covered |
| G14 | One "done" text per paid visit | customer | BusyBee "done" sent once; an old rule also logs a never-sent Twilio row (D-066) | `e2e/live/full-visit.spec.js` · `tests/dropTwilioCompletionSms.test.js` (D-066 applied 27 Dec) | covered |
| G15 | Texts reach the customer's phone, not just the provider | customer | BrandTxt reports every text to the owner's number DELIVRD, but the owner saw none after 23 Nov; December reports are stamped the same second as sending, November ones were not (D-070) | `scripts/smoke-busybee.mjs` (one handset check sent 24 Dec 21:10) | owner |

## H. Scheduled jobs and reminders

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| H01 | Paid paint-protection service enrols the car | — | one maintenance schedule on the customer and car, due after the shop's interval (6 months by default); never twice; other services enrol nothing | `tests/maintenanceLifecycle.test.js` · `tests/paintMaintenance.test.js` | covered |
| H02 | Daily maintenance reminder | customer | in-app + push; marked reminded only if it reached them (D-040) | `tests/maintenanceReminderDelivery.test.js` · `tests/maintenanceRemindersCount.test.js` | covered |
| H03 | Maintenance reminder by SMS | customer | one text when the app notice and push reach no one; none if SMS is off or the customer opted out; reminded only if it went out (D-041) | `tests/maintenanceReminderDelivery.test.js` | covered (live after deploy) |
| H04 | **Arrive**: maintenance car at the shop | Team Lead, Branch Admin | one `waiting` ticket priced by size; refused if already on the board, outside the branch, or no phone / make-model | `tests/bookingFloorBoard.test.js` · `tests/maintenanceArrival.test.js` | covered |
| H05 | Booking reminder before the appointment | customer | sent once at the offset | `tests/detailingBookingNotices.test.js` · `tests/birthdayCron.test.js` | covered |
| H06 | Birthday greeting and birthday wash voucher | customer | once per year | `tests/birthdayCron.test.js` · `tests/birthdayVoucher.test.js` | covered |
| H07 | "Rate your visit" after the delay, within the window | customer | one notice | `tests/rateVisitReminders.test.js` · `tests/automationSweep.test.js` | covered |
| H08 | Jobs run only from the cron or with the cron secret | — | others refused | `tests/scheduledRun.test.js` · `tests/birthdayCron.test.js` | covered |
| H09 | Staff birthday greeting | staff | once | `tests/staffBirthdayGreetings.test.js` | covered |
| H11 | The whole loop: enrolled → reminded → Arrive → maintenance released | customer, Team Lead | one waiting ticket, the customer told once; on release the **same** schedule restarts (next due +6 months, coating date kept, ready for the next reminder) | `tests/maintenanceLifecycle.test.js` | covered |
| H12 | Live maintenance visit on the owner's car | Team Lead, Owner | Arrive on the screen → one waiting visit on the live maintenance service → in progress → final check → Owner cancels; one SMS each, no sale, schedule untouched | `e2e/live/maintenance-visit.spec.js` | covered |
| H13 | A Team Lead cancels a detailing booking | Team Lead | not possible on screen today (D-060) | — | covered (live 28 Dec, D-060: at their own branch, before payment, with a reason · `tests/teamLeadCancelDetailing.test.js`) |
| H14 | Which services enrol a car / restart its clock | — | two PPF packages do not enrol; the maintenance package does not restart (D-062) | — | covered (live 28 Dec, D-062: every PPF and paint ceramic package enrols; both maintenance visits restart the clock · `tests/paintMaintenanceCatalog.test.js`) |
| H10 | Run the reminder jobs on production by hand | — | **never in tests**: they text every due customer | — | manual |

## I. Customer app and public site

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| I01 | Every customer page opens when signed in | customer | no errors | `e2e/mock/whole-system.spec.js` | covered |
| I02 | Follow the car: queued, washing, payment, done | customer | right current step, what was paid | `e2e/mock/whole-system.spec.js` | covered |
| I03 | Book detailing: car, service, package, schedule, branch, voucher | customer, guest | review shows it all | `e2e/mock/whole-system.spec.js` · `tests/publicBookingWizard.test.js` | covered |
| I04 | Ask to reschedule before work starts | customer | allowed once, not after start | `tests/bookingReschedule.test.js` | covered |
| I05 | Points shop and birthday wash claim | customer | needs points, stock, branch | `e2e/mock/whole-system.spec.js` · `tests/pointsShop.test.js` | covered |
| I06 | Loyalty tiers and points | customer | tier from visits | `tests/loyaltyTiers.test.js` · `tests/loyaltyPoints.test.js` | covered |
| I07 | Referral | customer | offer and reward right | `tests/referralProgram.test.js` · `tests/referral.test.js` | covered |
| I08 | Garage and visit history | customer | own cars and visits only | `tests/customerGarage.test.js` · `tests/customerHistory.test.js` | covered |
| I09 | Install the app; app updates | customer | prompt and refresh | `tests/installApp.test.js` · `tests/pwaUpdatesAndNotifications.test.js` | covered |
| I10 | Inquiry, complaint and partnership forms | public | rate-limited, spam trap | `tests/publicInquiry.test.js` | covered |
| I11 | Public pages, blog, events, service pages render | public | no errors, every size | `e2e/mock/whole-system.spec.js` · `tests/publicServiceRoutes.test.js` | covered |
| I13 | Add in My garage a car the Team Lead saved with no owner | customer | it becomes their car (same row; the next intake finds them); what the TL typed is kept where they leave a field blank; another customer's plate is still refused (D-058) | `tests/garageAddVehicle.test.js` | covered |
| I14 | Earlier walk-in visits of a car claimed in My garage | customer | not credited to them: claiming a car changes only the vehicle row; earlier tickets, bookings and sales keep the customer they were saved with. Staff link a past visit at the counter (decided 31 Dec: a plate can belong to a previous owner) | `tests/garageClaimNoHistoryCredit.test.js` · `tests/vehicleTransferAndHistory.test.js` | covered |
| I12 | Invite counter customers to claim an account | customer | decided 28 Dec: no mass invite text (D-045); the claim is offered at the counter on the next visit | `tests/customerAccountLifecycle.test.js` (a counter customer activates at sign-in, no dead invite wall) · no mass text, decided 28 Dec (D-045) | covered |
| I15 | Customer events: upcoming and past, sign up through the event form | customer | the event's own form is linked ("Register now" → `/f/:slug`); submitting sends one `/api/public-inquiry` with that form's slug, the answers and the customer's session, then the thank-you screen; the old registration action answers 410 Gone | `tests/eventsOpsFormsEmbed.test.js` · `tests/formResultsStore.test.js` · `e2e/mock/event-signup.spec.js` (desktop and phone) · `e2e/matrix/tab-walk.spec.js` (Upcoming / Past) | covered |
| I16 | My vouchers: promo and birthday vouchers, used once, in their window | customer | right discount and window; birthday voucher once a year | `tests/promoVoucher.test.js` · `tests/birthdayVoucher.test.js` | covered |
| I17 | A referral link (`/r/<code>`) is remembered until sign-up | guest, customer | the code is kept for sign-up even if storage fails; the database flag decides if it is valid | `tests/referral.test.js` | covered |
| I18 | A public form (`/f/<slug>`) is filled in and lands in Form results | public, staff | detailing services and open branches resolved; staff entries saved as source staff | `tests/publicOpsForm.test.js` · `tests/formResultsBoard.test.js` | covered |
| I19 | The chat helper shows on the public site and customer app, never on staff screens or the TV | public, customer | right pages only; Taglish and typos understood; menu and promo shown | `tests/hakumChatbot.test.js` | covered |
| I20 | Tint finder suggests a tint from the customer's answers | public, customer | rear never lighter than front; privacy gets a tinted rear; every reason matches the suggestion | `tests/tintFinder.test.js` · `tests/tintFinderApi.test.js` | covered |

## J. Running the business (Owner, admins)

| ID | Scenario | Who | Expected | Proven by | State |
|---|---|---|---|---|---|
| J01 | Owner adds staff through Employees → Add staff | Owner | account works at once | `e2e/live/account-creation.spec.js` · `tests/provisionIdentity.test.js` | covered |
| J02 | Branch Admin adds staff only for their own branch | Branch Admin | other branch refused (403) | `tests/multiBranchAndPolish20261208.test.js` | covered |
| J03 | What each role may see and change | all | per role | `tests/staffScope.test.js` · `tests/teamLeadScope.test.js` · `tests/asaScope.test.js` · `tests/marketingScope.test.js` | covered |
| J04 | CRM: find a customer, add a car | Owner, Customer Rep | car linked | `e2e/live/daily-operation.spec.js` · `tests/customerAdminCrud.test.js` | covered |
| J05 | Move a car to another customer | Owner | history kept | `tests/vehicleTransferAndHistory.test.js` | covered |
| J06 | Inventory stock per branch | Branch Admin, Owner | leftover becomes stock | `tests/inventoryBranchStock.test.js` · `tests/inventoryCrudLock.test.js` | covered |
| J07 | Team Planner tasks and proof | Owner, Team Lead | right lane, proof needed | `tests/plannerTasks.test.js` · `tests/plannerProofTransitions.test.js` | covered |
| J08 | Ops forms and results | Owner | fields and kinds | `tests/opsForms.test.js` · `tests/formResultsBoard.test.js` | covered |
| J09 | Blog, events and homepage content | Marketing, Owner | only allowed roles edit | `tests/publicContentRls.test.js` · `tests/contentBlocks.test.js` | covered |
| J10 | Broadcast a notice to customers | Owner, Marketing | right audience | `tests/broadcastAudienceScope.test.js` | covered |
| J11 | Data Center export reminders | Owner | overdue flagged | `tests/dataCenter.test.js` | covered |
| J12 | Every admin action is in the audit log with actor, branch and time | Owner | POS sale, ticket move-back, ticket cancel, attendance override each write one row with who, role, branch and reason (cancel and attendance were missing, D-074) | `e2e/live/audit-trail.spec.js` · `e2e/mock/whole-system.spec.js` · live read-back of 24 Dec (1 sale, 6 overrides) | covered |
| J13 | Clean the old seed / test tickets off the real board | Owner, Team Lead | cancelled through the app with a reason, nobody texted (D-046, D-063) | `e2e/live/old-ticket-cleanup.spec.js` (14 of 16 on 24 Dec; NIK3577 left: its customer would be texted) | covered (28 Dec check: only NIK3577 left, kept by the owner's rule) |
| J14 | The Owner's ticket window, Actions step | Owner | Mark as redo / Cancel ticket visible and clickable (D-068) | `e2e/mock/whole-system.spec.js` | covered |
| J15 | Clear a redo ticket with nobody clocked in | Team Lead | not possible on screen today (D-067) | — | covered (live 28 Dec, D-067: More actions → Cancel ticket, with a reason · `tests/redoTicketCancel.test.js`) |
| J16 | Branches: add or edit a branch, opening hours, coming-soon, archived hidden | Owner | hours rejected if closing before opening; open-now in Manila time; archived hidden by default; edits in a dialog | `tests/branchListFilter.test.js` · `tests/branchOperatingHours.test.js` · `tests/futureBranchReady.test.js` | covered |
| J17 | Catalogue: services and detailing, merch and sellables, car makes and models | Owner | POS sells merch and the coffee menu, hides materials; car makes edited in a dialog | `tests/inventoryCatalog.test.js` · `tests/vehicleCatalog.test.js` · `tests/carsCatalogModal.test.js` · `tests/servicePricing.test.js` | covered |
| J18 | Sunday recon and restock | Branch Admin, Owner, ASA | leftover becomes stock and usage = previous − leftover; a restock is a count with no expense, reviewed by the Owner or ASA | `tests/inventoryBranchStock.test.js` · `tests/inventoryCatalog.test.js` | covered |
| J19 | Rewards set-up: membership tiers, vouchers, sellables for points, referral bonuses | Owner, Marketing | 4 tiers from total visits; points table kept; rewards kept off the landing page | `tests/rewardsCatalog.test.js` · `tests/referralProgram.test.js` · `tests/pointsShop.test.js` | covered |
| J20 | CRM smart groups and insights by day | Owner, Customer Rep, Marketing | visited / new / lapsed / never groups and custom ranges; best weekday by average revenue, never past today | `tests/crmSmartGroups.test.js` · `tests/crmInsightsDays.test.js` | covered |
| J21 | CRM inquiries inbox and customer notes | Owner, Customer Rep | inquiries and notes show on the customer; notes shared across branches; "Mark contacted" sends one status update for that inquiry; a refused save, or one row-level security filters to 0 rows, says nothing was saved (D-096) | `tests/customerAdminCrud.test.js` · `tests/hospitalityOps.test.js` · `tests/multiBranchCustomerNotes.test.js` · `e2e/mock/inquiry-answer.spec.js` · `e2e/matrix/tab-walk.spec.js` (Inquiries tab) | covered |
| J22 | Notification settings, reminder timing and message templates | Owner | SMS kept to 160 GSM-7 characters (opt-in 306); push title ≤ 65 and body ≤ 200; an edited template overrides only its own fields | `tests/notificationsSettingsAndSmsCrud.test.js` · `tests/notificationTemplates.test.js` · `tests/customerSmsContent.test.js` | covered |
| J23 | Team Planner forms, form results and events | Owner, Team Lead, Marketing | a form is built step by step; results board lists submissions; events link their form | `tests/formWizard.test.js` · `tests/formResultsBoard.test.js` · `tests/opsForms.test.js` · `tests/eventsOpsFormsEmbed.test.js` | covered |
| J24 | History: past tickets and visits, searchable | Owner, ASA, Branch Admin, Team Lead, Customer Rep, Marketing | a plate or phone search builds one timeline; only these roles may open it; the Team Lead's read sends a fresh sign-in token and is refused without one | `tests/customerHistory.test.js` · `tests/teamLeadCustomerHistoryAuth.test.js` · `e2e/matrix/page-walk.spec.js` | covered |
| J25 | Tint finder and chat helper settings | Owner | the settings drive what the public tint finder and chat helper show | `tests/tintFinder.test.js` · `tests/hakumChatbot.test.js` · `tests/uiConsistencyAndSettingsFixes.test.js` | covered |
| J26 | My tasks: a staff member's own planner tasks | every staff role | filtered to the person; status from their own progress; assigning notifies them | `tests/plannerTasks.test.js` · `e2e/matrix/page-walk.spec.js` | covered |
| J27 | Owner dashboard (Floor Insight): today's cars, sales and alerts across branches | Owner, and an assistant owner while the kpi_all grant is on (owner decision 28 Dec; refused when it is off, `tests/rbacMatrix.test.js`) | Gross sales, Net sales and Transactions equal the paid and refunded sales rows for the same Manila dates and branch, and the `daily_sales_summary` view agrees; checked live 27 Dec for this month and 1 Sep-30 Nov (2,014 paid sales, 8 refunds, ₱2,935,252.00 net), all branches and Bacoor | `e2e/live/dashboard-numbers.spec.js` (live, read-only) · `tests/assistantGrantsEditor.test.js` (Owner-only) · `e2e/matrix/page-walk.spec.js` · `e2e/matrix/tab-walk.spec.js` | covered |

## K. Platform quality

| ID | Scenario | Expected | Proven by | State |
|---|---|---|---|---|
| K01 | CORS on every JSON answer | allow-origin present, credentials work in the installed app | `tests/httpCors.test.js` | covered |
| K02 | The database refuses what the screen hides (RLS) | refusals for wrong role or branch | `tests/rlsVerificationScript.test.js` · `tests/rlsHelperSubselects.test.js` · `e2e/matrix/page-walk.spec.js` | covered |
| K03 | No secret in the browser bundle | none found | `tests/bundleSecretScan.test.js` · `tests/noCommittedStaffPasswords.test.js` | covered |
| K04 | Six device sizes: no sideways scroll, readable | clean | `e2e/matrix/page-walk.spec.js` · `e2e/mock/admin-responsive.spec.js` | covered |
| K05 | Live update channels never shared between two open panels | no crash | `tests/opsConcurrency.test.js` | covered |
| K06 | Accessibility scan (WCAG 2.2 AA, axe) on every screen | 0 critical / serious | `e2e/matrix/page-walk.spec.js` (axe on every persona × page) · `tests/namedSelectLabelled.test.js` · `tests/statusTokenContrast.test.js` · `tests/scrollableTablesFocusable.test.js` (D-075) | covered |
| K07 | Real iPhone rendering (WebKit) | same as Chrome | `e2e/matrix/page-walk.spec.js` with `E2E_WEBKIT=1` (iphone-390 on WebKit): 215/215 (24 Dec) | covered |
| K08 | Speed budgets (LCP ≤ 2.5 s, CLS ≤ 0.1) | met or logged | CLS met everywhere (≤ 0.087). LCP measured: `e2e/mock/vitals.spec.js`, `scripts/live-vitals.mjs`; 2.3–3.9 s on a 4G phone after D-076 fixes; under 2.5 s needs a landing-page change, which is off limits (D-076 parked) · guards `tests/entryChunkBudget.test.js`, `tests/assetCacheHeaders.test.js` | covered (decided 31 Dec: public home page LCP accepted over budget for launch, D-076; staff and customer screens are within budget) |
| K17 | Every screen readable in both themes (staff always light; public and customer in light and dark) | 0 critical / serious axe | `e2e/matrix/page-walk.spec.js` with `E2E_THEME=dark` and `E2E_THEME=light` · `tests/forcedTheme.test.js` (D-077) | covered |
| K18 | Opening a page never saves anything | no write before the first click | `e2e/matrix/page-walk.spec.js` fails a page that writes on open (25 Dec: none do) | covered |
| K19 | Easy login: hidden on hakumautocare.com, shown on the Vercel link | main: no demo cards, no QA Switch, `/api/demo-login` 404 even with the key, `?qa=` ignored; Vercel: cards and QA Switch visible, key not readable by visitors | `e2e/mock/environments.spec.js` · `tests/demoLoginQaKey.test.js` · `tests/envProbe.test.js` · `npm run probe:envs` (live, read-only) | covered (25 Dec, live: main PASS, Vercel PASS, retired key refused; D-081 closed. D-082 live too: 0 staff addresses published) |
| K09 | Same tests on the Vercel link | as local | `node e2e/run.mjs vercel` with the key from `~/.hakum-qa/qa-key.txt`: `e2e/live/accounts.spec.js` 27/27 sign in (25 Dec); `e2e/matrix/page-walk.spec.js` on the live link (389 pages, no buttons pressed) found 299 failing pages (D-084, D-085, D-086); fixed, deployed 25 Dec, re-walked on the live link: 385 of 389 pass and 27 of 27 accounts sign in; the 4 left were loading-state contrast, fixed in the walk (D-087). 26 Dec, after the staff script policy deploy (D-008): 388 of 389 pass with no CSP error; the one left is the public queue page (D-088, parked). 26 Dec, after the D-048 RLS change and the D-090 / D-092 deploy, page walk + `e2e/matrix/tab-walk.spec.js` for every role and branch: 616 passed, 1 failed (D-088), 147 skipped (pages with no tabs), 0 answers of 401/403/5xx and no RLS error. Buttons are deliberately not pressed on the live link; that sweep runs on the local build | covered |
| K10 | Smoke on hakumautocare.com and the phones | as local | you sign in once (`npm run e2e:signin`) | manual |
| K11 | `staff_profiles` answered 500 under load (D-048) | no 5xx | 26 Dec after the D-048 fix: `scripts/db-load-burst.mjs`, 90 parallel heavy reads as Team Leads and Investor, 0 errors, slowest 3.4 s (limit 8 s); then the live walk `e2e/matrix/page-walk.spec.js` + `e2e/matrix/tab-walk.spec.js` on the Vercel link, every role and branch: 0 answers of 401/403/5xx and no RLS error on any page or tab (D-090) | covered |
| K12 | Stored Daily Sheets match their day's sales | every real day agrees | `tests/fullDaySimulation.test.js` (the rules: sheet, sales and finance roll-ups agree) · `scripts/audit-db-deep.mjs` (the live data, read-only; re-run 28 Dec: 611 sheets checked, the only drift is the 2 seed days 8 Aug and 11 Oct, which you chose to keep, D-051; every real day agrees) | covered |
| K13 | Staff phones get floor alerts | push on for active staff | 1 of 46 enrolled, the Owner on 3 devices (D-053) | manual |
| K14 | Every tab inside every page opens cleanly and is photographed, per role, on desktop and phone | not blank, no raw error, no sideways scroll, no crash | `e2e/matrix/tab-walk.spec.js` | covered |
| K15 | No database table or view name is shown to a user | none on any page or tab | `e2e/matrix/page-walk.spec.js` · `e2e/matrix/tab-walk.spec.js` | covered |
| K16 | The top bar names the Finance tab that is open | "Financials / Profit and loss", not "Overview & Books" | `tests/financeBreadcrumb.test.js` | covered |
| K20 | No RLS or permission error reaches a screen: every table the screens write or read, and every function they call, is allowed for signed-in users where it must be | audit verdict clean (53 written tables, 84 read, 53 functions on 27 Dec, one finding: D-094) | `scripts/qa/frontend-write-policy-audit.mjs` · `tests/branchAttendanceSettingsWrite.test.js` (audit rules) · `e2e/matrix/page-walk.spec.js` (`auth-rls`) | covered |
| K21 | Real users hit no RLS or permission errors | production logs, last 24 h: 0 permission/RLS errors and 0 refused data calls from browsers (27 Dec: 92,392 browser data calls; the only errors were my own tooling and the 26 Dec overload, D-093); the walks fail on any 401/403 a screen gets | `scripts/db-rls-error-scan.mjs` · `e2e/matrix/page-walk.spec.js` (`auth-rls`) | covered |
| K22 | A save that row-level security hides says "Nothing was saved", never "saved" | Owner, every staff role | the screen shows "Nothing was saved" and no success message when the database changes 0 rows | `tests/checkedWrite.test.js` · `tests/writeModuleRatchet.test.js` · `e2e/mock/write-module-not-saved.spec.js` · `e2e/mock/inquiry-answer.spec.js` · `e2e/mock/network-attendance-settings.spec.js` | covered |
| K23 | Tab bars show they scroll on a phone | every role, iPhone | the edge hiding more tabs fades; the fade moves with the scroll; nothing fades on wide screens | `e2e/mock/tab-edge-fade.spec.js` · `tests/tabOverflowEdges.test.js` | covered |
| K24 | Every database function checks who calls it | every role | an empty-input call of each of the 87 full-rights functions as a customer answers only for the listed yes/no helpers and public reads; branch archive and reopen are the Owner's (or an assistant owner with the branches grant); only active staff write the audit log | `tests/rpcGuardProof.test.js` · `tests/rpcRoleGuards.test.js` · live `node scripts/prove-rpc-guards.mjs` (27 of 27, rolled back, 31 Dec) | covered |
| K25 | Customer phone numbers: who can read them | every role | crew, detailers, investors, the Video Editor and customers read none (a customer only their own); Team Leads, Branch Admins, Marketing and the Customer Rep read the whole shared customer list, every branch (1,961 customers, 7,414 bookings, measured 31 Dec) | `tests/customerReadsProof.test.js` · live `node scripts/prove-customer-reads.mjs` (22 of 22, rolled back, 31 Dec); the shared list is the owner's decision (D-125: customers visit any branch) | covered |
| K26 | The screen saves no browser test presses still work on the real database | Team Lead, crew, Branch Admin, Owner | Team Lead assigns clocked-in crew, crew mark the job done; Branch Admin sets the ticket customer; the Owner creates, renames, links, archives and reopens a branch; a restock adds exactly what was asked; a transfer moves 1 from Bacoor to Batangas; an expense report is submitted and approved; a referral reward is used by a Branch Admin and refused to crew | `tests/flowContractsProof.test.js` · live `node scripts/prove-flow-contracts.mjs` (16 of 16, rolled back, 31 Dec) · mocked browser `e2e/mock/screen-saves.spec.js` (9 tests press each button and check the exact call) | covered |
| K27 | Staff notification inbox: read, unread, delete, history | every staff role | the bell lists only the signed-in person's alerts with a true unread count; one alert can be marked read or unread; one can be deleted (own copy only); "See all history" shows day groups with an Unread filter and Load older; "Clear read" deletes only read rows after a confirm; Escape closes the panel and returns focus to the bell | `tests/notificationInbox.test.js` · `tests/notificationDeleteMigration.test.js` · `e2e/mock/notification-inbox.spec.js` (desktop and iPhone) · delete policy proven in a rolled-back production transaction | covered |
| K28 | Staff read customers' visit ratings | Owner, assistant owner with the reviews grant, Branch Admin | Reviews (sidebar or search) opens the ratings inbox: per-axis averages (overall, app, service, detailing), each review with branch, customer and comment, filter by branch; a Branch Admin sees only their branches | `tests/reviewsInboxReachable.test.js` · `tests/serviceReviews.test.js` · mocked page walk of `/operations/reviews` · seen on real data as the Owner (101 reviews) | covered |
| K29 | The main domain runs the commit we pushed before it is tested | owner, Claude | after a push, www.hakumautocare.com and hakumauto.vercel.app serve `version.json` with that commit, and the live checks run only then | `tests/buildStamp.test.js` · `tests/afterPush.test.js` · `npm run after-push` | covered (31 Dec: pushed `3aeee08`; `npm run after-push` saw main and Vercel serve it at 10:57 pm, about a minute after the push, then probe:envs PASS and ready GO 6/6) |

## L. Tests never damage real data

| ID | Scenario | Expected | Proven by | State |
|---|---|---|---|---|
| L01 | Live writes are tagged (`[E2E]`, run id, DB4135) and reversed through the app | nothing left open | `e2e/live/daily-operation.spec.js` | covered |
| L02 | Real SMS only to the owner's own number | no other real number texted | `e2e/live/daily-operation.spec.js` (uses only `E2E_CUSTOMER_PHONE`) | covered |
| L03 | Live tests do not sell, clock in crew, submit a sheet or run reminder jobs, except the owner's go-ahead journeys on a branch with no real trading, reversed through the app | refused by design | `docs/system/FLOWS.md` §7 · `e2e/live/daily-operation.spec.js` · `e2e/live/full-visit.spec.js` · `e2e/live/full-day.spec.js` | covered |
| L04 | Two test runs at once never share output folders or builds | separate folders (D-039, D-047) | `e2e/run.mjs` · `tests/e2eEvidenceFreshness.test.js` | covered |

## M. A whole day, and many people at once

Run on the live system on 31 Dec 2026 with the owner's go-ahead, on a branch with no real trading (Batangas), and reversed through the app.

| ID | Scenario | Expected | Proven by | State |
|---|---|---|---|---|
| M01 | A whole shop day: crew clocks in, Team Lead queues and washes, Branch Admin takes cash, submits the Daily Sheet, the Owner approves | one paid sale, five texts to the owner, a stamp, the crew pay line posted to the books | `e2e/live/full-day.spec.js` (14 of 14, 31 Dec) | covered |
| M02 | The day reflects everywhere | sales summary, profit and loss, the five Finance tabs, My pay (the exact amount, paid), the Investor view and ten admin pages agree with the sale to the peso, with no raw error | `e2e/live/full-day.spec.js` | covered |
| M03 | The day is reversed through the app | Owner reopens the sheet (posted lines voided), the void is asked and approved, the stamp comes back, the ticket is cancelled, the crew is absent; nothing paid is left | `e2e/live/full-day.spec.js` | covered |
| M04 | Many people ask for a queue number at once | 20 callers get 1 to 20, no repeat, no gap, the counter ends at 20 | `tests/concurrencyProof.test.js` · `scripts/prove-concurrency.mjs` (live, 31 Dec) | covered |
| M05 | The same person taps Clock in 8 times at once | one attendance row for the day | `tests/concurrencyProof.test.js` · `scripts/prove-concurrency.mjs` (live, 31 Dec) | covered |
| M06 | Many staff read at once | no error; 90 reads slowest 1.8 s, 630 reads slowest 6.3 s (an earlier 360-read run was slow once: 14 s, D-120) | `tests/concurrencyProof.test.js` · `scripts/db-load-burst.mjs` · `scripts/prove-concurrency.mjs` | covered |
| M07 | Two or more people pay the same ticket at the same moment | one sale only; the others are refused ("This queue handoff is no longer pending") | `tests/concurrencyGuards.test.js` (the lock and the unique index) · raced live in `e2e/live/full-day.spec.js` with `E2E_RACE=1`: 4 taps at once, 1 sale, 3 refused (31 Dec), voided afterwards | covered |

## N. How the screens hand work to each other

One visit crosses many screens. Each hand-off below is proven on its own row; the live paid visit (`e2e/live/full-visit.spec.js`, 24 Dec) ran the whole chain once on the real system.

| ID | From → to | What must carry over | Proven by | State |
|---|---|---|---|---|
| N01 | Customer books (I03) → detailing board (B23) → Arrive / check-in → queue `waiting` (B01, H04) | the same customer, car, branch and service; one ticket | `tests/publicBookingWizard.test.js` · `tests/bookingAssignBranch.test.js` · `tests/maintenanceArrival.test.js` | covered |
| N02 | Queue `for_payment` (B08) → POS (C01) → paid `completed` (C03) | one hand-off per ticket, lines kept in sync, the ticket locked after payment (B12) | `tests/queuePaymentHandoff.test.js` · `tests/posModifySync.test.js` · `e2e/live/full-visit.spec.js` | covered |
| N03 | Paid sale → loyalty stamp and points (I06) → customer app visit and history (I02, I08) | one stamp per paid visit, on the ticket's customer | `tests/loyaltyPoints.test.js` · `tests/customerHistory.test.js` · `e2e/live/full-visit.spec.js` | covered |
| N04 | Paid sale → Daily Sheet (D01) → Owner approves (D03) → Finance tabs (D05) | the same pesos on the sheet, Sales, Profit and loss and Reports | `tests/financeBooks.test.js` · `tests/dailySheetCashBucketParity.test.js` · `e2e/mock/whole-system.spec.js` | covered |
| N05 | Crew on the ticket → wash pool (F01) → Daily Sheet pay line (F08) → My pay (F07) | 35% of the car-wash lines split among that car's crew, shown to each crew member | `tests/fullDaySimulation.test.js` · `tests/myDayPay.test.js` · `e2e/live/full-visit.spec.js` | covered |
| N06 | Paid paint protection → maintenance schedule (H01) → reminder (H02) → Arrive (H04) → schedule restarts (H11) | the same schedule, car and customer the whole loop | `tests/maintenanceLifecycle.test.js` | covered |
| N07 | Every status change → SMS, bell and push to the customer (G01); staff alerts at their branch (G03) | exactly once each, to the right people | `tests/customerNotificationsFlow.test.js` · `tests/notificationRecipients.test.js` · `e2e/live/daily-operation.spec.js` | covered |
| N08 | A customer adds a car in My garage (I13) → the Team Lead finds it by plate at intake (B20) | one car, the ticket on that customer | `tests/garageAddVehicle.test.js` · `e2e/mock/whole-system.spec.js` | covered |
| N09 | Points shop claim (I05) → pickup at the counter (C14) → stock down at that branch (J18) | the claim, branch and stock agree | `tests/pointsShop.test.js` · `tests/pointsShopServer.test.js` · `tests/inventoryBranchStock.test.js` | covered |
| N10 | Attendance clock-in (E01) → crew can be put on a car (B07) → pay only when present (F08) | nobody absent is assigned or paid | `tests/attendanceSystem.test.js` · `tests/crewBusyToday.test.js` · `e2e/live/full-visit.spec.js` | covered |

## Screens

Every screen the router can show (`src/App.jsx`), what it is for (`docs/system/page-notes.json`) and the scenarios that prove it. On top of these, every screen is checked for every role by A02 (who may open it) and A03 / K14 (it opens cleanly, every tab, 0 RLS / 5xx / console errors). `tests/scenarioScreens.test.js` fails when a new screen has no row here. Public pages are listed but never changed (owner rule).

| Screen | Area | What it is for | Scenarios |
|---|---|---|---|
| `/operations` | operations | Staff home: sends each role to its main screen (queue, dashboard, POS, tasks). | A01 · A11 |
| `/operations/employees` | operations | Employees and attendance hub: staff list, clock-ins, registrations. | E04 · E05 · E08 · E09 · J01 · J02 · A12 |
| `/operations/people` | operations | Opens the Employees hub on the people list (older address kept working). | E08 |
| `/operations/branches` | operations | Owner manages branches: details, hours, opening status, geofence. | J16 |
| `/operations/cars` | operations | Opens the vehicle catalog (makes, models, sizes) inside Catalog & Inventory. | J17 |
| `/operations/vehicle-transfer` | operations | Moves a car from one customer account to another (opens the Customers hub tab). | J05 |
| `/operations/system` | operations | System & data hub: audit log and data center. | J11 · J12 |
| `/operations/audit` | operations | Audit log: who changed what, when, at which branch (opens in System & Data). | J12 |
| `/operations/data-center` | operations | Data center: exports, imports and backups (opens in System & Data). | J11 |
| `/operations/inquiries` | operations | Customer inquiries from the website (opens in the Customers hub). | J21 |
| `/operations/dashboard` | operations | Owner and admin dashboard: today's cars, sales and alerts across branches. | J27 |
| `/operations/queue` | operations | Team Lead's car wash queue: waiting, washing, final check, payment. | B01 · B03 · B08 · B10 · B16 |
| `/operations/queue/new` | operations | Team Lead tickets a car: vehicle, customer, services, review. | B01 · B02 · B19 · B20 |
| `/operations/queue/:id` | operations | One queue ticket: crew, status steps, services, send to payment. | B06 · B07 · B08 · B09 · B13 · B17 |
| `/operations/attendance` | operations | Attendance: clock in/out with geofence, today's crew (opens the Employees hub tab). | E01 · E02 · E03 · E04 · E07 · E09 |
| `/operations/my-advances` | operations | Staff request and track their own cash advances. | F04 |
| `/operations/kpi` | operations | Crew and branch performance: cars per crew, speed, ratings. | D20 |
| `/operations/my-tasks` | operations | Staff member's own tasks and assignments for the day. | J26 |
| `/operations/pos` | operations | Point of sale: take payment for tickets waiting to pay, add-ons, merch, cash/GCash/split. | C01 · C02 · C03 · C04 · C07 · C12 · C13 · C14 |
| `/operations/merch-shop` | operations | Points-shop merchandise stock and claims (opens in the Rewards hub). | J19 · I05 |
| `/operations/inventory` | operations | Catalog & inventory: services, prices, products, stock per branch, vehicle catalog. | J06 · J18 |
| `/operations/approvals` | operations | Approvals inbox: daily sheets, advances and other requests (opens in Finance). | D03 |
| `/operations/finance` | operations | Finance: home, daily sheets, sales, reports, profit and loss, salaries, approvals. | D01 · D05 · D12 · D13 |
| `/operations/monthly-payroll` | operations | Monthly payroll and payslips for all staff (opens the Finance salaries tab). | F03 · F05 |
| `/operations/payslips` | operations | Staff see their own payslips. | F02 · F05 |
| `/operations/crm` | operations | Customers hub: customer list, history, SMS, inquiries, vehicle transfer. | J04 · J20 · J21 |
| `/operations/bookings` | operations | Detailing board and booking calendar: appointments by day and status. | B14 · B23 · B24 · B25 · H04 |
| `/operations/planning` | operations | Team planner: weekly plan, events, forms and tasks. | J07 · J23 |
| `/operations/forms/results` | operations | Answers to public forms and visit ratings. | J08 · J23 |
| `/operations/forms/results/:formSlug` | operations | Answers to one public form. | J08 |
| `/operations/settings` | operations | Settings hub for the owner and admins. | J25 · C13 · D18 |
| `/operations/settings/tint-finder` | operations | Settings for the public tint finder tool. | J25 |
| `/operations/settings/chatbot` | operations | Settings for the website chatbot answers. | J25 |
| `/operations/settings/pos` | operations | POS settings: payment methods, receipt, discounts. | C13 |
| `/operations/settings/daily-sheet` | operations | Daily sheet and pay rules: crew pool, commissions, expense categories. | D18 |
| `/operations/content` | operations | Website content: blog posts, events, banners. | J09 |
| `/operations/notifications` | operations | Staff notification inbox and settings. | J22 |
| `/operations/history` | operations | Past tickets and visits, searchable. | J24 |
| `/operations/broadcast` | operations | Send an announcement to staff or customers (in-app/push). | J10 |
| `/operations/reports` | operations | Reports: sales, services, branches, periods, exports. | D05 · D19 |
| `/operations/rewards` | operations | Rewards hub: points shop, memberships, vouchers. | J19 |
| `/operations/reviews` | operations | Customers' visit ratings: averages per axis and each review, by branch. | K28 |
| `/operations/memberships` | operations | Membership plans and members (opens in the Rewards hub). | J19 |
| `/operations/vouchers` | operations | Voucher campaigns and codes (opens in the Rewards hub). | J19 · C05 |
| `/account` | customer | Customer home: current visit, cars, points, vouchers and shortcuts. | I01 · I02 |
| `/account/blog` | customer | Customer reads Hakum articles and car-care tips. | I01 |
| `/account/events` | customer | Customer sees upcoming Hakum events and promos. | I15 |
| `/account/queue` | customer | Customer follows their car live: queued, washing, final check, payment, done. | B15 · I02 |
| `/account/book` | customer | Customer books a detailing or wash appointment for a saved car. | I03 |
| `/account/pickup/:id` | customer | Customer pickup screen for one finished visit (what was done, what to pay, ready to collect). | I05 · C14 |
| `/account/loyalty` | customer | Customer points balance, points shop and birthday reward. | I06 |
| `/account/referral` | customer | Customer's referral link and the friends who joined through it. | I07 |
| `/account/vouchers` | customer | Customer's vouchers: what they are worth and how to use them. | I16 · C05 |
| `/account/more` | customer | Customer settings: profile, notifications (push and SMS), help, sign out. | G05 · G08 |
| `/account/cars` | customer | Customer's saved cars and paint-maintenance schedule per car. | I08 · I13 |
| `/account/visit` | customer | Customer's visit history. | I02 · I04 |
| `/account/visit/:id` | customer | One past visit: services, crew, amount paid, rating. | I02 · I04 |
| `/` | standalone | Entry point: sends each visitor to the right home (landing page, customer app or operations) based on who is signed in. | A16 |
| `/app` | standalone | Installed-app (PWA) entry: routes a home-screen launch to the customer app or the staff app. | A16 |
| `/signin` | standalone | Customer sign-in with mobile number (OTP) or email. | A04 · A15 |
| `/signup` | standalone | New customer account with mobile number, name and first car. | A05 · A15 |
| `/account/set-password` | standalone | Customer sets or resets a password from an emailed link. | A06 · A14 |
| `/queue/:branch` | standalone | Public live queue for one branch on a phone: waiting count and estimated wait. | B15 |
| `/queue/:branch/tv` | standalone | Shop TV board for one branch: cars in line and in the bay, for the waiting area screen. | B15 |
| `/operations/login` | standalone | Staff sign-in for every operations role. | A01 |
| `/operations/access-denied` | standalone | 'Lane closed' page shown when a staff role opens a page it may not use. | A13 |
| `/home` | public |  | I11 |
| `/services` | public |  | I11 |
| `/services/:slug` | public |  | I11 |
| `/shop` | public |  | I05 · I11 |
| `/tint-finder` | public |  | I20 |
| `/book` | public | Public booking form for a car wash or detailing visit, no account needed. | I03 |
| `/queue` | public | Public queue page: pick a branch to see how busy it is right now. | B15 |
| `/branches` | public |  | I11 · A09 |
| `/branches/:citySlug` | public |  | I11 |
| `/branches/:citySlug/:serviceSlug` | public |  | I11 |
| `/partnerships` | public |  | I10 |
| `/refer` | public | Explains the refer-a-friend reward and lets a customer share their link. | I07 |
| `/r/:code` | public | Referral link landing: records who referred the visitor and leads them to sign up or book. | I17 |
| `/contact` | public |  | I10 |
| `/complaints` | public | Public form for a customer to report a problem with a visit. | I10 |
| `/events` | public |  | I11 · I15 |
| `/events/:slug` | public |  | I15 |
| `/blog` | public |  | I11 |
| `/blog/:slug` | public |  | I11 |
| `/f/:slug` | public | A public form built in Planning (survey, rating, sign-up); answers go to Forms results. | I18 |
| `/terms` | public |  | I11 |
| `/privacy` | public |  | I11 |
| `/cookies` | public |  | I11 |
| `/403` | public | Shown to a signed-in user who opens a page their account may not use. | A13 |
| `/404` | public | Shown when an address does not exist. | I11 |

## API surface

Every serverless entry point, what it serves, and where it is tested. Each file is one Vercel function that routes `?operation=` to a handler in `server/`.

| File | Operations | Tested by |
|---|---|---|
| `api/bookings.js` | booking-status, maintenance-schedules (incl. Arrive), points-shop, accessory-points, plate-lookup, public-book, referral-program, referral-staff | `tests/bookingStatusTransitions.test.js` · `tests/maintenanceArrival.test.js` · `tests/pointsShopServer.test.js` |
| `api/customer.js` | customer-auth-lookup, customer-history, customer-portal, customer-signup, ip-location, manage-customer, provision-customer, public-inquiry, vehicle-transfer | `tests/customerAccountLifecycle.test.js` · `tests/customerHistory.test.js` |
| `api/notifications.js` | notify-booking, lifecycle-sms, maintenance-reminders, booking-reminders, birthday-greetings, points-shop-expiry, automation-sweep · staff alerts: notify-ops-form, notify-planner, notify-pos, pos-announce, notify-ops-event · push: push-subscribe, send-push, push-devices, notification-broadcast, notification-broadcast-kinds · settings: notification-settings, notification-config, notification-templates, sms-templates | `tests/notifyBooking.test.js` · `tests/maintenanceReminderDelivery.test.js` · `tests/automationSweep.test.js` · `tests/notifyPlanner.test.js` · `tests/notifyPos.test.js` · `tests/opsEventNotify.test.js` · `tests/notificationConfig.test.js` · `tests/notificationsSettingsAndSmsCrud.test.js` · `tests/pushDevices.test.js` |
| `api/staff.js` | provision-staff, update-staff, manage-content, smart-search, my-day-pay (day crew pay from the Daily Sheet) | `tests/multiBranchAndPolish20261208.test.js` · `tests/smartSearchRbac.test.js` · `tests/myDayPay.test.js` |
| `api/finance.js` | owner-ops, send-finance-quote | `tests/financeIntegrityFixes.test.js` |
| `api/data-center.js` | data-center | `tests/dataCenter.test.js` |
| `api/demo-login.js` | demo-login: QA sign-in (localhost free, Vercel key, 404 on .com) | `tests/demoLoginQaKey.test.js` |
| `api/public-inquiry.js` | inquiries, event-registration | `tests/publicInquiryApi.test.js` |
| `api/busybee-relay.js` | SMS relay (fixed outbound address) | `tests/busybeeRelayHandler.test.js` |
| `api/seo.js` | page meta for search engines: home-meta, branches-meta, branch-meta, branch-service-meta, service-meta, blog-meta, event-meta, indexnow-key | `tests/seoLocalBranchAndBlog.test.js` · `tests/wordpressBlogAndSeo.test.js` |
| (all) | every operation is routed and listed | `tests/apiGatewayRoutes.test.js` · `tests/apiRouteContract.test.js` |

## What is left, in order

`npm run next` (docs/system/NEXT.md) is the live list. In short:

1. **Owner decisions** (state `owner`): Void sale (C10, D10), tell on cancel (G11), maintenance by SMS (H03), account-claim invites (I12), walk-in history after a garage claim (I14), map location for Dasmariñas and Imus (E06), the `is_qa` flag (F06), NIK3577 (J13), Team Lead cancel on detailing (H13) and on redo (J15), which services enrol a car (H14), the refund gross migration (D14, D-055), drop name-based finance access (D15, D-056), seed history in Finance (D16, K12, D-051), SMS reaching the phone (G15, D-070), the Twilio rows (G14, D-066), the landing-page speed (K08, D-076).
2. **You, with a phone** (state `manual`): phone sign-in code (A04), push on your devices (G10), the .com smoke (K10), staff floor alerts (K13), the reminder jobs by hand (H10, never in tests).
3. **Still to test** (state `partial`): none since 27 Dec (E09 covered 27 Dec after the D-094 migration was applied).
4. **Data clean-up for you to decide**: seed history in Finance (D-051); NIK3577 (D-063); the 3 maintenance schedules without a car link (D-059); the never-sent Twilio rows (D-066).
