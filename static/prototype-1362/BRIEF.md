# PROTOTYPE, throwaway — ticket #1362

Three design directions for the Banquetes Consuelo C ERP, one standalone HTML page each, all showing the same component sheet. Served by the dev server at `http://localhost:5173/prototype-1362/<file>.html`. Never merged.

## Brief (from #1361)

- Users: office staff (ADMIN, MANAGER, SALES) on tablets and desktops, often on a call with a client; field staff (DRIVER, WAREHOUSE) on phones, outdoors in sunlight, one-handed. The manager is a senior person.
- Mood: elegant, sober, tasteful (how the company's clients describe it: brides, baby showers, product launches, anniversaries).
- Trade-off: clarity, dressed elegantly. A button, a text field and an unselected toggle are told apart at a glance and pass contrast outdoors. Elegance comes from type, palette and spacing, never from faint lines or low contrast.
- Limits: only the logo is fixed (`logo-ink.svg`, `c-logo-ink.svg` in this folder) and it never sits on yellow. Light theme only. Type never under 12px. Every control has a visible border and a focus ring on `:focus-visible`. No state is shown only by dimming (no opacity for disabled/inactive). WCAG 2.2 AA. Field controls at least 48px tall.
- Printouts take the new typeface but stay mostly black on white.

## The component sheet (identical content in every direction, Spanish UI copy)

Each page is one self-contained HTML file: inline `<style>`, CSS custom properties for every token at the top of `:root` (named like `--color-...`, `--font-...`, `--radius-...`, `--space-...`), Google Fonts `<link>` allowed, no framework, a few lines of vanilla JS only for the toggles, tabs and popup. Width: a centred column ~960px, readable on a 390px phone too.

Sections, in this order, each with a small section heading:

1. **Header**: the logo (`logo-ink.svg`), a direction name and a one-line description of the direction, and the palette swatches (name, hex, role) plus the typefaces with a sample line.
2. **Type scale**: screen title (26px «Pedido 1.204»), section title (20px «Productos»), body (15px), label (13px), the net amount (30px «$1.180.000»), an amount (17px «−$104.000»), a meta line «vie 14 ago 2026 · 2:00 p.m. · Laureles».
3. **Buttons**: primary «Guardar pago», outlined «Cancelar», outlined «Volver», a danger action «Anular pedido», a disabled primary (shown by color and a line, not opacity), a button with a Lucide-style inline SVG icon «Nuevo pedido», and a 48px field-size pair «Marcar como entregado» / «Cobrar». Show hover, pressed and focus states (a row labelled with the state, using classes to force the look).
4. **The key test, side by side in one row**: a text field «Nombre del cliente» (empty, with placeholder), an unselected toggle/choice chip «Recogida», a selected chip «Entrega», a switch off, a switch on, and an outlined button «Agregar producto». They must be told apart at a glance.
5. **Form**: labels above fields; text input (empty, filled, focus, error «Escribe un teléfono de 10 dígitos.»), a select «Franja» (Mañana/Tarde/Noche), a textarea «Notas», a money input «$ 250.000», a date input, a number stepper (− 12 +), radio group «Forma de pago» (Efectivo / Transferencia / Bre-B), checkboxes, a segmented control «Pedido | Cotización», a search field «Buscar contacto», and the pair Cancelar / Guardar pedido at the end.
6. **Table**: a list of 6 orders with columns Pedido, Cliente, Fecha, Estado (badge), Total (right-aligned, tabular figures), with one row hovered; status badges for Cotización, Confirmado, En ruta, Entregado, Recogido, Anulado (each distinguishable without color too: a glyph or text). Pagination below («1–50 de 312», previous/next).
7. **Alerts**: success «✓ Pago guardado.», warning «⚠ Este producto está agotado para esa fecha. Puedes continuar igual.», error «× No se pudo guardar el pedido. Revisa los campos marcados.», info «La cotización vence el vie 14 ago 2026.». Each with a glyph and text, not color alone.
8. **Toggles and tabs**: switches with labels («Incluye transporte», «Cliente frecuente»), tabs «Resumen | Productos | Pagos», a card with a detail list (term/value pairs) and a «⋯» menu button.
9. **Popup**: a button «Contar» opens a modal dialog «Conteo · Mantel blanco redondo» with one number field and Cancelar / Guardar conteo; also show the dialog statically open in the sheet so it's visible without clicking.
10. **Mobile strip**: a 390px-wide framed mock of a driver's screen: title, an order card with address and amount, and two 48px buttons within thumb reach at the bottom.
11. **Printout snippet**: a small white "paper" block: «COTIZACIÓN» title, two lines of items, a total, in the new typeface, black on white.

At the very bottom, a fixed pill bar (visually distinct, dark, small) linking to the three directions: A · B · C, the current one highlighted; ← and → keys move between them (not while an input is focused). Files: `a-ivory-gold.html`, `b-charcoal-champagne.html`, `c-classic-serif.html`.
