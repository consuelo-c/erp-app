---
name: Banquetes Consuelo C ERP
description: The working tool of an event rental business, carried between office, truck and warehouse.
colors:
  brand-yellow: '#FFD313'
  brand-yellow-hover: '#F2C500'
  brand-yellow-pressed: '#E0B600'
  brand-yellow-tint: '#FFFBEB'
  brand-ink: '#333333'
  neutral-0: '#FFFFFF'
  neutral-50: '#F7F7F7'
  neutral-200: '#E5E5E5'
  neutral-300: '#D4D4D4'
  neutral-400: '#A3A3A3'
  neutral-500: '#8A8A8A'
  neutral-600: '#6B6B6B'
  neutral-900: '#1E1E1E'
  success-fg: '#1B7F4B'
  success-bg: '#DCFCE7'
  warning-fg: '#B45309'
  warning-bg: '#FEF3C7'
  warning-border: '#FDE68A'
  error-fg: '#B3261E'
  error-bg: '#FEE2E2'
  info-fg: '#1D4ED8'
  info-bg: '#DBEAFE'
  teal-fg: '#0F766E'
  teal-bg: '#CCFBF1'
  violet-fg: '#6D28D9'
  violet-bg: '#EDE9FE'
  sand: '#7A5A2E'
  sand-hover: '#5E4321'
  sand-tint: '#F4ECDF'
typography:
  net:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '30px'
    fontWeight: 700
    lineHeight: 1.1
  total:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '22px'
    fontWeight: 700
    lineHeight: 1.2
  screen-title:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '26px'
    fontWeight: 700
    lineHeight: 1.15
  section-title:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '20px'
    fontWeight: 700
    lineHeight: 1.25
  amount:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '17px'
    fontWeight: 700
    lineHeight: 1.2
  button:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '17px'
    fontWeight: 700
    lineHeight: 1.2
  input:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.3
  body:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '15px'
    fontWeight: 400
    lineHeight: 1.45
  meta:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '12px'
    fontWeight: 600
    lineHeight: 1.3
  badge:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '12px'
    fontWeight: 600
    lineHeight: 1.2
  nav:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '12px'
    fontWeight: 400
    lineHeight: 1.2
rounded:
  sm: '6px'
  md: '8px'
  input: '10px'
  card: '12px'
  net: '14px'
  dialog: '16px'
  pill: '20px'
spacing:
  '1': '2px'
  '2': '4px'
  '3': '6px'
  '4': '8px'
  '5': '10px'
  '6': '12px'
  '7': '14px'
  '8': '16px'
  '9': '18px'
  '10': '20px'
  '11': '22px'
  '12': '24px'
  '14': '32px'
  screen-pad-x: '20px'
  field-gap: '14px'
  section-gap: '20px'
components:
  button-primary:
    backgroundColor: '{colors.brand-yellow}'
    textColor: '{colors.brand-ink}'
    typography: '{typography.button}'
    rounded: '{rounded.card}'
    padding: '16px'
  button-primary-hover:
    backgroundColor: '{colors.brand-yellow-hover}'
  button-primary-pressed:
    backgroundColor: '{colors.brand-yellow-pressed}'
  button-outlined:
    backgroundColor: '{colors.neutral-0}'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.card}'
    padding: '14px'
  button-disabled:
    backgroundColor: '{colors.neutral-50}'
    textColor: '{colors.neutral-400}'
  input:
    backgroundColor: '{colors.neutral-0}'
    textColor: '{colors.brand-ink}'
    typography: '{typography.input}'
    rounded: '{rounded.input}'
    padding: '12px 14px'
  card:
    backgroundColor: '{colors.neutral-0}'
    rounded: '{rounded.card}'
    padding: '14px 16px'
  chip:
    backgroundColor: '{colors.neutral-50}'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.input}'
    height: '44px'
    padding: '7px 14px'
  chip-selected:
    backgroundColor: '{colors.sand-tint}'
    textColor: '{colors.sand-hover}'
  badge:
    backgroundColor: '{colors.neutral-50}'
    textColor: '{colors.neutral-600}'
    typography: '{typography.badge}'
    rounded: '{rounded.pill}'
    padding: '3px 10px 3px 8px'
  list-action:
    backgroundColor: '{colors.brand-yellow}'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.input}'
    height: '44px'
    padding: '0 12px'
  sidebar:
    backgroundColor: '{colors.neutral-900}'
    textColor: '{colors.neutral-300}'
    width: '260px'
  modal:
    backgroundColor: '{colors.neutral-0}'
    rounded: '{rounded.dialog}'
    padding: '22px'
    width: '360px'
---

# Design System: Banquetes Consuelo C ERP

<!-- impeccable:design-map -->

Name: Banquetes Consuelo C ERP
Colors: primary: brand-yellow #FFD313; neutral: neutral-0 #FFFFFF; semantic: success-fg #1B7F4B; primary: brand-yellow-hover #F2C500; primary: brand-yellow-pressed #E0B600; primary: brand-yellow-tint #FFFBEB; primary: brand-ink #333333; interactive: sand #7A5A2E (+22 more in the sidecar)
Fonts: Work Sans (net, total, screen-title, section-title, amount, button, input, body, meta, label, badge, nav)
Type sizes: net 30px, total 22px, screen-title 26px, section-title 20px, amount 17px, button 17px, input 16px, body 15px, meta 13px, label 12px, badge 12px, nav 12px
Spacing: 1 2px, 2 4px, 3 6px, 4 8px, 5 10px, 6 12px, 7 14px, 8 16px, 9 18px, 10 20px, 11 22px, 12 24px, 14 32px, screen-pad-x 20px, field-gap 14px, section-gap 20px
Radius: sm 6px, md 8px, input 10px, card 12px, net 14px, dialog 16px, pill 20px
North Star: "The Dispatch Clipboard"
Rules:

- The Next Action Rule. Solid yellow marks an action to take, and nothing else.
- The Shape Rule. Controls (chips, segments, pages) are square-cornered at 10px; only status badges are pills.
- The Sand Rule. Selected means sand: a tint, a sand outline, dark sand text and a ✓. Links (anchors and `button.link`) are sand text with a yellow underline and the shared focus ring; blue is for information only.
- The Ink Floor Rule. Text on white is never lighter than Secondary Gray (#6B6B6B); Disabled Gray is for disabled things only.
- The Bold Number Rule. Money and quantities that matter are bold; the label beside them is not.
- The Border Holds Rule. Cards, chips and inputs are outlined by a 1.5px border (Hairline, or Control Gray #8A8A8A on controls), not a shadow: a soft shadow vanishes on a phone in sunlight.
  Elevation:
- Float: 0 8px 24px rgba(51, 51, 51, 0.16)
- Paper: 0 4px 20px rgb(0 0 0 / 15%)
  Don't:
- Don't put yellow text on white, or the logo on yellow.
- Don't set text on white lighter than #6B6B6B; #A3A3A3 is for disabled things.
- Don't outline a card with a shadow alone; shadows are for what floats.
- Don't add gradients, textures, illustrations, emojis or celebratory motion.
- Don't use blue or yellow for a link, or a pill for a control.
- Don't add a second accent color; teal and violet belong to the status ramp only.
- Don't use a hard-coded hex, size or radius in a component; use the token.
  Do:
- Do use solid yellow (#FFD313) only for the action to take; Confirmed is a pale yellow tint with a yellow border.
- Do give every control a resting fill, a 3:1 border, hover and pressed steps, and the shared focus ring.
- Do use a single choice of up to four options as a full-width segmented bar whose labels may wrap to two lines; more than four stay chips in a scrollable row.
- Do make every non-primary button outlined (white, the `--action-secondary-border` border, the card radius), Cancelar and Volver included; there is no text button. On a form, Cancelar and the save sit side by side at the right on desktop, each `--button-max-w` wide; on phones the save is on top, both full width.
- Do put one primary action per screen, at the end of the content, in the page flow, never pinned; full width on phones.
- Do make a next-step pair an outlined button plus the yellow primary, the same width, with the DOM in the same order: capped at 260px, the primary last, on the right; in a 2-column detail's right column on desktop, stacked with the primary on top, both filling the column; on phones stacked full width, primary on top. Dialogs stay a row, safe button first. A destructive confirm keeps yellow and names the act («Borrar marcas»), never «Sí», never red. Exceptions: a lone button, real alternatives («Guardar borrador / Pagar»), «Buscar» beside an input.
- Do label every field and group above it in 15px medium ink, 8px above the control and 24px between groups.
- Do keep taps at 48px, never under 44px.
- Do keep typed text at 16px so phones don't zoom.
- Do use the status ramp's pairs for order status, and the Brand's four pairs for messages.
- Do use the shared components and `app.css` tokens; a new value goes in `app.css` and here first.
  Navigation:
- Sidebar C (1024px and up): Night, 260px, sticky at the full viewport height. Logo on top, a scrolling accordion of sections, a pinned footer (avatar, name, «Ayuda», «Cerrar sesión»). The open section's pages hang from a 2px rail; the current page is a sand-tint chip with a sand mark on the rail. Several sections can stay open, remembered on the device. The phone's «Más» drawer uses the same accordion and footer at 48px rows.
- Bottom bar, mark B: icons over 12px labels; the current slot is a sand-tint block over the whole slot, its label semibold in Sand Hover. «Más» is current only when no other slot is.
- «⋯» B: a dropdown on every screen size, never a bottom sheet. Rows are 48px, in groups separated by hairlines (view, edit, money, notes, danger); danger is last, in the error color. A disabled row says why under its label. The list is capped to end clearly above the bottom bar and scrolls.
- Search form: one layout on every list, top to bottom: a «FILTROS» header with «Limpiar filtros» as a text link beside it (only while the URL carries a value for one of the form's fields; no frame, no background); Desde and Hasta in two equal columns at every width, with the clear-dates link («Ver todos», «Todas las fechas») as the eyebrow on Hasta's label on optional ranges only; the text search first, taking the free width, then selects and chips wrapping, a chip-only field shrinking to the chip, `--tap-min` tall; «Buscar» in the last row, right on desktop and full width on phones.
- Saved-filters chip: a pill in the sand tint on a list's count line, «Filtros guardados · Limpiar», shown whenever the list restored the filters remembered on the device, even with no rows; «Limpiar» drops them.
- Navigation tokens in `app.css`: `--sidebar-hover` (white 6%), `--sidebar-pressed` (white 8%), `--avatar-size` 32px, `--bar-item-min` 52px.
  Components (23): Buttons, Inputs and fields, Search form, Chips, Cards, Badges, Notices, Navigation (Sidebar, Bottom Bar, «⋯» menu), Navigation footer, Saved-filters chip, Next-step pair, Dialogs, Detail list, Sortable table header, Signature: Punch tile, Primary Button, Outlined Button, Field, Chip, Card, Status Badges, Warning Notice, Bottom Bar
  Map: GLOSSARY.md
  Map: src/app.css
  Map: src/lib/components/
  Full: .impeccable/design-full.md (read a section when you need its detail)
