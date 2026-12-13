# services

All business logic lives here, one file per module (`orders.ts`, `payroll.ts`, …).

The rule (with the rest in [`.claude/rules/server.md`](../../../../.claude/rules/server.md)):

- A service takes `(input, actor)` and knows nothing about transport: no cookies, no `locals`, no `Request`. The same function serves a SvelteKit route today and an MCP server or a webhook tomorrow.
- Routes are a thin transport: they resolve the `Actor`, call the service and render. They don't compute totals, validate dates or decide state transitions.
- Every function a route calls opens with `requireRole(actor, POLICIES.<key>)` on the key of what it does (a route may guard with a narrower one; `orders.ts`' `getOrderRequote` drafts a quote, so it takes `quotes`), and validates its input with Zod. A helper exported only for a sibling service's guarded function (a statement builder, a draft, as `quotes.ts`' `quoteLinkStatements` and `freshDraft`) takes no guard of its own; the by-token readers behind the client's pages have no actor.
- Orders and quotes are priced documents: what they share (the client's snapshot, the frozen lines, the money columns, the audited insert and edit, the timeline, an edit's diff, the client link) lives in `priced-documents.ts`, a factory each calls once with its table's config. Imports run one way, orders → quotes → core: the core imports neither. Roles stay in the services: the core takes no policy and checks no role.
- `requireRole` is its only throw: a read returns `null` for a missing record (or `{ missing: … }` where the page tells cases apart), a write refuses it with `messageRefusal('… no existe')`, and a refusal is a `SaveResult` refusal from `../result.ts`; the route turns them into 404 and `fail(400)`.
- Lists use `../query.ts` (`optional`, `searchTextSchema`, `containing`, `foldedSql`, `paginate`).
- A detail read a ticket touches returns `allows`, each action's `null` or Spanish refusal, by the same rule its write refuses with.
- Every write goes through `auditedInsert` / `auditedUpdate` (`../audit.ts`), and their statements run in a single `db.batch()`, so the row and its `events` row can't drift apart.
- An order's money is read only through `order-money.ts`' statement (`money` on `getOrderDetail` and `getPublicOrder`): screens render its rows, `paymentOffer` (`$lib/payment-offer.ts`) and the payment checks read its `concepts`. Payments are recorded through `payments.ts` (the `/pagos` form); a cuenta de cobro takes no payments of its own, and paying it writes one «Pago» per order. `stock.ts` is the only writer of `products.total_quantity`; `payroll-freeze.ts` says what a PAID run closes.
