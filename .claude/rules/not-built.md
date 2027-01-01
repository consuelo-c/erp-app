---
paths:
  - 'src/**'
  - 'migrations/**'
---

# Never built

- No VAT or tax fields, no email password recovery, no dark theme.
- Rental is by far the business's main focus. Goods sold or food made for a client go on an order as «Otro producto» lines, never as a module of their own. No marketing page or public signup, no payment gateway, no invoicing, and nothing WhatsApp beyond plain `wa.me` links.
- No PDF library: printing is CSS (`@page`). The one exception is the cuenta de cobro's «Descargar PDF» (`src/lib/server/pdf.ts`): still the CSS print page, rendered by Cloudflare Browser Rendering; no PDF library is added.
- No separate carrier, provider or employee-identity table: providers are `contacts` with `services`, an employee is a contact. What the company pays a carrier is a `CARRIER_PAYMENT` outflow, never subtracted from the order total.
- Nothing in [`erp-planning:deferred.md`](https://github.com/consuelo-c/erp-planning/blob/main/deferred.md): no table, column, route, key or dependency for it.
