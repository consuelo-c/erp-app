# Banquetes Consuelo C ERP

The ERP for a party rental business in Medellín. One name per concept: the code, the issues and the chat use these and no synonyms.

## Design

**Brand**:
The company's logo, colors, font, radii, voice and messages, kept in `consuelo-c/branding`. It knows nothing about the app and wins over it.

**Design System**:
The app's own tokens, components and layout rules, on top of the brand, specified in `DESIGN.md` (a map; the full text is in `.impeccable/design-full.md`) and built in the code. `DESIGN.md` wins over the code: a design change updates it first, and code that disagrees with it gets fixed. It wins over the canvas.
_Avoid_: style guide, UI kit

**Canvas**:
The Claude artifact "Consuelo C ERP Canvas", where the screens and printouts are drawn.
_Avoid_: mockups, design file

**Page**:
A canvas file of kind `page`, one per section of the app, found by its name.
_Avoid_: canvas screen

**Frame**:
One drawn screen or state on a page.
_Avoid_: artboard

**Screen**:
One route of the app, drawn in one or more frames.

**Listing**:
A screen that shows the records of one kind, one row per record: Pedidos, Cotizaciones, Cuentas de cobro, Productos, Conteos, Contactos, Caja, Efectivo, Nómina, Personal, Logins and Auditoría. A row opens its record's screen, or opens in place when the record has none. Reports are not listings, and neither are work sheets.
_Avoid_: list, list view, index, table

**Work sheet**:
A screen the operation works from for a day or a date range, read on a phone by a driver or the warehouse: Despachos and Alistar. It isn't a listing.
_Avoid_: report, board

**Printout**:
A printed sheet (order, quote, receipt, payroll slip), drawn in frames like a screen.

**Menu group**:
One of the seven groups the Sidebar and the phone menu list their screens under, each screen with one name and one address: Operación (Despachos, Pedidos, Cotizaciones, Alistar), Inventario (Productos, Conteos), Dinero (Cuentas de cobro, Caja, Efectivo), Horas, Personas (Personal, Nómina, Contactos), Reportes (Pérdidas y ganancias, Subalquiler, Auditoría) and Configuración. Ayuda sits outside the groups, in the Sidebar's footer.
_Avoid_: section, module, Ventas

**Horas**:
The menu group for worked hours, with three screens: Mi semana (the login's own week, open to every role), Por empleado (one employee's hours) and Equipo (everyone's week). Not the same as **Nómina**, which pays them.
_Avoid_: Mis horas, Planilla horas, Timesheet

**Bottom bar**:
The four screens a login reaches from the phone's bottom edge, the first four it can open of Despachos, Alistar, Efectivo, Horas (Mi semana), Conteos, Pedidos and Cotizaciones; «Más» opens the rest of the menu.
_Avoid_: tab bar

**Siguiente paso**:
The one button a despacho pins at the bottom of its screen for what comes next on the trip.
_Avoid_: next action, CTA

## Orders and quotes

**Priced document**:
A quote or an order: a client's snapshot, its lines at frozen prices, and the totals they make. An order adds its trips, its money and its status; a quote adds its validity.

**Descuento**:
A whole percentage off a **Priced document**'s products, never off its transport; its amount in pesos follows the lines as they change. A discount from before percentages is a fixed amount until the document is next saved.
_Avoid_: Rebaja, discount in pesos

**Otro producto**:
A line on a **Priced document** for something the company sells rather than rents (liquor, food), named and priced by hand. It is charged once, not per rental day, and never touches inventory.
_Avoid_: Generic product, catalog item

**Cobrar**:
Collecting an order's **Por cobrar** in one step: its Saldo and its deposit, each prefilled with what is pending, with one method and one save. It still records two separate movements, a Pago and a deposit.
_Avoid_: Cobro, which is a **Cobro por novedad**

**Depósito de garantía**:
What the client's pages call the order's deposit («Depósito de garantía acordado», «Depósito de garantía recibido»); staff say «Depósito». Same money.
_Avoid_: fianza

**Transportador externo**:
A carrier the company hires to move an order's products to or from the client. A carrier the client hires isn't one: that trip counts as the client's.
_Avoid_: Carrier the client hires

**Cotización cancelada**:
A quote closed because its client said they won't take the service. It's final: it can't be edited or become an order, only quoted again as a new quote. Not the same as one whose validity ran out (Vencida).
_Avoid_: anulada, rechazada

**Corrección de estado**:
The manager or the admin setting an order's status by hand to any other status, back or forward, to fix a status set by mistake; unlike a status change, it follows no order of steps and moves no money.
_Avoid_: Reversar estado, rollback

**Franja**:
The part of the day promised for an order's delivery or pickup when the order is taken: Mañana (8:00 a.m.) or Tarde (2:00 p.m.), never an exact time. Every role picks it in Pedidos; it's never set in Despachos.
_Avoid_: Jornada, turno, time slot

**Hora del conductor**:
The exact time set for an order's delivery or pickup in Despachos by a driver, the manager or the admin, replacing its **Franja**. Pedidos shows it but no role changes it there, and it stays when the trip moves to another date.
_Avoid_: Hora fija, driver time

**Temporada de vacaciones**:
The yearly break, around Christmas and New Year, when Pedidos and Cotizaciones take no orders or quotes whose event falls inside it; only the manager or the admin books an event there.
_Avoid_: Vacaciones colectivas, cierre de temporada, vacation period

## Contacts

**Documento**:
A contact's cédula or NIT: the number that identifies them, one contact per number. A contact who never gave one gets an automatic one until the real one is typed.
_Avoid_: ID, document number

**Dígito de verificación**:
The single digit a NIT carries after a hyphen (`811.022.351-7`), computed from the number. It belongs to the **Documento** but doesn't identify it: the number with or without it is the same contact.
_Avoid_: DV, security code

## Money

**Cuenta de cobro**:
A bill grouping one client's orders, paid in one payment for its whole balance. It holds no money of its own: its payment is recorded on each of its orders. Its orders take no Pago of their own, but can take a deposit, give it back and be charged for their incidents: none of that counts in the cuenta. Breakage may also be billed as a new order, on the same cuenta or a new one.
_Avoid_: invoice

**Fecha del servicio**:
The date a **Cuenta de cobro** bills for: the latest event date among its orders, cancelled ones included. It follows its orders; the day it was issued is not it.
_Avoid_: fecha de emisión, fecha de la cuenta

**Cuenta de cobro en contabilidad**:
A cuenta de cobro accounting already has: from day 11 of the month after its **Fecha del servicio** (the day is a setting), nothing it bills can change, for any role. Cancelling one of its orders is the only exception.
_Avoid_: cerrada, bloqueada, congelada

**Pagado**:
What an order's client has paid on it, net of what was given back. The deposit isn't in it.

**Saldo**:
What an order's client still owes: its total less Pagado.

**Por cobrar**:
What the client of an order still has to hand over: its **Saldo** plus the deposit agreed and not yet received. For an order on a **Cuenta de cobro** it's the pending deposit alone: the bill collects its Saldo.
_Avoid_: Cobro, total a cobrar

**Llave**:
The Bre-B key a client types in their bank's app to pay the company for an order, shown with its QR on the client's pages. A cuenta de cobro has none: it's paid to the bank account it prints.
_Avoid_: Clave, código Bre-B, key

**A favor del cliente**:
What the company holds for the client of a cancelled order: Pagado plus the deposit received. Every reader, the client included, sees it under this name.
_Avoid_: Saldo a favor, Saldo a su favor

**Entrega de efectivo**:
What a driver or Sales rep hands to a Sales rep or the manager in one go, out of their efectivo por entregar, recorded by whoever receives it, or by the manager or admin on their behalf. It moves money from one pocket to another, or to the drawer when the manager receives it, so it isn't income or expense. One from before one envelope per person may also have carried deposits: they left the giver with its cash.
_Avoid_: reconciliation, settlement

**Efectivo por entregar**:
The cash a driver or Sales rep holds, one envelope per person: the cash they've collected (payments and clients' deposits alike), plus what they received in entregas de efectivo, less what they gave back or paid out of it, less what they handed over, counting from their latest cuadre: what it counted, plus only what's dated after it. Cash recorded late with an earlier date stays out of every envelope: the count already saw it. Shown as «Tiene». Their page opens on their latest entrega given or cuadre, and lists whatever was recorded after it too, whatever its date. The manager and admin don't have one: they are the drawer.
_Avoid_: cash on hand, running balance, Depósitos de clientes

**Depósitos por devolver**:
The company's, one figure: the cash deposits of every order whose deposit hasn't been given back, less its refunds by any method. Guidance for what to keep aside, not anyone's envelope: the refund method is agreed with each client, so an entrega still starts at all of «Tiene».
_Avoid_: depósitos de clientes, depósitos en poder

**Cuadre**:
The manager or admin counting a person's cash. The difference with «Tiene» is recorded as an «Otro ingreso» or «Otro egreso» on their tab, and their page then opens on it, with what was counted. It settles everything dated before it, and on its own day what was recorded before it. It isn't an entrega de efectivo.
_Avoid_: arqueo, conciliación

**Vendido**:
What the company sold in a period: the totals of the orders whose delivery falls in it, paid or not, cancelled ones left out. Split into rental and transport.
_Avoid_: ventas, facturado

**Recaudado**:
What the company's clients paid it in a period, net of what it gave back, cancellation fees included and deposits left out. Not split into rental and transport.
_Avoid_: ingresos, cobrado

**Gastos**:
What the company paid out in a period to run itself, in five categories: Transporte (carriers included), Insumos, Salarios, Arriendo and Otros. Refunds and deposits given back aren't gastos.
_Avoid_: egresos, costos

**Cobro por novedad**:
What a client pays the company for an order's incidents, in new money or kept from the deposit. It isn't in Pagado and doesn't lower the Saldo; in a period it's counted apart from Recaudado.
_Avoid_: multa, penalty, damage fee

**Pérdidas**:
The replacement cost of the products an order's incidents left lost or unrecoverable, counted in a period whoever was responsible. Not cash, so not part of the result; what a client was responsible for and hasn't paid of it is «Sin cobrar».
_Avoid_: mermas, daños

**Money statement**:
The rows an order's money reads as (Total, Pagado, Saldo or A favor del cliente, its cuenta de cobro, the deposit agreed and received, what was charged for its incidents), the same for every reader.

## Inventory

**Count**:
A physical count of every unit of one product the company owns, sent by whoever counted it and applied to the inventory only when the manager or admin approves it, even one they counted themselves. An approved count is final: a wrong one is fixed by counting the product again.
_Avoid_: stocktake, audit

**Incident**:
Damage, loss or dirt found on an order's return, recorded once per order as rows: a product, a quantity, what happened to it (lost, unrecoverable, recoverable or dirty) and who is responsible for that row. Lost and unrecoverable rows subtract stock; dirty ones are charged to the client for cleaning. Anyone can add rows and edit those whose responsible party isn't set yet; once it's set, only the manager can change or remove that row. Removing a row gives its stock back, unless an approved count has fixed that product since the row was reported. Shown as «Novedad».
_Avoid_: pickup event, damage report, reversal

**Costo de reposición**:
What it costs the company to replace one unit of a product, set in the catalog. It values losses, never what a client is charged.
_Avoid_: costo, precio de compra

**Sub-lending**:
Renting from another rental business the products the company is short of for a period, when its orders hold more of a product on some day than the company owns. Shown as «Subalquiler».
_Avoid_: borrowing, «préstamo»

## Payroll

**Jornada**:
A day's ordinary hours, the first ones worked; what's worked past them is overtime.
_Avoid_: shift

**Recargo nocturno**:
A weekday hour within the jornada worked at night: paid as the surcharge only, since the hour itself is paid in the days worked.

**Recargo festivo**:
An hour within the jornada worked on a Sunday or festivo, by day or at night («Recargo nocturno festivo»): paid in full with its surcharge. A festivo's day stays among the days worked as the paid rest, and Sunday's is the descanso dominical.
_Avoid_: Hora extra festiva for hours within the jornada

**Hora extra**:
An hour worked past the jornada, by day or at night; on a Sunday or festivo it's a hora extra festiva, paid at its own rate.
_Avoid_: recargo

**Anular pago**:
Undoing a liquidación's payment, with a reason: Caja gets the payment's movimiento contrario on the payment's own day, and the liquidación goes back to borrador, to be corrected and paid again. It's the only way to correct a payroll payment.
_Avoid_: Corregir, for a payroll payment

**Semana**:
A liquidación's week number, the company's own count: one more than the previous week paid, starting again at 1 each year. It is not the week of the calendar year.
_Avoid_: week of the year

## Audit

**Nota**:
A dated remark left on a record (a contact, order, quote, employee, product, payroll or cash movement), signed with the employee who wrote it, or with the login's username when no employee is behind it. A record holds any number of them; the client never sees them. Only its author can change it, and only for three days after writing it; nobody deletes one.
_Avoid_: comment, the driver's note

**Observaciones para el cliente**:
The one text on a **Priced document** that its client reads, on their page and on the printout. It follows a quote into its order; a **Nota** never does.
_Avoid_: client notes, nota

**Event**:
The record of one change to a record, or one access to the app, by whom and when: what was saved, never edited or deleted. Listed in the «Auditoría» report; never the client's party, which is what «evento» means to the company's staff and clients.
_Avoid_: log, history, «evento» in the UI

**Launch**:
The first real order taken in production. From then on, production data is the company's record and is never deleted or truncated.
_Avoid_: go-live, release
