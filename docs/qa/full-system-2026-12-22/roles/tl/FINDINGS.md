# Team Lead (TL) — judged by looking at the screenshots (phone 390×844 and desktop 1280)

Harness: local, scripted backend, no real data. Reports: REPORT-phone.md, REPORT-desktop.md. Sheets: SHEET-phone-1..3.png, SHEET-desktop-1..3.png.

**Verdict: PASS for the UI layer.** 45 pages walked: 14 allowed, 31 correctly closed ("Lane closed"), 57 buttons clicked, 0 errors, 0 overflow, 0 raw text, on phone and desktop.

What a TL sees: bottom bar on phone (Carwash board · New car · Time clock · Detailing board · More); queue with Waiting / In progress / Final check counters; 3-step Add vehicle (Vehicle · Services · Review); Time clock; Attendance and register; My advances; Assigned work; Customers (view only); Detailing board; Planner; History.

Notes (not defects of the role's flow):
- N-TL-1 (S4) Tab bars clip the last tab on a phone ("Register" shows as "Regi…", CRM "Insig…"). They scroll, but nothing shows that.
- N-TL-2 (S4) A bookmarked `/operations/dashboard` shows "Lane closed" with a button, rather than taking the TL straight to the queue. `/operations/my-pay` silently opens the queue.
- N-TL-3 `/operations/sms` shows the same page as Customers (CRM).
- Red "Writes are disabled" toasts are the harness refusing writes, not app issues.
- The "QA Switch" chip is shown only on *.vercel.app and localhost (checked in code).
