# erp-app

SvelteKit app for Banquetes Consuelo C, a party rental business in Medellín, deployed as a Cloudflare Worker.

- [Branding](https://github.com/consuelo-c/branding)
- [Design Artifact](https://claude.ai/artifact/TBE5f1FaBxQJxkKwncJspg)
- [`GLOSSARY.md`](GLOSSARY.md)
- [Issues/tickets](https://github.com/consuelo-c/erp-app/issues)
- [Milestones/Phases](https://github.com/consuelo-c/erp-app/milestones) (Ignore closed phases)

> [!IMPORTANT]
> We use the [Matt Pocock Skills](https://github.com/mattpocock/skills/) to plan and execute work and tasks

## Always

- **Claude takes the work from a branch to a green pull request; the developer merges.** Claude branches, commits, pushes, creates issues and pull requests, and runs `npm run test`, `lint`, `typecheck` and `db:generate`, as the `allow` list in `.claude/settings.json` permits. Never `gh pr merge`, a force push, a push to `main`, or deleting an issue (the `deny` list). npm install, wrangler writes, `db:reset`, priorities and board moves stay the developer's: propose the exact command and wait for the developer to say it ran. Issue bodies are written out in full, never compressed by a skill
- **Language.** Everything in English: chat, code, docs, `README.md`, issues, comments, specs, pull requests and commits. Spanish only in the app's user-facing UI. Closed issues and old pull requests stay as they are
- **Scope.** Build what the ticket needs to work end to end, glue included; a feature or screen another ticket or a later phase owns gets a stub, not an implementation
- **No project state here or in Claude Code memory.** The plan and the state live in the issues: maps, specs and tickets
- **No ADRs or decision documents in the repo.** A decision lives in its issue's resolution comment; `GLOSSARY.md` is the only document a decision updates, and only for its terms
- **Search** with `rg` and `fd`, instead of `grep` and `find`; outside this repo add `-u` (`--no-ignore`)

> [!NOTE]
> We used to use the [`erp-planning`](https://github.com/consuelo-c/erp-planning/) repo for planning, but it is now archived

## When to read what

- **Sessions** — every one is launched with `caffeinate -i claude --permission-mode auto` (`caffeinate -i` keeps the Mac from idle sleep mid-run, but it still sleeps with its lid closed; project settings can't turn it on; without it, `defaultMode` is `default` and a startup hook warns). Grilling asks with AskUserQuestion, one question per call, the recommended option first. The archive is read-only: the guard hook denies any write to a local `erp-planning` clone
- **Building a phase** — the workflow in [Agent skills](#agent-skills): `/wayfinder` → `/to-spec` → `/to-tickets` → `/implement-spec`. Asked to build a phase any other way, suggest it
- **Starting a ticket** — its spec (the parent issue) and the decisions on the phase map; extending a frozen phase's code, its `erp-planning:phase-NN/planning.md` (the phase found through its `Phase NN` milestone), after the code
- **Building a screen** — only the canvas pages (`project/<page>`, read with the Artifact tool) of the screens its issue names; ask before reading another of the same phase (in an `/implement-spec` run, build without it and say so)
- **Finding a gap, ambiguity, error or contradiction in the planning** — in an `/implement-spec` run, see [Agent skills](#agent-skills); otherwise ask the developer
- **Creating an issue** — [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md)

## Stack

- D1 (binding `DB`) and R2 (binding `BUCKET`), declared in `wrangler.jsonc`. A single environment: `main` is production
- Drizzle is only used to generate migrations (`src/lib/server/db/schema.ts` → `migrations/`); they are applied with `wrangler d1 migrations apply`

## Folder structure

Where things live and which helper to reuse. What a screen or service does is read in its code, then in its spec issue or, for a frozen phase, its `planning.md`.

- `src/routes/` — the public pages: `/` (the landing: logo, employees' entry, WhatsApp), `/login`, `/logout`, `/sesion` (the shell's session JSON), `/mi-pedido/[token]` and `/mi-cotizacion/[token]` (the client's pages, reached only through the link the company sends). `/pagos`, the one payment form: an order's Cobrar / devolver / Cobro por novedad / Otro concepto, a cuenta de cobro's payment, a liquidación's «Pagar», and Caja's own movements (`PaymentFields.svelte`, shared; `volver.ts`, where a save returns to). `/novedades` (the `(app)` one section for incidents: list, `nueva`, `[id]`), the routes Pedidos and Despachos both link to `(app)/` is the shell, session required, one folder per section of the menu; route IDs inside carry the group: `resolve('/(app)/logins/[id]', …)`. Printouts render outside the shell through `+page@.svelte`
- `src/hooks.server.ts` — the session cookie into `locals.user` (an `Actor`, or null), sliding its expiry; the public pages' no-referrer, no-index, no-store headers
- `src/app.css` — the Design System's tokens, base and text roles, and the layout wrappers (`.form-stack`, `.chip-row`, `.detail-list`, `.screen__action`)
- `src/routes/(app)/OrderDetail.svelte` — the order detail Pedidos and Despachos share; `PaymentNotice.svelte`, the «Pago registrado» notice a payment's return shows; `PaymentList.svelte`, an order's payments
- `src/lib/components/` — the Design System's components in Svelte, keeping its BEM class names; only the ones a screen uses. Icons are `static/icons.svg`, the system's sprite
- `src/lib/*.ts` — pure, outside `server/` so forms recalculate as they're typed:
  - `payment-offer.ts` — the one policy of payments: `paymentOffer` (what an actor may record on an order in its state, or why not), `checkPosted` (a posted payment against that offer), `receivablePaymentOffer`, `payrollPaymentOffer`, `splitCollected`, `PAYMENT_MODES`
  - `datetime.ts` — every Bogotá date and time: `getTodaysDate`, formatting, Monday-to-Sunday week and month arithmetic, the typed a.m./p.m. clock
  - `form-errors.svelte.ts` — the one way forms show a refusal: `createFormErrors(() => form)` (`of`, `banner`, local clearing), `provideFormErrors`, `FormBanner` first in a `novalidate` form, `withBannerScroll` wrapping `use:enhance`; `Field`, `Choice` and `ClockField` clear their own error on edit
  - `phone.ts` — `normalizePhone`, the only normalizer, on save; `formatPhone`
  - `format.ts` — pesos, numbers, receipt numbers, `formatPesosInWords`; `fold`, accents and case off, for every search
  - `labels.ts` — every enum value's Spanish label
  - `navigation.ts` — the menu tree, filtered by role (`getMenu`), and the bottom bar's slots (`getBarSlots`); `getPageNumbers`
  - `settings.ts` — `SETTINGS`: each key's module, label, unit and Zod schema
  - `roles.ts` — `ROLES`, `Role`, and `POLICIES`: each capability's roles, the key every guard and menu page names (`Policy`)
  - `orders.ts` — `calculateOrderTotals`; `isLegalTransition`, the only rule for status changes; `nextOperationalStatus`, `isEditableStatus`, `isIncidentReportable`
  - `priced-draft.ts` — the state the order and quote forms share (`PricedDraft`): the client, its picking and notes (`pickClient`, `pickNewClient`), the lines (`FormLine`), `draftTotals` and the posted part (`orderPayloadPart`, `quotePayloadPart`)
  - `payroll.ts` — `calculateSettlement`, `deriveRates`, and the typed-text parsers both sides share
  - `dispatch.ts` — `receivableLine`, Despachos' «Entregar cuenta de cobro Nº N» instruction; its tile filters (`filterDispatchRows`, `isEveryTileTicked`, `ALL_DISPATCH_FILTERS`)
  - `offline.ts` — Despachos' offline copy: `fetchJson`, `readDispatchCache` (its only reader), `clearDispatchCache`; the products checklist, ticks kept on the phone per order and status (`readChecklist`); Despachos' tile filters, saved on the phone (`readDispatchFilters`); Alistar's copy, the last report loaded whatever its date (`readProductsToReadyCache`)
- `src/lib/server/` — `actor.ts` (`Actor`, `requireRole`, `hasAnyRole`, `hasCashTab`); `platform.ts` (`getDb`, `getEnv`); `result.ts` (`SaveResult` and its refusals: `refusal`, `fieldsRefusal`, `invalid`, `messageRefusal`); `query.ts` (lists' `optional`, `searchTextSchema`, `containing`, `foldedSql`, `paginate`; `withThisWeek`, a list opening on this week, and `getThisWeek`); `posted-json.ts` (`readPostedJson`); `audit.ts` (`auditedInsert` / `auditedUpdate`: audit columns and the `events` row, as statements for one `db.batch()`); `password.ts`; `session-cookie.ts`; `public-token.ts` (`createPublicToken`, `publicTokenSchema`: the client links' key); `markdown.ts` (`renderHelp` and `renderTerms`, the only HTML `{@html}` takes); `overtime.ts` (`deriveOvertime`); `order-changes.ts` (an edit's diff); `timeline.ts` (which events each role sees); `list-filters.ts` (lists' filters kept in a cookie); `note-actions.ts` (every screen's `agregarNota` / `cambiarNota`); `chosen-employee.ts`
- `src/lib/server/services/` — business logic, one file per module; its `README.md` has the rule. The only rules for what they name: `payments.ts` (the payment forms' reads, `getPaymentForm` and its cuenta and liquidación siblings, and `recordPayment`, the only writer of an order's or cuenta's payment from `/pagos`; its offer from `payment-offer.ts`), `stock.ts` (the only writer of `products.total_quantity`: `openingStock`, `adjustStock`, `setStock`; and «did stock move?», `hasStockMovedSince` / `hasStockBeenFixedSince`), `payroll-freeze.ts` (what a PAID run closes: `findOwnPaidPeriods` for an employee's hours, `findLatestPaidRunEnd` for festivos), `cash.ts`' `hasCashEnvelope` / `hasActiveCashEnvelope` (who has an «Efectivo por entregar»), `cash.ts`' `movementStatements` (every insert into `cash_movements`), `orders.ts`' `MODIFIED_AFTER_STAGING_AT`, `inventory.ts`' `queryAvailability` and `HELD_LINES_SQL` (availability: what the orders holding stock leave), `isStale`, `reversalBlock` and `getUnitsOnRent`, `receivables.ts`' `findEligibleOrders` and `canJoin`, `order-money.ts`' `buildMoneyStatement` (the money statement: every reading of an order's money, its rows and each payment concept's pending, limit and refusal), `cash-handovers.ts`' `getCashStatement` (a person's envelope, «Tiene», opening on their latest entrega given or cuadre), `notes.ts` (the only way to write a nota: `noteStatements`, `firstNoteStatements`; `hasNotesSql` for lists, `readNotes` for a thread; the author's employee id and name frozen in the nota's `attributes`, no foreign key). `priced-documents.ts` is the priced-document core shared by orders and quotes (imports run orders → quotes → core): `pricedDocuments(config)`, one call per table, the shared client and line schemas, and `withLineTotals`; it checks no role. `public-orders.ts` is the client's side: no actor, no writes
- `src/lib/server/db/` — `schema.ts`, Drizzle, source of `migrations/`; `memory-d1.ts`, the tests' D1 over `node:sqlite`
- `src/service-worker.ts` — the PWA shell cache, never a data response (hence `paths.relative: false`)
- `migrations/` — generated SQL; append-only since launch (see `.claude/rules/schema.md`)
- `scripts/` — `settings-defaults.sql`, `catalog.sql`, `sample-data.sql`, `wipe-d1-if-squashed.js` (a manual tool no workflow runs)
- `.github/workflows/` — `verify.yml` (PRs), `deploy.yml` (merge to `main`); `.husky/` — `pre-commit`, `commit-msg`; `.claude/` — the allow and deny lists and the hooks; `docs/agents/` — the issue tracker, triage labels and domain docs the Agent skills read

## Agent skills

Per phase: `/wayfinder` (the phase map and its decisions, canvas included) → `/to-spec` (the spec issue) → `/to-tickets` (its tickets) → `/implement-spec` (AFK) → the developer merges. One-off work: `/triage` → `/implement`.

- **Ticket size.** Tickets that touch the same screen or service, and only make sense together, are one ticket.

### Issue tracker

GitHub Issues in `consuelo-c/erp-app`; phase specs and tickets hang from the phase map. See `docs/agents/issue-tracker.md`.

### Triage labels

The two categories and five states, only on one-off issues. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.

### Running `/implement-spec`

These override the skill's defaults:

- **Sequential, in this tree.** One ticket at a time, each in a fresh implementer subagent using `/tdd`, working in this tree on the integration branch: no worktrees, no merger subagents.
- **Gaps.** A ticket that hits a gap, ambiguity or contradiction in the planning stops without committing, posts the question as a comment on the spec issue, and sends a push notification; it and the tickets it blocks wait, the rest go on. The developer's answer is recorded on the spec issue.
- **Checks.** Each ticket runs the full `npm run test` and `npm run typecheck` before its commit; the pre-commit hook lints its files. The full `npm run lint` and the browser checks run once, after the last ticket and before `/code-review`'s fixes; each ticket lists the screens it leaves for that pass.
- **Finishing.** After `/code-review` and its fixes, the PR body is written with `/pr`, closing the spec and every ticket; push, open the PR, and watch CI until it's green. The developer merges.

## Hard rules

In [`.claude/rules/`](.claude/rules/), one file per area; Claude Code loads each only when working on the files its `paths` names, and one without `paths` (`git.md`) in every session.
