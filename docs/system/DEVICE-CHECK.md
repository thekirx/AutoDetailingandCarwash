# Device check (people, before each release)

Browsers can't fake an iPhone home-screen app, real push delivery, a real SMS or a screen reader, so a person runs these on real devices. About 30 minutes. While you hold the phones, Claude watches the database side: notification log, push sends, SMS provider answers. Tick each box and add the device and app version.

**Test customer:** Joax Cuady, car DB4135, the owner's own number. **Branch:** Bacoor (and Batangas for the second pass).

## 1. Install and sign in
- [ ] **iPhone:** Safari → hakumautocare.com → Share → Add to Home Screen. Open from the icon: no Safari bar, Hakum splash, sign-in works.
- [ ] **Android:** Chrome → Install app. Open from the icon, then sign in.
- [ ] **Desktop/laptop:** Chrome or Edge, staff sign-in (Owner and Branch Admin).
- [ ] **Tablet at the counter:** Branch Admin POS fits without sideways scrolling.
- [ ] **Shop TV:** `/queue/bacoor/tv` fills the screen and the clock and cars update without touching it.

## 2. Push opt-in
- [ ] Customer → More → Notifications → turn push on. iPhone asks permission only from the home-screen app.
- [ ] Staff (TL, Branch Admin, Owner) → turn on staff alerts.
- [ ] Turning push off stops new pushes (send one test event).

## 3. One car through the day (Claude drives the staff side; you watch the phones)

| Step | Customer phone: in-app | Customer phone: push | Customer phone: SMS (exactly one) | Staff phones |
|---|---|---|---|---|
| Ticket created (Queued) | ☐ | ☐ | ☐ | TL ☐ |
| Washing | ☐ | ☐ | ☐ | — |
| Final check | ☐ | ☐ | ☐ | — |
| Sent to payment | ☐ | ☐ | ☐ | Branch Admin ☐ |
| Paid / done | ☐ | ☐ | ☐ | — |
| Daily Sheet submitted | — | — | — | Owner ☐ |
| Maintenance reminder (due today) | ☐ | ☐ | ☐ | — |
| Booking reminder | ☐ | ☐ | ☐ | — |

For each step, check that the message names the right car, branch and step. Tapping the push opens the right screen. No duplicate SMS.

## 4. Screen reader spot check
- [ ] **NVDA (Windows), staff:** queue, POS checkout, Daily Sheet submit. Headings, button names and errors are read aloud.
- [ ] **VoiceOver (iPhone), customer:** home, car tracker, booking. The current step is announced and buttons are named.

## 5. Result
Device / OS / browser versions, failures (with a screenshot from the phone) → `docs/system/DEFECTS.md`.
