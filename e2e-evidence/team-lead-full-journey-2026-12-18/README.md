# Team Lead full journey screenshots

Mobile viewport: 390 × 844 CSS px.

Captured from the local production build using synthetic local API fixtures. The create action was intercepted: it mocked a vehicle and two booking-line responses, confirmed both lines share one visit group and their prices total ₱600, then continued with synthetic ticket status fixtures. No live Supabase reads or writes were made. This verifies the local UI/request contract, not a live UAT transaction.

1. Vehicle details
2. Service and package selection
3. Review before ticket creation
4. Waiting and crew assignment
5. In progress
6. Final check
7. For payment and POS handoff

The Branch Admin / Super Admin completes checkout in POS. Team Lead queue actions stop at Send to payment.
