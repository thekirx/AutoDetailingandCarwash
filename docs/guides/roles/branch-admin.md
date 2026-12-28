# Branch Admin

**Home:** `/operations/pos`  
**Shell:** CommandShell (branch-scoped)  
**Device:** Desktop / laptop; tablet OK

## Nav (sidebar)

Carwash Queue (read) · Detailing Schedule (read) · Team Planner (no Cash advance board) · Point of Sales · Financials · Catalog & Inventory · Employees · Customers (create / modify) · My advances · Payslips · History · System & Data (Audit log only)

No Floor Board. Contract: `docs/OPS/RBAC-MATRIX.md`.

## Daily flow

1. POS open — ring wash / merch / packages. A birthday free line needs the customer’s code typed in. The counter does not display the code. A ticket that already has a promo voucher keeps the discounted amount; the sale consumes one voucher use.  
2. Bookings — detailing pipeline is read-only (no new job, no stage move). Queue is read-only. Customers can be created and modified.  
3. Catalog & Inventory — restock arrivals (`Merch & Sellables`) and `Sunday Recon` (blocked when SA locks inventory)  

4. Attendance exceptions  
5. **POS → Daily sheet** — expenses, crew pay, float, counted cash → Submit  
6. After SA/ASA approve — release cash pay to crew  
7. **Wrong sale?** POS → Today’s sales → **Ask to void**, write the reason. The Owner or an assistant owner approves it (you get a notice). Not possible once Finance accepted that day’s sheet: ask Finance to return it first (D-036).  

## Must never see

All-branch finance write, SA people RBAC for other branches, Data Center (SA), Queue edit (denied by design).

## Notify

- Cash advance requested, then the approval code → your phone (Enable alerts). Type that code on the Daily Sheet before giving cash.  
- Sheet approved / returned → your phone  
- Void approved / rejected → your bell, with the note  
See [docs/qa/PUSH-CHECKLIST.md](../../qa/PUSH-CHECKLIST.md).
