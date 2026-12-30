---
name: Banquetes Consuelo C ERP
description: The working tool of an event rental business, carried between office, truck and warehouse.
colors:
  brand-yellow: '#FFD313'
  brand-yellow-hover: '#F0C000'
  brand-yellow-pressed: '#DDAE00'
  brand-yellow-tint: '#FFF6D1'
  ink: '#4A4038'
  ink-soft: '#655A50'
  ink-deep: '#2E2620'
  white: '#FFFFFF'
  ivory: '#FCFCFA'
  sand: '#ECE8E0'
  line: '#7E7366'
  line-soft: '#DAD4CA'
  placeholder: '#6E655B'
  bronze: '#7A5800'
  control-hover-bg: '#ECE8E0'
  success-fg: '#2C6A34'
  success-bg: '#E6F2E3'
  warning-fg: '#7A4B00'
  warning-bg: '#FFF0C7'
  error-fg: '#A3281C'
  error-bg: '#FCE9E4'
  info-fg: '#1F5A85'
  info-bg: '#E3EEF6'
  copper-fg: '#8A3F12'
  copper-bg: '#F8E8DC'
  teal-fg: '#1D5E5A'
  teal-bg: '#DFF0EC'
  plum-fg: '#5E3A6E'
  plum-bg: '#EEE6F2'
typography:
  net:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '30px'
    fontWeight: 600
    lineHeight: 1.1
  screen-title:
    fontFamily: "'Fraunces', Georgia, serif"
    fontSize: '26px'
    fontWeight: 600
    lineHeight: 1.15
  total:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '22px'
    fontWeight: 600
    lineHeight: 1.2
  section-title:
    fontFamily: "'Fraunces', Georgia, serif"
    fontSize: '20px'
    fontWeight: 600
    lineHeight: 1.25
  amount:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '17px'
    fontWeight: 600
    lineHeight: 1.2
  button:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '17px'
    fontWeight: 700
    lineHeight: 1.2
  input:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.3
  form-label:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '16px'
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.45
  meta:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '12px'
    fontWeight: 600
    lineHeight: 1.3
  badge:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '13px'
    fontWeight: 700
    lineHeight: 1.2
  nav:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '12px'
    fontWeight: 400
    lineHeight: 1.2
rounded:
  sm: '6px'
  md: '10px'
  input: '6px'
  card: '16px'
  net: '16px'
  dialog: '16px'
  pill: '999px'
  round: '50%'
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
  space-section-above: '28px'
  screen-pad-x: '20px'
  control-gap: '10px'
  field-gap: '14px'
  section-gap: '20px'
components:
  button-primary:
    backgroundColor: '{colors.brand-yellow}'
    textColor: '{colors.ink}'
    typography: '{typography.button}'
    rounded: '{rounded.sm}'
    padding: '16px'
  button-primary-hover:
    backgroundColor: '{colors.brand-yellow-hover}'
  button-primary-pressed:
    backgroundColor: '{colors.brand-yellow-pressed}'
  button-outlined:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.sm}'
    padding: '16px'
  button-outlined-hover:
    backgroundColor: '{colors.control-hover-bg}'
  button-outlined-pressed:
    backgroundColor: '{colors.line-soft}'
  button-disabled:
    backgroundColor: '{colors.sand}'
    textColor: '{colors.ink-soft}'
  input:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    typography: '{typography.input}'
    rounded: '{rounded.input}'
    height: '48px'
    padding: '12px 14px'
  card:
    backgroundColor: '{colors.white}'
    rounded: '{rounded.card}'
    padding: '14px 16px'
  chip:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.pill}'
    height: '48px'
    padding: '7px 14px'
  chip-selected:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
  switch:
    backgroundColor: '{colors.sand}'
    rounded: '{rounded.pill}'
    height: '32px'
    width: '56px'
  switch-on:
    backgroundColor: '{colors.brand-yellow}'
  badge:
    backgroundColor: '{colors.sand}'
    textColor: '{colors.ink-soft}'
    typography: '{typography.badge}'
    rounded: '{rounded.pill}'
    padding: '3px 10px 3px 8px'
  list-action:
    backgroundColor: '{colors.brand-yellow}'
    textColor: '{colors.ink}'
    rounded: '{rounded.input}'
    height: '44px'
    padding: '0 12px'
  pagination-item:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.input}'
    height: '44px'
    padding: '0 10px'
  pagination-current:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.white}'
  sidebar:
    backgroundColor: '{colors.ink-deep}'
    textColor: '{colors.sand}'
    width: '260px'
  drawer:
    backgroundColor: '{colors.ink-deep}'
    textColor: '{colors.sand}'
    rounded: '{rounded.dialog}'
  bottom-bar:
    backgroundColor: '{colors.ink-deep}'
    textColor: '{colors.sand}'
    typography: '{typography.nav}'
    height: '52px'
  bottom-bar-current:
    backgroundColor: '{colors.brand-yellow}'
    textColor: '{colors.ink}'
    rounded: '{rounded.net}'
  action-menu:
    backgroundColor: '{colors.white}'
    textColor: '{colors.ink}'
    rounded: '{rounded.card}'
    padding: '4px'
  modal:
    backgroundColor: '{colors.white}'
    rounded: '{rounded.dialog}'
    padding: '22px'
    width: '360px'
---

# Design System: Banquetes Consuelo C ERP

The brand (`consuelo-c/branding`) wins over this file, and this file wins over the code (see **Design System** in `GLOSSARY.md`). `src/app.css` holds the tokens as custom properties, `src/lib/components/` builds the components, and `.claude/rules/ui.md` states the rules that code review checks. A design change lands here first.

## Overview

**Creative North Star: "The Dispatch Clipboard"**

The ERP is a working tool carried between the office, the truck and the warehouse. Like a clipboard on a delivery run, it must read at a glance in sunlight, in one hand, by someone who is not at ease with software, and still hold every peso and every chair exactly. Everything on a screen is either the record or the next thing to do with it. The brand is "Marfil y oro": warm white, espresso ink and bronze, elegant and sober, as the company's clients describe it.

The page is warm white (Ivory) under white cards and fields, in espresso ink. Yellow is the company's color and means one thing at a time: the action to take, or what is selected. It fills the primary button and the list actions, it is the check inside a selected choice, the track of a switch that is on and the active menu item; it is never text on a light ground and never a status. Each kind of control has its own shape, so a person tells them apart without relying on color: a button is a solid block with a ledge, a text field is a flat white well, a choice is a pill, a switch says «No» or «Sí». Screens are dense but not cramped: a plain label over every field, large tap targets, one primary action at the end of the content. Events range from weddings to funerals, so nothing is festive: no decoration, gradients, illustrations or celebratory motion.

On a phone the app is one column over an espresso bottom bar. From a 1024px container width an espresso sidebar takes over navigation. Every screen fills one shared column, centered at 1120px. Printouts are sheets of paper drawn on screen and printed as they are: black on white, in the same two typefaces.

**Key Characteristics:**

- Ivory page, white cards and fields, espresso ink; yellow only for the next action or a selection
- Fraunces for titles only, Public Sans for everything else, numbers included
- Selected means a solid ink pill with a yellow ✓; links are bronze with a bronze underline; blue is information only
- A button is a block with an ink border and a ledge that sinks when pressed; a text field is a flat white well; disabled is sand, dashed and struck through
- Every control keeps a visible border and the shared double focus ring
- No text under 12px on screen, and no opacity to show a state
- One primary action per screen, in the page flow, never pinned
- Every screen fills the same column; every long list pages at 50 rows

## Colors

Espresso ink on warm white, with one bright accent and one bronze for what is interactive, plus muted semantic pairs. The whole palette is the brand's; the app reads it through the semantic tokens in `app.css`, never the palette names.

### Primary

- **Consuelo Yellow** (#FFD313, `--brand-yellow`): the action to take and the selection mark. The fill of primary buttons, list actions, the active menu item, the on-track of a switch, the ✓ in a selected choice or tick box. Never text on a light ground (1.5:1) and never a status. Hover is **Hover Yellow** (#F0C000); pressed is **Pressed Yellow** (#DDAE00).
- **Yellow Tint** (#FFF6D1, `--surface-highlight`): a soft surface for a highlighted block, a done punch tile and the hover or keyboard row in a picker.

### Interactive

- **Bronze** (#7A5800, `--link`): link text and the outer ring of the focus. Hover turns a link to Ink.
- **Line** (#7E7366, `--control-border`, `--field-border`): the border of every resting control and the empty ring of a choice (4:1 on white). Never text.
- **Control fills:** White (`--control-bg`) at rest, **Sand** on hover (`--control-hover-bg`), **Line Soft** pressed (`--control-pressed-bg`).

### Neutral

- **Ink** (#4A4038): body text, text on yellow, form labels, the border and ledge of a button, a selected choice's fill.
- **Ink Soft** (#655A50): hints, meta lines, table captions and disabled text. The lightest text allowed on white.
- **Placeholder** (#6E655B, `--text-placeholder`): the hint inside an empty field.
- **Ink Deep** (#2E2620, `--surface-sidebar`): the sidebar, the phone's bottom bar and its «Más» sheet. Its text is Sand, strong text White, muted text Line Soft.
- **Ivory** (#FCFCFA, `--surface-page`): the page.
- **Sand** (#ECE8E0, `--surface-subtle`): table headers, the back button and «⋯» toggle, disabled fills, a toneless badge, code and quote blocks.
- **Line Soft** (#DAD4CA): card borders and row dividers.
- **White** (#FFFFFF): cards, fields, modals, outlined buttons.

### Semantic pairs

Text on a fill of the same hue, muted: success (#2C6A34 on #E6F2E3), warning (#7A4B00 on #FFF0C7), error (#A3281C on #FCE9E4), info (#1F5A85 on #E3EEF6). Money in is success green (`--income`), money out is error red (`--expense`).

### Order status ramp

An order's status is a badge with its own muted pair and one symbol, so color is never the only signal: Confirmado ● (info), Separado ▣ (copper, #8A3F12 on #F8E8DC), En ruta de entrega ➜ (teal, #1D5E5A on #DFF0EC), Entregado ✓ (success), En ruta de recogida ↩ (plum, #5E3A6E on #EEE6F2), Completado ◆ (Ink on Sand), Cancelado × (error, never struck through). No status is yellow. Quotes and counts reuse the success ✓, warning !, info i and error × badges.

### Named Rules

**The Next Action Rule.** Yellow means act or selected. Solid yellow marks what to do next, and a yellow ✓ marks what is chosen; if a yellow element is neither, it is wrong.

**The Selection Rule.** Selected means a solid ink pill with a yellow ✓, on a choice, a client row or a tick box. An unselected choice is a white pill with an empty ring. A link is bronze text at 600 with a 2px bronze underline. Blue never marks a link or a selection.

**The Ink Floor Rule.** Text on white is never lighter than Ink Soft (#655A50) and a placeholder never lighter than #6E655B; disabled things use the same ink, struck through.

**The Full Contrast Rule.** Opacity never shows a state. An inactive, reversed or cancelled record stays at full contrast and says so with a badge or a line of text; a disabled control says so with its sand fill, dashed border and strike.

## Typography

**Fonts:** Fraunces 600 (the only weight loaded) for titles, Public Sans (variable, 100 to 900) for everything else, numbers included, both self-hosted as WOFF2 in `static/fonts/` with `font-display: swap`, and `Georgia, serif` and `system-ui, sans-serif` as fallbacks. No third custom font: code in help pages, the audit report and the Markdown editor uses the system monospace (`--font-mono: ui-monospace, monospace`), which loads nothing. Sentence case for titles, buttons and labels; printout titles in UPPERCASE, as the brand says.

### Hierarchy

The screen scale runs from 12px to 30px. The `--text-*` sizes are 12, 13, 14, 15, 16, 17, 18, 19, 20, 22 and 30px; the roles below are the ones in use.

- **Net** (Public Sans 600, 30px, 1.1, `--type-net`): the one figure a screen exists to show, such as a cash net or a payroll total.
- **Screen title** (Fraunces 600, 26px, 1.15, `--type-screen-title`): the screen header and bottom-sheet titles.
- **Total** (Public Sans 600, 22px, 1.2, `--type-total`): document and section totals.
- **Section title** (Fraunces 600, 20px, 1.25, `--type-section-title`): sections within a screen, modal and popup titles; 28px above and 10px below.
- **Amount** (Public Sans 600, 17px, 1.2, `--type-amount`, lining and tabular figures): money in a row, and order numbers and totals in lists (the `.figure` class).
- **Button** (Public Sans 700, 17px, 1.2, `--type-button`): button text. An outlined button is 600.
- **Input** (400, 16px, 1.3, `--type-input`): every typed field, at 16px so phones do not zoom.
- **Form label** (500, 16px, 1.3, `--type-form-label`, ink): the label of a field and the legend of a choice group.
- **Body** (400, 16px, 1.45, `--type-body`): running text, detail rows, help prose.
- **Navigation** (600, 14px on the phone sheet, 15px on the sidebar): section rows; page rows are 400.
- **Meta** (400, 13px, 1.4, `--type-meta`): secondary lines in Ink Soft, facts joined with « · »; a disabled action's reason.
- **Label** (600, 12px, `--type-label`): table headers and captions in Ink Soft.
- **Badge** (700, 13px, `--type-badge`): status badges. Field hints (italic) and field errors (600, red) are 12px too.
- **Nav** (400, 12px, `--type-nav`; 600 when current): bottom-bar labels.

Printouts use their own scale (9.5px to 20px, `--print-*`), sized for a half-letter sheet. They are paper, not screen, so the floor below does not apply to them.

### Named Rules

**The 12px Floor Rule.** No text on screen is smaller than 12px (`--text-label`). A smaller size needs a new token, and there is none.

**The Sans Figure Rule.** Every number (money, order numbers, totals) is set in Public Sans, lining and tabular so columns line up; Fraunces never sets a digit that is not part of a title.

## Layout

- **Shell.** Below a 1024px container width: one column, the screen above a sticky bottom bar. From 1024px: a 260px dark sidebar, sticky at the full viewport height, and no bottom bar. A skip link («Saltar al contenido», yellow) is the first thing Tab reaches.
- **The shared column.** `Screen` and `ScreenHeader` pad their content 20px each side (`--screen-pad-x`) and center it at 1120px (`--content-max-w`). Every screen fills that column, forms included; no screen sets its own width. A narrower block inside a screen, such as the profit-and-loss stat grid (720px), is the one kind of exception.
- **Header.** 56px from the top, a 36px round back button in Sand, the title, then the actions slot (the «⋯» menu) at the right.
- **Spacing.** A 2px-based scale (2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 32px). Fields stack 14px apart (`--field-gap`), sections 20px (`--section-gap`), side-by-side controls 10px (`--control-gap`). A form label sits 8px above its control; choice groups are 24px apart.
- **Wrappers.** Layout uses the classes in `app.css`: `.form-stack`, `.chip-row`, `.detail-list`, `.screen__action`, `.order-detail`.
- **Actions.** A screen's primary action sits at the end of the content, in the page flow, never pinned. A form's buttons go in `.screen__action`: stacked full width on phones with the save on top; from 1024px a row at the right, each button up to 260px (`--button-max-w`), the save last. The DOM follows that order, so Tab reaches Cancelar first. A detail screen's next step uses `NextStep`.
- **Detail layout.** An order's detail (`.order-detail`) is one column on phones; from 1024px a grid of the content and a 360px side column, 24px apart, with the next step in the side column, stacked primary on top and filling it.
- **Pagination.** Every paginated list shows 50 rows a page (`PAGE_SIZE` in `src/lib/server/query.ts`) and ends with `Pagination`, 16px below the list.
- **Targets.** 48px (`--tap-min`) for taps: detail rows, text fields, modal and next-step buttons, choices, menu rows, the «⋯» toggle, «Buscar». A tick box is 24px with a 48px hit area drawn outside it, so a table row does not grow. Never under 44px: list actions, icon buttons, page numbers, sidebar rows. Chips and the switch are 48px.
- **Breakpoints.** A 1024px container query for the shell, the action row, the detail layout and the next step; 1280px for wide forms (orders, payroll); a 639px media query puts «Buscar» at full width; 744px for the client's public pages.

## Elevation & Depth

Flat. What sits on the page is outlined by a border; a button gets its depth from the ledge, not a blur. Only what floats over the page (modals, popups, menus, help callouts, the product picker, drawers and bottom sheets) casts a shadow, over a 35% black scrim (`--scrim`) for the modal ones. A text field has a small inset shadow that makes it a well. Printouts on screen are lifted like paper and lose their shadow in print.

**Shadow Vocabulary**

- **Float** (`0 8px 24px rgb(46 38 32 / 16%)`, `--shadow-dialog`): everything that floats, tinted with espresso.
- **Ledge** (`0 3px 0 var(--ink)`, `--button-ledge`): the solid block under a button. Pressed, the button moves down 3px and the ledge goes.
- **Well** (`inset 0 2px 3px rgb(74 64 56 / 14%)`, `--field-shadow`): inside a text field.
- **Paper** (`0 4px 20px rgb(0 0 0 / 15%)`, `--shadow-paper`): printouts previewed on screen.

### Named Rules

**The Border Holds Rule.** Cards are outlined by a 1.5px Line Soft border, and controls by a 1.5px Line border, not a shadow: a soft shadow vanishes on a phone in sunlight. Shadows are for what floats.

## Shapes

Each kind of control has its own shape, so a button, a field, a choice and a switch are told apart without color. A **button** is a solid block with 6px corners, a 2px ink border and the ledge. A **text field** is a white well with 6px corners and a lighter 1.5px Line border. A **choice** is a pill (999px). A **switch** is a pill track with a round thumb. Other radii: 6px for small marks, tick boxes and pagination, 10px for notices and navigation rows, 16px for cards, the net figure's block, the current bottom-bar slot and dialogs (sheets round their top corners only), round for the back button, the «⋯» toggle, the avatar and the ring of a choice. Status badges are pills with a 1px border in their text color.

Borders are 1px for dividers and badges, 1.5px (`--border-w`) for fields and cards, 2px (`--border-w-strong`) for buttons, choices, tick boxes, switches, emphasized states and the top rule of a detail list.

The focus ring is one token, `--focus-ring`: a 2px page-color gap and a 2px bronze ring, drawn as a `box-shadow` so it follows the corners, shown on `:focus-visible` only; a button keeps its ledge under it. An invalid field adds a red border and a 2px red outline on focus.

Icons are Lucide line icons (24 grid, 2px stroke, `currentColor`) from one sprite, `static/icons.svg`.

## Components

### Buttons

A solid block you can press, full width on phones, so the next step is hard to miss. `Button` has two variants and no text button.

- **Primary:** yellow fill, 2px ink border, ink text, 700 17px, 16px padding, 6px radius, the Ledge. Hover: Hover Yellow. Pressed: Pressed Yellow, and the button sinks 3px while the ledge goes.
- **Outlined:** every other button, Cancelar and Volver included. White fill, the same ink border and ledge, ink text at 600. Hover: Sand fill. Pressed: Line Soft fill.
- **Sizes:** `xl` (18px text, 17px padding) for the one action of a field screen; `md` (16px, 14px); `sm` (13px, 9px); `inline` for a button that sits in a line.
- **Width:** full width on phones; up to 260px from 1024px.
- **Focus:** the shared focus ring over the ledge, on both variants.
- **Disabled:** sand fill, a dashed Line border, Ink Soft text struck through, no ledge, never faded.
- **A destructive confirm** keeps the yellow fill and names the act («Borrar marcas»), never «Sí»; there is no red button.
- **Icon button:** a white 44px block (48px for `lg`) with the same ink border, ledge and states, and 6px radius.
- **Button face:** `.button-face` in `app.css` gives the same block to a screen that builds its own buttons (the product picker, Alistar tabs, the closed-day toggle, new-staff candidates, incident results). The selected Alistar tab is an ink block.
- **List action:** a compact yellow button on a list row: 44px tall, 6px radius, no border, 600 15px, the primary's hover and pressed yellows, the focus ring; its label is cut at 20 characters.

### Inputs and fields

- **Field:** a form label (500 16px ink) 8px above the control, then an italic 12px hint in Ink Soft or a 600 12px error in red. An optional aside (a 12px link such as «Todas las fechas») sits at the right of the label's line.
- **Text controls** (`Input`, `Select`, `Textarea`, `SearchInput`, `ClockField`, the quantity stepper, the Markdown editor): a flat white well, a 1.5px Line border (`--field-border`, lighter than a button's ink), the inset Well shadow, 6px radius, 48px tall, 16px text, 12px × 14px padding, no ledge. The placeholder is `--text-placeholder`. Focus: the shared ring on `:focus-visible` only. Invalid: red border, and a 2px red outline on focus. Disabled: sand fill, dashed border, struck-through text, no well. A textarea grows from 3 to 5 lines, then scrolls.
- **SearchInput** adds a 48px clear button inside the right edge.
- **Switch:** a real checkbox with `role="switch"`. A 56px × 32px sand track with a Line thumb and «No» when off; a yellow track with an ink thumb and «Sí» when on; the label beside it, 48px tall. Disabled: a dashed sand track and a struck-through label.
- **Tick box** (`input.tick`): a 24px square for a list the user ticks through (the order detail checklist, the order lines' pick column): white with a 2px Line border when empty, an ink fill with a yellow ✓ when ticked, a 48px hit area drawn outside it.

### Search form

`ListSearchForm` is one layout on every list, top to bottom:

1. A «Filtros» heading in the form-label type, with «Limpiar filtros» (a 12px link) beside it while the URL carries a value for one of the form's fields.
2. Desde and Hasta in two equal columns at every width. On an optional range, «Todas las fechas» (or the screen's own label) is the aside on Hasta's label.
3. The text search first, taking the free width, then selects and chips wrapping beside it; a chip-only field shrinks to its chip, 48px tall.
4. «Buscar» last, at the right, full width under 640px. It is a 48px outlined button; once the form has changed since the last search it turns yellow.

### Chips and choices

A chip is a pill with an empty ring in front: that is how a choice differs from a button and from a text field.

- **Resting:** white fill, 2px Line border, 20px empty ring, 600 15px ink, 48px tall. **Hover:** Sand fill, ink border. **Pressed:** Line Soft fill.
- **Selected:** a solid ink pill with white 700 text and the ring filled yellow with an ink ✓, drawn from the input's `:checked`.
- **Disabled:** sand fill, dashed border, struck-through Ink Soft text. **Error:** red text, fill and border, still red when selected. **Focus:** the shared ring.
- **Choice** groups chips under a legend in the form-label type. A single choice of up to four options is a full-width bar of separate pills, 8px apart, each at least 48px tall; a label may wrap to two lines. A single choice of more options, and every multiple choice, is a row of chips that scrolls sideways. `stack` stacks chips.
- **Client rows** in the client search use the same look: a ring circle, and a chosen row is an ink row with a yellow ✓.

### Pagination

`Pagination` builds its own links from the current URL, dropping `pagina` on page 1. Page numbers and the «‹ Anterior» and «Siguiente ›» steps are 44px white controls with a 1.5px Line border and 6px radius, with the chip's hover, pressed and focus looks. The current page is an ink block with white text: it is a position, so it takes no ✓. A step that cannot move is sand with a Line Soft border and Ink Soft text. Long runs collapse to «…». It hides itself on a list of one page.

### Cards

A white block with a 1.5px Line Soft border and a 16px radius, 14px × 16px padding, 10px apart. A card that opens on tap carries `.card-link`: a trailing › in Ink Soft, with 32px kept free on the right; hover a Line border and Sand fill; pressed an ink border; the focus ring. **Modified** (a 2px warning border) marks a record changed since it was printed or sent.

### Badges

The only status marks, drawn as pills (999px radius): 700 13px text on a semantic or status-ramp pair, 3px 10px 3px 8px padding, a 1px border in the text color and a leading 12px symbol (●, ▣, ➜, ✓, ↩, ◆, ×, !, i). A badge with no tone is Ink Soft on Sand. A badge states a status and is never a button. Statuses are never yellow.

### Links

Bronze text at 600 with a 2px bronze underline offset 3px. Hover: Ink text, Ink underline. Focus: the shared ring. It applies to plain anchors, `a.link` and `button.link`; anchors drawn as controls carry their own class and look.

### Notices

The brand's messages on screen: 600 13px text on its muted pair, 10px radius, a 1.5px border in the fill's color. A warning may start with ⚠. A form's refusal shows in `FormBanner`, an error notice first in the form. `HelpCallout` takes the info pair.

### Detail list

`.detail-list` is the layout of a detail screen and of a person's page: label–value rows at least 48px tall, the value at 600 and right-aligned, under a 2px ink top rule, with Line Soft dividers. A strong row (a total) is bold on both sides, its amount in Public Sans; a plain row's value is 400.

### Next step

`NextStep` holds a detail screen's next step, at the end of its content, in the page flow, under a hairline: an optional meta line, then an outlined secondary and the yellow primary, each 48px tall. On phones they stack full width with the primary on top; from 1024px they sit at the right, 260px each, the primary last. A disabled action shows its reason in meta type under the button. A lone action is allowed.

### «⋯» menu

`ActionMenu` sits in `ScreenHeader`'s actions slot and holds the screen's other actions. The toggle is a 48px round button in Sand. The menu is a dropdown on every screen size, never a sheet: white, 16px radius, the Float shadow, at least 240px wide. Rows are 48px, with an icon, in groups split by hairlines in a fixed order: view, edit, money, notes, danger. Danger rows are red and last. A disabled row is struck through and gives its reason under the label. The list ends 8px above the bottom bar (or the viewport edge) and scrolls. Escape or a tap outside closes it and returns focus to the toggle. The hover and keyboard row in a picker takes Yellow Tint, which never reads as selected.

### Navigation

- **Bottom bar (phones):** Ink Deep, a hairline top border, sticky at the bottom. Each slot is an icon over a 12px label, at least 52px tall (`--bar-item-min`), in Sand. The current slot is a yellow block over the whole slot with a 16px radius, its label 600 in Ink. «Más» is current only when no other slot is.
- **Sidebar (1024px and up):** Ink Deep, 260px, sticky at the full viewport height. The logo in white on top, a scrolling accordion of sections, a pinned footer (avatar, name, «Ayuda», «Cerrar sesión»). Section rows are 44px, 600 15px Sand, with an icon and a › that turns when open; hover lifts the text to white on a 6% white fill. The open section's pages hang from a 2px rail; the current page is a yellow row with Ink text at 600 and a yellow mark on the rail. Several sections can stay open, remembered on the device; the section holding the current page stays open.
- **The phone sheet (`Drawer`):** «Más» opens the same navigation as an Ink Deep sheet that rises from the bottom (220ms; none under reduced motion) over the scrim, with the Float shadow: a grip, then the footer as its header, then the accordion with 48px rows at 14px. It rounds its top corners at 16px, is at most 85% of the screen tall, and closes on Escape or a tap on the scrim.

### Dialogs

- **Modal:** confirms or takes one field. White, a 2px ink border, 16px radius, the Float shadow over the scrim, 360px wide at most, 22px padding. Its buttons share a row on every screen, each at least 48px tall; the safe one comes first and takes the focus, the primary is last.
- **Popup:** a short form opened from a row of a sheet. White, 16px radius, the Float shadow, 360px at most; a head, a scrolling body and a row of buttons, split by hairlines.
- **Bottom sheet:** full width from the bottom, top corners at 16px, the Float shadow, a screen-title heading.

### Sortable table header

Every on-screen table header sits on Sand. `SortHeader` makes an office list's column header a link in the table's 600 12px Ink Soft, with a 14px icon after the label. Sorted, the label turns ink and the icon is a solid arrow. Hover underlines it; focus draws a 2px ink outline. Numeric columns align right. It sets `aria-sort` and keeps the rest of the query.

### Signature: Punch tile

The driver's and warehouse's clock-in button: a full-width white tile, a 2px Line Soft border, 16px radius, a 12px label over a 600 15px time. Once punched it turns Yellow Tint with a yellow border, bold ink text and a green ✓.

### Printouts

The order and quote half-letter sheet, the cuenta de cobro, the payroll slip and the Caja receipt read only `--print-ink` and `--print-paper`: black on white, no palette color, no grey. Titles and block titles are Fraunces 600; totals and every other number are Public Sans 600. The public pages `mi-pedido` and `mi-cotizacion` use the app's tokens, with serif page titles.

## Do's and Don'ts

### Do:

- **Do** use solid yellow (#FFD313) only for the action to take and for the mark of a selection (a ✓, a switch that is on, the active menu item).
- **Do** make every non-primary button `outlined` (white, a 2px ink border and the ledge, the 6px radius), Cancelar and Volver included.
- **Do** give every text control the 1.5px `--field-border`, the inset well and the `--focus-ring` on `:focus-visible` only.
- **Do** show a selection as a solid ink pill with a yellow ✓, and an unselected choice as a white pill with an empty ring.
- **Do** show a disabled control with a sand fill, a dashed border and struck-through text.
- **Do** give each order status its own muted pair and symbol.
- **Do** put one primary action per screen at the end of the content, in the page flow: a form's in `.screen__action`, a detail screen's in `NextStep`, the rest in the «⋯» menu.
- **Do** let every screen fill the shared `Screen` column (`--content-max-w`, 1120px).
- **Do** page every long list at `PAGE_SIZE` (50) with the `Pagination` component.
- **Do** show a single choice of up to four options as a full-width bar of pills.
- **Do** label every field and choice group above it in 500 16px ink, 8px above the control.
- **Do** keep taps at 48px, never under 44px, and typed text at 16px.
- **Do** set titles in Fraunces, and everything else, amounts included, in Public Sans (lining and tabular for amounts).
- **Do** use the shared components and `app.css` tokens; a new value goes in `app.css` and here first.

### Don't:

- **Don't** put yellow text on a light ground, make a status yellow, or put the logo on yellow.
- **Don't** set text on white lighter than #655A50, or a placeholder lighter than #6E655B.
- **Don't** set text under 12px on screen.
- **Don't** use opacity to show that something is inactive, reversed or unavailable; say it with a badge, a line, or the disabled look.
- **Don't** make a text button; a button is primary or outlined.
- **Don't** pin or fix an action bar.
- **Don't** give a screen its own width, page size, `pageHref` or pager spacing.
- **Don't** outline a card with a shadow alone; shadows are for what floats.
- **Don't** add gradients, textures, illustrations, emojis or celebratory motion.
- **Don't** use blue or yellow for a link; links are bronze.
- **Don't** add a second accent color; copper, teal and plum belong to the order status ramp.
- **Don't** hard-code a hex, size or radius in a component; use the token.
