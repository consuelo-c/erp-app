# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

An installable PWA (`static/manifest.json`, standalone, `lang: es`) served from a Cloudflare Worker at <https://app.consueloc.com>. Mobile web, not native.

## Users

Staff of Banquetes Consuelo C, an event rental business in Medellín. It rents furniture and tableware for any event that needs extra furniture, funerals and business meetings as much as parties. One login can hold several roles (`src/lib/roles.ts`):

- **ADMIN**: owns the setup (logins, numbering, closed-date overrides) and can do everything else. Office, tablet or desktop.
- **MANAGER**: runs the business day to day: corrects order status, books the vacation season, counts the cash drawer, reviews inventory, runs payroll and reports. A senior person. Office, tablet or desktop.
- **SALES**: takes orders and quotes (often while the client is on the line), manages contacts, cuentas de cobro and receivables, and receives cash handovers. Office, tablet or desktop.
- **DRIVER**: delivers and picks up orders, sets the hora del conductor in Despachos, collects payments and deposits, hands over cash, counts inventory. Phone, outdoors, in and around trucks.
- **WAREHOUSE**: gets products ready by date and counts inventory. Phone, in the warehouse.

Clients aren't users of the app, but they read two public, tokenized pages: `mi-pedido` and `mi-cotizacion` (their order or quote, the Llave and its QR to pay).

## Product Purpose

The company's ERP: orders and quotes (priced documents), dispatch, inventory counts and incidents, payments, the cash envelopes and drawer, cuentas de cobro, timesheets and payroll, contacts, reports. It replaces spreadsheets and chat threads with one record.

Success means two things, weighted equally:

- **Fast capture.** Sales takes an order or quote while the client is still on the phone; a driver records a payment or a time in seconds.
- **Exact records.** Every peso and every item can be traced: envelopes, the drawer, cuentas de cobro and counts reconcile without outside spreadsheets.

It has been in production since November 23, 2026; production data is the company's record. Phases 44–54 reworked its look and navigation (the palette and Design System, controls, buttons, badges, the Sidebar and phone menu, one detail layout, one search form, shared page widths, accessibility and performance) without changing what it does.

## Positioning

Built for this one company, in its own words (`GLOSSARY.md`: Franja, Novedad, Cuadre, Entrega de efectivo, Cuenta de cobro en contabilidad…) and its own rules: frozen prices on priced documents, one cash envelope per person, accounting freezes from a set day of the month, a vacation season only the manager books. It isn't a generic ERP and shouldn't read like one.

## Operating Context

- Office (ADMIN, MANAGER, SALES) on tablets and desktops, often on the phone with a client.
- Field (DRIVER) on phones, outdoors in sunlight, often one-handed, between deliveries and pickups.
- Warehouse (WAREHOUSE, DRIVER) on phones, counting and readying stock.
- Printouts: order, quote, receipt, cuenta de cobro, payroll slip. Document titles in UPPERCASE.
- Clients get links to their order or quote, mostly opened on phones from WhatsApp. The pages speak to them as «tú», show the Bre-B payment under the totals, and say plainly when a quote has expired and offer to renew it on WhatsApp.
- Type is never smaller than 12px, and controls have a visible border and focus ring; no state is shown by dimming.
- Planning: screens and printouts are drawn on the Claude canvas ("Consuelo C ERP Canvas"); the Design System in code wins over the canvas, and the Brand wins over both.

## Capabilities and Constraints

- Every role sees only what its policies allow; navigation is filtered by role (`src/lib/navigation.ts`). The Sidebar and the phone menu list seven groups (Operación, Inventario, Dinero, Horas, Personas, Reportes, Configuración); on a phone a bottom bar holds the first four screens the login can open.
- Every screen has one name and one address; every list shows 50 rows a page.
- Every screen has a clear way back («Volver», or «Cancelar» on a form) and one next step, at the end of its content; «Cobrar» takes a saldo and a deposit in one save.
- Terminology is fixed by `GLOSSARY.md`: one name per concept, no synonyms in UI, code or issues.
- UI copy is Spanish (Colombian); everything else (code, docs, issues) is English.
- Business-rule warnings are soft: they advise and let the user continue ("Puedes continuar igual"); errors block only what really can't proceed.
- Single production environment; `main` deploys to production.

## Brand Commitments

The Brand lives in `consuelo-c/branding` (`README.md`, `tokens.json`, `assets/`) and wins over the app. A brand value is changed there first, never in the app alone. Binding points:

- Calligraphic «Banquetes Consuelo C» logotype and ornate «C» mark; the logo never sets text and never sits on yellow.
- Voice: Colombian Spanish, «tú», plain and direct, the company's own words, no exclamation marks, buttons are verb + object («Guardar pago»).
- Numbers: COP with dot thousands and no decimals ($1.180.000), a true minus (−$104.000), «2:00 p.m.», «vie 14 ago 2026», « · » as a joiner, ✓ ⚠ × glyphs, no emojis.
- Yellow only means act or selected: the primary action and what is chosen, never a status, text or decoration.
- Type pair: Fraunces for titles only, Public Sans for everything else, numbers included.
- Messages: four types (success, warning, error, info), saying what happened or what to do in one or two short sentences.

## Evidence on Hand

- `GLOSSARY.md`: the domain language.
- `consuelo-c/branding`: logo files, tokens, voice and message rules.
- The Claude canvas: drawn screens and printouts per section.
- `scripts/catalog.sql` and `scripts/sample-data.sql`: the real product catalog and sample data for local development.
- No testimonials, metrics or case studies; don't invent them.

## Product Principles

1. **The record is sacred.** Money and stock must reconcile; a screen never hides where a number comes from, and irreversible actions say so plainly.
2. **Fast where the call is live.** Order and quote capture is designed for someone talking to a client at the same time.
3. **Obvious for the field.** Driver and warehouse screens work for people who aren't comfortable with software, on a phone, outdoors.
4. **The company's words, nobody else's.** Glossary terms and the Brand voice everywhere, no generic ERP jargon.
5. **Advise, don't block.** Warnings explain and let the user continue; only a real impossibility stops them.

## Accessibility & Inclusion

- Baseline WCAG 2.2 AA.
- Low digital literacy among field staff (drivers, warehouse): one clear action per step, plain labels, no hidden gestures.
- Outdoor, sunlit, one-handed phone use for drivers: high contrast, large tap targets, key actions within thumb reach.
- The manager is a senior person: readable text sizes and comfortable targets on office screens too; don't rely on small or low-contrast text.
