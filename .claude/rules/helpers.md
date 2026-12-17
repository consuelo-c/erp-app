---
paths:
  - 'src/**'
---

# Helper rules

Each of these is the only implementation of what it names: extend it, never write a second one.

- `payment-offer.ts`: which payments an order, a cuenta de cobro or a liquidación offers, and the check of a posted one.
- `orders.ts`: order totals, and `isLegalTransition` for status changes.
- `priced-draft.ts`: the state the order and quote forms share.
- `payroll.ts`: settlement calculations.
- `receivable-freeze.ts`: when a cuenta de cobro stops changing.
- `franja.ts`: a trip's Franja and its time.
- `phone.ts`: `normalizePhone`. `format.ts`: pesos, numbers, and `fold` for every search.
- `offline.ts`: everything kept on the phone. The service worker caches only the shell, never a data response.
