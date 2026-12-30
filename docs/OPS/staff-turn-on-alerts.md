# Staff: turn on alerts (D-053), message to send

Why a person must do it: a phone only receives alerts after its owner taps **Allow** in the browser. No one can do that for them, and an alert subscribed from any other device would reach nobody. The app now asks once, by itself, the next time a staff member opens it (`autoPrompt`, 30 Dec). This message just tells them what to tap.

**Who:** 45 of 46 active staff (the Owner is done). Priority: Team Leads and Branch Admins at Bacoor, Batangas, Dasmariñas and Imus, then the 3 assistant owners and the Operations Lead.

```
Hi team! Para makarating sa inyo ang alerts ng floor (may kotse na naghihintay, ready for payment, void request):

1. Buksan ang Hakum app sa phone: https://www.hakumautocare.com (mag-sign in gaya ng dati).
2. May lalabas na "Stay on top of the floor". Pindutin ang "Enable alerts", at pagkatapos ay "Allow" sa tanong ng browser.
3. iPhone: kailangan munang i-install. Sa Safari, Share > "Add to Home Screen", buksan ang Hakum mula sa Home Screen, saka gawin ang step 2.
4. Kung pinindot mo ang "Not now" o nawala ang tanong: sa itaas ng app, hanapin ang "Push alerts" (bell) button at pindutin ang Enable.
5. Gawin ito isang beses sa bawat phone.

Salamat po!
```

**Check who is done** (read-only, counts only, run it in the Supabase SQL editor):
Query: `select coalesce(branch_slug,'(all)') branch, role, count(*) active, count(*) filter (where exists (select 1 from push_subscriptions ps where ps.user_id=staff_profiles.id)) enrolled from staff_profiles where is_active group by 1,2 order by 1,2;`

**Counted 31 Dec:** 1 of 46 enrolled (the Owner, 3 devices). The earlier "3 of 46" counted devices.
