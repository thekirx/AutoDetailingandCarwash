# G0 — is the build under test live?  PASS (22 Dec 2026)

| Evidence | Value |
|---|---|
| Commit under test | `fec95edf` (pushed 2026-12-22T16:29:54+08:00) = `origin/main` |
| `https://www.hakumautocare.com/version.json` | `{"version":"mxyg1vsl","builtAt":"2026-12-22T08:31:22.338Z"}` = 16:31:22 Manila, 1 min 28 s after the push |
| `https://hakumauto.vercel.app/version.json` | identical version string → same deployment on both domains |
| Live chunk `OperationsPages-By_57S3g.js` | contains "Start with the top car" (new Team Lead subtitle, `src/pages/TeamLeadQueuePage.jsx:294`) |
| Response headers (main domain) | CSP, Permissions-Policy `geolocation=(self)`, Referrer-Policy present; see P1/headers.md |

Both domains share ONE Supabase project, so the preview domain is not a sandbox (D1).
