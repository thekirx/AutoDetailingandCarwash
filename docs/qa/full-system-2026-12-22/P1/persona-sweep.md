# Persona sweep — main domain, public pages — 2026-12-22T13:49:55.732Z

Target https://www.hakumautocare.com. 19 persona×page runs (6 personas: slow-4G Android, iPhone, desktop, 1080p TV, 320px phone, tablet). Humanised typing/scroll/Tab. **Read-only guard:** every non-GET request aborted at the network layer; password fields never touched; no login attempted.

**35 issues** across 19 runs. Chromium engine only (WebKit/Firefox not installed).

| Persona | Page | Kind | Sev | Detail |
|---|---|---|---|---|
| teamlead-iphone | /operations/login | touch | S4 | 3 tap targets under 40px: Hakum Auto Care ho / Sign in to your ac / Back to site |
| teamlead-iphone | /queue/bacoor | touch | S4 | 3 tap targets under 40px: Home / Cookie Policy / Privacy Policy |
| teamlead-iphone | /signin | touch | S4 | 8 tap targets under 40px: Create an account / Team member? Use t / Back to site / Terms / Privacy / Cookies |
| teamlead-iphone | /signin | layout | S4 | 1 clipped text elements |
| customer-android-slow4g | /signup | touch | S4 | 7 tap targets under 40px: Sign in / Back to site / Terms / Privacy / Cookies / Cookie Policy |
| customer-android-slow4g | /signup | layout | S4 | 1 clipped text elements |
| customer-android-slow4g | /signin | touch | S4 | 8 tap targets under 40px: Create an account / Team member? Use t / Back to site / Terms / Privacy / Cookies |
| customer-android-slow4g | /signin | layout | S4 | 1 clipped text elements |
| customer-android-slow4g | /book | touch | S4 | 17 tap targets under 40px: Contact form / Aftercare shop / Brand collabs / Complaints / Bacoor / Batangas |
| customer-android-slow4g | /book | layout | S4 | 1 clipped text elements |
| owner-desktop | /book | layout | S4 | 1 clipped text elements |
| owner-desktop | /signin | console | S3 | 7 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| owner-desktop | /signin | network | S3 | 7 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| teamlead-iphone | /signin | console | S3 | 7 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| teamlead-iphone | /signin | network | S3 | 7 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| small-phone-320 | /signin | touch | S4 | 7 tap targets under 40px: Create an account / Team member? Use t / Back to site / Terms / Privacy / Cookies |
| small-phone-320 | /signin | layout | S4 | 1 clipped text elements |
| small-phone-320 | /signup | touch | S4 | 6 tap targets under 40px: Sign in / Back to site / Terms / Privacy / Cookies / Cookie Policy |
| small-phone-320 | /signup | layout | S4 | 1 clipped text elements |
| small-phone-320 | /operations/login | touch | S4 | 3 tap targets under 40px: Hakum Auto Care ho / Sign in to your ac / Back to site |
| owner-desktop | /signup | console | S3 | 1 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| owner-desktop | /signup | network | S3 | 1 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| small-phone-320 | /queue/bacoor | touch | S4 | 2 tap targets under 40px: Home / Cookie Policy |
| tablet-768 | /signin | touch | S4 | 8 tap targets under 40px: Dismiss launcher h / Create an account / Team member? Use t / Back to site / Terms / Privacy |
| tablet-768 | /signin | layout | S4 | 1 clipped text elements |
| tablet-768 | /operations/login | touch | S4 | 3 tap targets under 40px: Hakum Auto Care ho / Sign in to your ac / Back to site |
| customer-android-slow4g | /signup | console | S3 | 1 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| customer-android-slow4g | /signup | network | S3 | 1 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| tablet-768 | /queue/bacoor | touch | S4 | 3 tap targets under 40px: Dismiss launcher h / Home / Cookie Policy |
| customer-android-slow4g | /signin | console | S3 | 7 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| customer-android-slow4g | /signin | network | S3 | 7 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| tablet-768 | /signin | console | S3 | 7 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| tablet-768 | /signin | network | S3 | 7 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| small-phone-320 | /signin | console | S3 | 7 console errors, first: Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector |
| small-phone-320 | /signin | network | S3 | 7 failed GETs, first: https://www.hakumautocare.com/api/customer-auth-lookup |
| teamlead-iphone | /queue/bacoor | summary | info | loaded interactive in 822ms; inputs 0; write attempts blocked 0 |
| customer-android-slow4g | /book | summary | info | loaded interactive in 4418ms; inputs 0; write attempts blocked 0 |
| owner-desktop | /book | summary | info | loaded interactive in 790ms; inputs 0; write attempts blocked 0 |
| shop-tv-1080p | /queue/bacoor/tv | summary | info | loaded interactive in 995ms; inputs 0; write attempts blocked 0 |
| owner-desktop | /signin | summary | info | loaded interactive in 1033ms; inputs 2; write attempts blocked 7 |
| owner-desktop | /operations/login | summary | info | loaded interactive in 1620ms; inputs 2; write attempts blocked 0 |
| teamlead-iphone | /operations/login | summary | info | loaded interactive in 1091ms; inputs 2; write attempts blocked 0 |
| shop-tv-1080p | /queue/bacoor | summary | info | loaded interactive in 959ms; inputs 0; write attempts blocked 0 |
| teamlead-iphone | /signin | summary | info | loaded interactive in 823ms; inputs 2; write attempts blocked 7 |
| owner-desktop | /signup | summary | info | loaded interactive in 1058ms; inputs 1; write attempts blocked 1 |
| small-phone-320 | /queue/bacoor | summary | info | loaded interactive in 704ms; inputs 0; write attempts blocked 0 |
| customer-android-slow4g | /signup | summary | info | loaded interactive in 4169ms; inputs 1; write attempts blocked 1 |
| customer-android-slow4g | /signin | summary | info | loaded interactive in 4573ms; inputs 2; write attempts blocked 7 |
| tablet-768 | /queue/bacoor | summary | info | loaded interactive in 605ms; inputs 0; write attempts blocked 0 |
| small-phone-320 | /operations/login | summary | info | loaded interactive in 1446ms; inputs 2; write attempts blocked 0 |
| tablet-768 | /signin | summary | info | loaded interactive in 688ms; inputs 2; write attempts blocked 7 |
| tablet-768 | /operations/login | summary | info | loaded interactive in 966ms; inputs 2; write attempts blocked 0 |
| small-phone-320 | /signin | summary | info | loaded interactive in 870ms; inputs 2; write attempts blocked 7 |
| small-phone-320 | /signup | summary | info | loaded interactive in 802ms; inputs 1; write attempts blocked 0 |
