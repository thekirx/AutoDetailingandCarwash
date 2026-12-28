# Per-role UI walk — summary (generated 2026-12-23T03:36:51.123Z)

Local harness: scripted backend, every write refused. One role at a time, phone (iPhone 13) and desktop (1280). FAIL = broken page, wrong access, blank page or crash. WARN = accessibility or console warnings. This proves the **UI layer per role**; live data, real clock-in, POS sale, Daily Sheet, payroll and notifications are BLOCKED until staging exists.

| Role | id | Pages walked | Open | Closed | Phone FAIL / WARN | Desktop FAIL / WARN | Buttons clicked | Judged by screenshots |
|---|---|---|---|---|---|---|---|---|
| Owner / Super Admin | `boss` | 45 | 45 | 0 | 0 / 1 | 0 / 2 | 834 | [judgement](boss/FINDINGS.md) |
| Assistant Super Admin | `asa` | 45 | 40 | 5 | 0 / 0 | 0 / 1 | 716 | [judgement](asa/FINDINGS.md) |
| Branch Admin | `admin` | 45 | 22 | 23 | 0 / 0 | 0 / 3 | 396 | [judgement](admin/FINDINGS.md) |
| Operations Lead | `opslead` | 45 | 25 | 20 | 2 / 0 | 2 / 1 | 392 | [judgement](opslead/FINDINGS.md) |
| Team Lead | `tl` | 45 | 14 | 31 | 0 / 0 | 0 / 0 | 114 | [judgement](tl/FINDINGS.md) |
| Sales | `sales` | 45 | 9 | 36 | 0 / 0 | 0 / 0 | 130 | [judgement](sales/FINDINGS.md) |
| Crew | `crew1` | 45 | 8 | 37 | 0 / 0 | 0 / 0 | 24 | [judgement](crew1/FINDINGS.md) |
| Detailer | `detailer` | 45 | 8 | 37 | 0 / 0 | 0 / 0 | 68 | [judgement](detailer/FINDINGS.md) |
| Marketing | `marketing` | 45 | 12 | 33 | 0 / 0 | 0 / 0 | 172 | [judgement](marketing/FINDINGS.md) |
| Video Editor | `video` | 45 | 8 | 37 | 0 / 0 | 0 / 0 | 42 | [judgement](video/FINDINGS.md) |
| Investor (read-only) | `investor` | 45 | 9 | 36 | 0 / 0 | 0 / 0 | 170 | [judgement](investor/FINDINGS.md) |
| Customer | `customer` | 12 | 12 | 0 | 0 / 0 | 0 / 0 | 44 | [judgement](customer/FINDINGS.md) |
