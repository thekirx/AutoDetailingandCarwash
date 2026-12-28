# Finance, end to end

How money moves through Hakum, what every Finance tab shows, where each number comes from, and which test proves it. The binding owner rules are in [MONEY-CONTRACT.md](../OPS/MONEY-CONTRACT.md). The step-by-step sheet guide is [docs/daily-sheet/README.md](../daily-sheet/README.md). `tests/moneyContractMatchesCode.test.js` fails if this page, the contract or the code drift apart.

## The money path in one line

A car is paid at the **POS** → the sale is the only income (`sales`) → the Branch Admin fills that day's **Daily Sheet** (expenses, pay, cash advances, cash counted) → the Owner or an ASA **approves** it → its expense and salary lines are posted once as paid `expenses` → **Finance** reads paid sales plus posted expenses (`finance_daily_pl`) for Home, Profit and loss and Reports.

Rules that hold everywhere:

1. **Income is paid POS tickets only.** Nothing typed on a sheet adds income. Refunded tickets show as refunds; voided tickets count nowhere.
2. **An expense reaches the books only when it is paid:** an approved sheet's lines, or a Bill marked paid. An approved but unpaid bill is pending, not P&L.
3. **A cash advance is not an expense.** Given out lowers total sales and the drawer that paid it; paid back raises the drawer, not sales.
4. **Every read is branch-scoped.** A Branch Admin or Investor sees only their branches; the Owner and ASAs pick a branch or all.
5. **A paid sale changes only by a void.** A Branch Admin asks with a reason; the Owner or an assistant owner with Finance write approves it in Finance → Approvals. Not possible once Finance accepted that day’s sheet (D-036, live after the migration).

## The Daily Sheet formula

The formula block in [MONEY-CONTRACT.md](../OPS/MONEY-CONTRACT.md#drawer-formula-locked) is executed by the test above against `computeSheetTotals` in `src/lib/dailySheet.js` on 300 generated days (every tender, split tickets, every line kind). The same totals are computed again by the database (`daily_sheet_server_totals`) and stored on the sheet when it is submitted.

| Figure | Means |
|---|---|
| Total sales | paid POS − cash advances given out |
| Total expenses | sheet expenses + salaries |
| Net profit | total sales − total expenses |
| Cash left (expected cash) | POS cash − cash salaries + advances paid back in cash − cash expenses − advances given in cash |
| GCash left | the same, for GCash |
| Over / short | cash counted − cash left (a note is required when it is not zero) |
| Credit/debit | card + debit + bank transfer (in total sales, in neither drawer) |

Known gap: since the 26 Nov migration, the database's stored **gross** leaves out refunded tickets while the screen counts them, so on a day with a refund the stored gross is lower than what the Branch Admin saw. Net, cash, profit and over/short are unaffected (D-055).

**Crew pay and discounts (D-028, decided 28 Dec).** The wash crew share 35 % of the line totals (`wash_pool_pct` in `src/lib/compensation.js`, set in Settings → Daily Sheet rules). A ticket discount or voucher is the shop's decision, so it comes out of the shop's share, not the crew pool.

## Who sees which tab

Who-sees-it codes: **Owner** (Super Admin) · **ASA** (Assistant Super Admin with default grants: finance view, no finance write) · **ASA+write** (an ASA given finance write) · **BA** (Branch Admin, own branches) · **OL** (Operations Lead, all branches) · **Inv** (Investor, own branch, read-only). Team Leads, crew and every other role do not get Finance. An ASA without finance view but with reports sees Reports only.

The column is checked against `visibleFinanceTabs()` in `src/lib/financeCorporate.js`, the same function the page renders.

| Tab | Label | Who sees it | What it shows | Numbers come from | Proven by |
|---|---|---|---|---|---|
| `overview` | Home | Owner · ASA · ASA+write · BA · OL · Inv | Accounts watchlist, net profit this year, income and expenses to date, sheets waiting, recent payments | `finance_daily_pl` view, `expenses` | `tests/financeBooks.test.js` · `e2e/mock/whole-system.spec.js` (Home) |
| `sheets` | Daily sheets | Owner · ASA · ASA+write | Inbox and history of each branch day; open one to approve or return it | `daily_sheets`, `daily_sheet_lines`, stored `totals` | `tests/dailySheetApprovalLadder.test.js` · `tests/dailySheetReturnedAndRoles.test.js` · `e2e/mock/whole-system.spec.js` (Daily sheets) |
| `sales` | Sales | Owner · ASA · ASA+write · BA · OL · Inv | Gross, net, refunds, discounts, count and average against the last period; ledger by branch × day; payment filter | `daily_sales_summary` view, `sales` rows via `rollupSales` | `tests/salesSummary.test.js` · `tests/paymentMethodBucketing.test.js` · `e2e/mock/whole-system.spec.js` (Sales) |
| `purchases` | Bills | Owner · ASA · ASA+write · BA · OL · Inv | Bills and expenses by account, status flow, CSV; write for Owner and ASA+write only | `expenses`, `daily_sheet_lines`, `transition_expense` | `tests/financeBooks.test.js` (bills) · `tests/sheetPostedExpenseProtection.test.js` · `tests/branchFinanceHardening.test.js` |
| `pl` | Profit and loss | Owner · ASA · ASA+write · BA · OL · Inv | Income by service family with a discounts row, expenses by account, margin; by month, period or branch | `finance_daily_pl`, `finance_daily_line_kind`, `rollupPl` | `tests/financeData.test.js` · `tests/financeBooks.test.js` (trading income) · `e2e/mock/whole-system.spec.js` (Profit and loss) |
| `shift-close` | Old shift closes | Owner · ASA · ASA+write · BA · OL · Inv | Read-only end-of-shift history from before Daily Sheets | `shift_close_reports`, `payroll_runs` | `tests/shiftClose.test.js` · `tests/shiftCloseAudit.test.js` |
| `expense-reports` | Expense reports | Owner · ASA · ASA+write · BA · OL · Inv | ASA category reports; the Owner approves them into expenses | `expense_reports`, `expense_report_lines`, `submit_expense_report` / `review_expense_report` | `tests/financeIntegrityFixes.test.js` · `tests/branchFinanceHardening.test.js` |
| `vendors` | Vendors | Owner · ASA · ASA+write · BA · OL · Inv | Supplier contacts for bills; edit for Owner and ASA+write | `vendors` | `tests/ownerRevisionsPhase5.test.js` |
| `quotes` | Quotations | Owner · ASA · ASA+write · BA · OL | Email a quotation to a CRM customer | `finance_quotes`, `customers`, `sendFinanceQuote` | `tests/financePart5.test.js` · `tests/ownerRevisionsPhase5.test.js` |
| `corporate` | Corporate | Owner · ASA · ASA+write | HQ books, end-of-month roll-up, manual cash balance | `corporate_balances`, `expenses`, `shift_close_reports` | `tests/ownerRevisionsPhase5.test.js` |
| `categories` | Accounts | Owner · ASA · ASA+write · BA · OL · Inv | Chart of accounts used by sheets and bills | `expense_categories` | `tests/financeIntegrityFixes.test.js` |
| `salaries` | Monthly salaries | Owner · ASA+write | Office and Branch Admin semi-monthly pay and base rates; payslips post as Bills under account 14 | `payslips`, `expenses` | `tests/payslip.test.js` · `tests/moneyLeftovers.test.js` |
| `approvals` | Approvals | Owner · ASA · ASA+write | Branch restock requests waiting for approval | `restock_requests` | `tests/financeIntegrityFixes.test.js` |
| `reports` | Reports | Owner · ASA · ASA+write · BA · OL · Inv | Sales summary, payment types, top items, operations, retention, old shift closes; exports | `sales`, `sale_line_items`, `bookings`, `crew_kpi_summary`, `finance_customer_retention` | `tests/reportsAudit.test.js` · `tests/financeExports.test.js` · `e2e/mock/whole-system.spec.js` (Reports) |

## How the tabs are kept in agreement

- **Same day, same peso:** the mocked run books six sales on one day, files and approves the sheet, then checks Home, Sales, Reports, Profit and loss and Daily sheets show the same net sales and profit (`e2e/mock/whole-system.spec.js`, "Finance shows the day adding up").
- **Stored sheets against sales:** `scripts/audit-db-deep.mjs` (read-only) recomputes every approved sheet from its day's sales. On 24 Dec every real day agreed; two seed days drift (D-051).
- **Exports match the screen:** `tests/financeExports.test.js`, `tests/dailySheetExports.test.js`.

## Open finance items

| ID | What | Who decides |
|---|---|---|
| D-036 | Void a wrong sale: built 28 Dec, waits for the migration | Owner (apply) |
| D-051 | **Sample history fills Finance.** About 99.5% of 2026 paid sales and most expenses are seed data (tagged, or posted from seed sheets); Bacoor shows a ₱553,567.76 loss year to date that is not real. Finance is not usable for real decisions until it is archived or filtered | Owner |
| D-052 | Six seed / QA tickets stuck at "for payment" | Owner |
| D-055 | Database gross leaves out refunded tickets; screen counts them | Owner (needs a migration) |
| D-056 | Finance review and books access is also granted by an ASA's *name* (Lucy, Luci, Robert), on screen and in the database | Owner |
