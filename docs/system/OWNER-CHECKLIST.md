# Owner checklist: only what a person must do

Everything else is mine. Each row says what you do, how long it takes, and what I do the moment you finish. Tick it in chat ("done 3") and I verify it from the database or the live system, then close the row in the trackers. Nothing here repeats: an item you do not answer stays here once, and I never ask it twice.

Total hands-on time for rows 1 to 5: about **1 hour**. Rows 6 to 9 are decisions: one line each.

## A. Actions (a phone, a dashboard, a person on site)

| # | You do | Time | Closes | I do afterwards |
|---|---|---|---|---|
| 1 | **Staff alerts.** Send the message in `docs/OPS/staff-turn-on-alerts.md` to the staff group. Priority: the Team Leads and Branch Admins of Bacoor, Batangas, Dasmariñas, then the assistant owners and the Operations Lead. The app also asks each person by itself the next time they open it. | 5 min to send, a day for replies | D-053, K13 | Count enrolled staff by branch and role from the database (read-only) and tell you who is still missing; run a real floor alert and check the push log. |
| 2 | **BrandTxt, second email.** Paste `docs/OPS/brandtxt-api-use-and-purpose.md` into the same thread as your first email. When they answer, paste their reply to me. | 5 min | D-070 | Re-run `scripts/sms-delivery-audit.mjs`, send one handset check to your number, and move the card on the Owner's Notifications screen from amber to normal when texts are confirmed. |
| 3 | **Phone checks**, with `docs/system/DEVICE-CHECK.md` open: install the home-screen app on one iPhone and one Android, turn push on, and watch one test car go through the day (I drive the staff side, you watch the phones and tick the table). | 30 min | G10, G15, A04 (phone code), K13 | Run the test car, read every text and bell from the database, compare with your ticks, record it in TESTING.md. |
| 4 | **Main-domain sign-in, once.** On the PC where I run tests: `npm run e2e:signin`, sign in on `https://www.hakumautocare.com` as Owner, close the window. | 3 min | K10 | Run the signed-in page walk and tab walk on the real domain, every role you can sign in as, read-only. |
| 5 | **Dasmariñas clock-in, on site.** On opening day a real crew member clocks in at the branch (the pin is set). | 2 min | E06 | Read the attendance row: inside the radius, source `gps`, in payroll order. Imus is skipped. |
| 6 | **Vercel: disconnect the second project** `auto-detailingand-carwash` (team `thekirxs-projects`). It also builds every push and is not ours. | 2 min | none (hygiene) | Confirm only one deployment appears per push. |

## B. Decisions (one line each; my recommendation first)

| # | Question | Recommendation | Why |
|---|---|---|---|
| 7 | **Finance totals show sample history (D16, D-051).** 99.5% of 2026 paid sales are the sample rows tagged `[seed:jun2025-nov2026]`, so Bacoor shows a false loss. Keep, hide or archive? | **Hide from totals at go-live**: I build a filter that leaves the tagged sample rows out of Finance, kept in the database. Nothing is deleted. | Deleting is irreversible; leaving them makes the Owner's numbers wrong. A filter is reversible and testable. Say "hide" and I start. |
| 8 | **Earlier walk-in visits of a car a customer claims (I14).** Credit them to the customer who claims the car? | **No automatic credit.** Staff link a past visit at the counter. | The plate can belong to a previous owner; automatic credit would show someone else's history. |
| 9 | **Public pages and speed (D-076, K08).** LCP on a slow 4G phone is 6 s on the home page because the page paints after its JavaScript. A fix means a pre-rendered hero, which is a visual change. | **Accept for launch.** Staff and customer screens are fast (taps 0.6–1.5 s). Revisit the home page as a design task later. | Not a defect in the system; the owner rule protects the design. |

## C. Closed, so you do not need to do them
Imus pin (skipped, D-038) · Dasmariñas pin (done) · Supabase open sign-up (done, D-007) · BrandTxt first email (sent) · QA accounts out of money and ranking (proved, F06) · sale, void and books back to baseline on a real visit (proved 31 Dec, D10) · reminder jobs by hand (H10): never on production because they text every due customer; they run on a staging copy if you approve one (see `docs/system/PLAN.md`) · the 128 older commits with the AI trailer (your call, asked once; I do not ask again).
