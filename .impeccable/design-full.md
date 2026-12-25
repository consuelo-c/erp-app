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
  button-secondary:
    backgroundColor: 'transparent'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.input}'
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

The Brand (`consuelo-c/branding`) wins over this file; this file wins over the code (see **Design System** in `GLOSSARY.md`). `src/app.css` implements these tokens as custom properties, and `src/lib/components/` builds the components. A design change lands here first.

## Overview

**Creative North Star: "The Dispatch Clipboard"**

The ERP is a working tool carried between the office, the truck and the warehouse. Like a clipboard on a delivery run, it has to read at a glance in sunlight, in one hand, by someone who isn't comfortable with software, and still hold every peso and every chair exactly. Everything on a screen is either the record or the next thing to do with it.

The page is white and ink. Yellow is the brand's only accent, and here it means one thing: the action to take. Solid yellow fills the primary button and the list actions, and nothing else; it also underlines links, and Confirmed takes only a pale tint of it. The screens are dense but never cramped: plain labels over every field, generous tap targets, one primary action per screen, at the bottom where the thumb is. Events range from weddings to funerals, so nothing is festive by default: no decoration, gradients, illustrations or celebratory motion.

On a phone the app is one column with a bottom bar; on a tablet or desktop (container 1024px and up) a dark sidebar takes over navigation and the content centers at 1120px. Printouts are sheets of paper drawn on screen and printed as is.

**Key Characteristics:**

- White surfaces, ink text, solid yellow only for the next action
- Controls are square-cornered and tactile; only statuses are pills; selected means sand
- One primary action per screen, full width on phones
- Plain 15px ink labels above fields, hints in italics, errors in red under the field
- A status color ramp that tracks an order from draft to completed
- Borders, not shadows, outline what sits on the page; shadows only lift what floats

## Colors

Ink on white with one bright accent and one earthy interactive color, plus soft semantic pairs; the palette is the Brand's, extended only by the order-status ramp.

### Primary

- **Consuelo Yellow** (#FFD313): the action to take. Primary buttons and list actions, link underlines, accent borders, the Confirmed badge's border. Never text on white (1.5:1). Hover is **Hover Yellow** (#F2C500, `brand-yellow-hover`), pressed is **Pressed Yellow** (#E0B600, `brand-yellow-pressed`).
- **Highlight Tint** (#FFFBEB): a soft surface to set apart a highlighted block, and the Confirmed badge's fill.

### Interactive

- **Sand** (#7A5A2E, `sand`): links and the selected outline. **Sand Hover** (#5E4321, `sand-hover`): link hover and the text of a selected control. **Sand Tint** (#F4ECDF, `sand-tint`): the selected fill. Selected means sand everywhere: `--selected-bg`, `--selected-border`, `--selected-fg`.
- **Control Gray** (#8A8A8A, `neutral-500`): the border of a resting control (3:1 on white), and a hovered card link's border. Never text.
- Control fills: `--control-bg` (Subtle Surface) at rest, `--control-hover-bg` (#EFEFEF) on hover, `--control-pressed-bg` (#E5E5E5) pressed.

### Neutral

- **Ink** (#333333): body text, text on yellow, strong borders, form labels, the hover border of a control, the focus ring, the top rule of a detail list.
- **Secondary Gray** (#6B6B6B): labels, hints, meta lines. The lightest text allowed on white.
- **Disabled Gray** (#A3A3A3): disabled text only.
- **Hairline** (#E5E5E5): input and card borders; row dividers.
- **Subtle Surface** (#F7F7F7): the resting fill of controls, disabled fills, the back button, code and quote blocks.
- **Night** (#1E1E1E): the sidebar, the one dark surface; its text is **Night Text** (#D4D4D4).

### Semantic pairs

Text on a fill of the same hue, as the Brand's messages define them: success (#1B7F4B on #DCFCE7), warning (#B45309 on #FEF3C7, with a #FDE68A border on notices), error (#B3261E on #FEE2E2), info (#1D4ED8 on #DBEAFE). Blue is for information: notices, money lines and the info badges, never a link. Money in is success green, money out is error red.

### Order status ramp

An order's status is a Badge with its own pair: Draft (gray on #F7F7F7), Confirmed (ink on Highlight Tint, with a yellow border and a #B38F00 dot), Picked (warning), Out for delivery (info), Delivered (teal, #0F766E on #CCFBF1), Out for pickup (violet, #6D28D9 on #EDE9FE), Completed (success), Cancelled (error). Teal and violet exist only for this ramp.

### Named Rules

**The Next Action Rule.** Solid yellow marks what to do next. If a solid yellow element isn't something to press, it's wrong. Confirmed is a tint with a yellow border, so a page of orders isn't a page of buttons.

**The Sand Rule.** Selected means sand: a Sand Tint fill, a 2px sand outline, Sand Hover text and a ✓. A link is sand text at 600 with a 2px yellow underline. Blue never marks a link or a selection.

**The Ink Floor Rule.** Text on white is never lighter than Secondary Gray (#6B6B6B); Disabled Gray is for disabled things only. The manager and the drivers outdoors depend on it.

## Typography

**Font:** Work Sans (400, 500, 600, 700), with `sans-serif` as fallback, for everything. A monospace (`ui-monospace`) only for code in help pages. Sentence case for titles, buttons and labels; printout titles in UPPERCASE.

### Hierarchy

- **Net** (700, 30px, 1.1): the one figure a screen exists to show, such as a cash net or a payroll total.
- **Total** (700, 22px, 1.2): document and section totals.
- **Screen title** (700, 26px, 1.15, `--type-screen-title`): the screen header and bottom-sheet titles.
- **Section title** (700, 20px, 1.25, `--type-section-title`): sections within a screen, modal titles; 28px above (`--space-section-above`) and 10px below. A 1.3:1 step from the screen title.
- **Amount / Button** (700, 17px, 1.2): money in a row; primary button text.
- **Input** (400, 16px, 1.3): every typed field, at 16px so phones don't zoom.
- **Body** (400, 15px, 1.45): running text, detail rows, help prose.
- **Meta** (400, 13px, 1.4): secondary lines in Secondary Gray, joined with « · ».
- **Form label** (500, 15px, 1.3, `--type-form-label`, ink): the label of a field and the legend of a choice group.
- **Label / Badge** (600, 12px): table column headers and captions in Secondary Gray (`--type-label`); status badges (`--type-badge`).
- **Nav** (400, 12px; semibold when current): bottom-bar labels only.

Printouts use their own smaller scale (9.5px to 20px, `--print-*` in `app.css`), sized for a half-letter sheet.

### Named Rules

**The Bold Number Rule.** Money and quantities that matter are bold; the label beside them is not.

## Layout

- **Shell.** Below a 1024px container width: one column, the screen above a sticky bottom bar. From 1024px: a 260px dark sidebar on the left, no bottom bar.
- **Screen.** Header, body and an optional footer. Content is padded 20px each side and centered at 1120px max. The header sits 56px from the top, with a 36px round back button.
- **Spacing.** A 2px-based scale (2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 32px). Fields stack 14px apart, sections 20px, controls 10px; a form label sits 8px above its control and groups of fields or choices 24px apart.
- **Actions.** The screen's primary action sits at the end of the content, in the page flow, never pinned (a form's save in `.screen__action`, a detail screen's next step in the next-step block): full width on phones, a secondary beside it in halves. From 1024px they align right, buttons capped at 260px. Order: the primary is last, on the right, and the DOM follows the same order so Tab reaches the secondary first; on phones the stack puts the primary on top, each button full width, and a lone secondary is full width too.
- **Targets.** 48px minimum for taps (rows of a detail list, modal buttons, segments and stacked choices), never under 44px (chips, list actions, icon buttons, bottom-bar items).
- **Breakpoints.** Container queries at 1024px for the shell and actions; one 360px media query shrinks bottom-bar labels.

## Elevation & Depth

Flat. What sits on the page is outlined by a border; only what floats over it (modals, menus, popovers, pickers) casts a shadow, over a 35% black scrim for modal ones. Printouts on screen are lifted like paper and lose their shadow in print.

**Shadow Vocabulary**

- **Float** (`0 8px 24px rgba(51, 51, 51, 0.16)`, the Brand's `shadow-lg`): modals, action menus, help callouts, product picker.
- **Paper** (`0 4px 20px rgb(0 0 0 / 15%)`): printouts previewed on screen.

### Named Rules

**The Border Holds Rule.** Cards, chips and inputs are outlined by a 1.5px Hairline border, not a shadow: a soft shadow vanishes on a phone in sunlight. This departs from the Brand's "shadows instead of borders" and is pending a Brand amendment; until the branding repo is changed, raise it before building on it.

## Shapes

Rounded, never sharp, never fully soft, and the shape tells a control from a status. Radii step up with size: 6px for small marks, 8px for notices, 10px (`radius-input`) for inputs, chips, segmented bars, pagination, icon buttons, the text button and list actions, 12px for cards and primary buttons, 14px for the net figure's block, 16px for dialogs (bottom sheets round their top corners only), 20px (`radius-pill`) for status badges only, round for the back button. There is no chip radius. Borders are 1px for dividers, 1.5px for controls and cards, 2px for selected, emphasized or modified states. Every control shares one focus ring, `--focus-ring` (a 2px white gap and a 2px ink ring, drawn as a `box-shadow` so it follows the corners). Icons are Lucide-style line icons, 24px, 2px stroke, `currentColor`.

## Components

### Buttons

Big, plain and full width on phones, so the next step is hard to miss.

- **Primary:** yellow fill and border, ink text, bold 17px, 16px padding, 12px radius. Hover: Hover Yellow. Pressed (`:active`): Pressed Yellow. Hover applies on every device, not only where a pointer hovers, so a phone shows the press.
- **Secondary (Cancelar):** a text button: ink, semibold 16px, no border, transparent, 14px padding, 10px radius, quieter than the primary beside it. Hover: Control Hover fill and an ink underline. Pressed: Control Pressed fill.
- **The outlined exception:** a secondary button beside an input («Buscar», in `ListSearchForm`) keeps a 1.5px Control Gray outline, 10px radius, semibold 16px, with the control hover and pressed fills. It shows the word, not just the icon. When the search changed it turns primary yellow.
- **Focus:** the shared focus ring on every variant.
- **Order:** dismiss or secondary on the left, primary last on the right, DOM in that order. On phones they stack full width with the primary on top. Exceptions: a lone button; real alternatives such as «Guardar borrador / Pagar» (the primary still last); a secondary that opens a destructive confirm stays a lone text button; «Buscar» beside an input.
- **Sizes:** `xl` (18px, 17px padding) for the one action of a field screen; `md` (16px, 14px); `sm` (13px, 9px); `inline` for buttons that sit in text.
- **Disabled:** Subtle Surface fill, Hairline border, Disabled Gray text.
- **Icon button:** no chrome at rest, a 44px (or 48px for `lg`) hit area at 10px radius that doesn't grow the layout (negative margins keep the icon aligned). Hover: Control Hover fill. Pressed: Control Pressed fill. Focus ring.
- **List action:** a compact full-yellow button (44px tall, 10px radius, 15px semibold) for the action on a list row, with the primary button's hover and pressed yellows and the focus ring.

### Inputs and fields

- **Field:** a form label (15px, 500, ink) 8px above the control, then an italic 12px hint or a semibold 12px error in red. An optional aside (a small 12px link, such as "Todas las fechas") sits on the label's line, pushed to the right.
- **Input / Select / Textarea:** white, 1.5px Hairline border, 10px radius, 16px text, 12px × 14px padding. Focus: ink border. Invalid: red border, with a 2px red outline on focus.

### Chips

Filters and choices. A chip is a control, so it is square-cornered (10px, `radius-input`), never a pill.

- **Resting:** Subtle Surface fill (`--control-bg`), 1.5px Control Gray border (`--control-border`), 500 15px ink text, at least 44px tall.
- **Hover:** Control Hover fill and an ink border. Not limited to hover-capable devices. **Pressed:** Control Pressed fill.
- **Selected:** Sand Tint fill, a 2px sand outline (the 1.5px border plus a 1px inset shadow), Sand Hover text at 600 and a leading ✓. The ✓ is drawn by CSS from the native input's `:checked`, so it shows whether or not the caller binds state.
- **Disabled:** Neutral 50 fill, Hairline border, Disabled Gray text; visible but inactive.
- **Error:** red fill and border, red text; still red when selected.
- **Focus:** the shared focus ring (a selected chip keeps its sand outline under it).

### Choice

A group of chips with a legend in the form-label type, 8px above its options and 24px from the next group.

- **Segmented bar** (`grid`, rendered as `.choice__bar`): one full-width row at 48px (`--tap-min`). Each segment keeps its own 1.5px border and overlaps its neighbour by one border; the inside is square and the first and last take the bar's 10px outer corners. The hovered, selected or focused segment is raised (`z-index`) so its outline is drawn whole and follows the corner. A segment may wrap its label onto two centred lines, shrinking instead of widening the bar, and keeps at least 48px. A single choice (radio) of up to four options is a bar, so «¿Qué vas a registrar?» and Método look alike; when that screen offers five modes it falls back to chips in a scrollable row.
- **Chips:** a radio set of more than four options, and every multiple choice (checkbox), stays chips in a scrollable row (`scroll`). `stack` keeps chips stacked at 48px.

### Pagination

Page numbers and the «‹ Anterior» and «Siguiente ›» steps take the chip's resting, hover, pressed and focus look. The current page takes the sand selected state without a ✓: it is a position, not a choice. A disabled step keeps its outline with Disabled Gray text.

### Cards

A white block with a 1.5px Hairline border and 12px radius, 14px × 16px padding, 10px apart. A card that opens on tap carries `.card-link`: a trailing › chevron in Secondary Gray, with room reserved in the card's right padding so the content never runs under it; hover a Control Gray border and Subtle Surface fill; pressed a Neutral 50 fill and an ink border; the focus ring. **Dimmed** (55% opacity) for inactive records; **Modified** (2px warning border) for a record changed since it was printed or sent.

### Badges

The only pills (20px, `radius-pill`): 12px semibold text in a semantic pair or a status-ramp pair, padding 3px 10px 3px 8px, no border, with a 7px leading dot in the text color. Borders are inset 1px box-shadows: Draft has a faint Hairline one so it doesn't vanish on a white card; Confirmed has a yellow one on its Highlight Tint, with a #B38F00 dot and ink text. A badge states a status; it's never a button, which is why it is flat and pill-shaped while controls are square.

### Links

One style: sand text at 600 with a 2px yellow underline offset 3px. Hover: Sand Hover text and a sand underline. It applies to plain anchors (`a:not([class])`), `a.link` and `button.link` (a button that acts like a link, with its chrome reset and a Secondary Gray disabled state); the keyboard focus draws the shared focus ring instead of the browser outline; anchors drawn as controls (buttons, list actions, navigation, pagination, card links) carry a class and keep their own look. Blue is for information only.

### Notices

The Brand's messages on screen: semibold 13px text on its pair, 8px radius, a 1.5px border in the fill's tone (warnings use #FDE68A). A warning may start with ⚠ and says the user can continue.

### Navigation

- **Bottom bar (phones):** white, a hairline top border, icons over 12px labels, sticky at the bottom. Inactive items are in Secondary Gray (#6B6B6B). Mark B: the current slot is a sand-tint block over the whole slot, its label semibold in Sand Hover. «Más» is current only when no other slot is.

- **Sidebar C (1024px and up):** Night background, 260px, sticky at the full viewport height. The logo in white on top, a scrolling accordion of sections in the middle, a pinned footer at the bottom (avatar, name, «Ayuda», «Cerrar sesión»). Section rows are 44px with 15px semibold Night Text; the open section's pages hang from a 2px rail line, and the current page is a sand-tint chip with a sand mark on the rail, in Sand Hover. Several sections can be open; the open ones are remembered on the device. A section may carry a small uppercase subheading over a run of pages. The phone's «Más» drawer uses the same accordion and footer, with 48px rows.

- **«⋯» menu:** the screen's secondary actions, a dropdown on every screen size, never a bottom sheet. Rows are 48px, in groups separated by hairlines: view, edit, money, notes, danger; danger is last and in the danger text color. A disabled row says why under its label. The list is capped to the space above the bottom bar (or the viewport edge) and scrolls.

- **Next step:** a detail screen's next step sits in a block at the end of its content, in the page flow, under a hairline: an optional context line, then an outlined secondary and the yellow primary, the same width and capped at 260px (stacked on phones, right-aligned from 1024px). A disabled action shows its reason in small text under the button.

- **Saved-filters chip:** a pill in the Confirmed tint on a list's count line, «Filtros guardados · Limpiar», shown when the list restored the filters remembered on the device; «Limpiar» drops them and shows the whole list.

### Dialogs

- **Modal:** white, 2px ink border, 16px radius, Float shadow over the scrim, 360px max, 22px padding; buttons share a row, each at least 48px tall, on phones too. The safe button comes first, so it takes the initial focus, and the primary is last. A destructive confirm keeps the yellow fill with a label naming the act («Borrar marcas»), never «Sí», and there is no red button.
- **Bottom sheet:** full width from the bottom, top corners at 16px, the screen-title type for its heading.

### Detail list

Label–value rows at least 48px tall, value semibold and right aligned, under a 2px ink top rule, with hairline dividers. A strong row (a total) is bold on both sides.

### Sortable table header

The office lists (pedidos, cuentas de cobro) sort by their headers: a column header that is a link, in the table's bold 12px Secondary Gray, with a 14px icon after the label. Unsorted: a faint up-down chevron (45% opacity). Sorted: the label turns ink and the icon becomes a solid up or down arrow. Hover underlines it in ink; focus draws a 2px ink outline. Numeric columns align right. It carries `aria-sort` and keeps the rest of the query.

### Signature: Punch tile

The driver's and warehouse's clock-in button: a full-width white tile with a 2px Hairline border and 12px radius, a small label over a semibold 15px time.

## Do's and Don'ts

### Do:

- **Do** use solid yellow (#FFD313) only for the action to take; Confirmed is a pale yellow tint with a yellow border.
- **Do** give every control a resting fill, a 3:1 border, hover and pressed steps, the shared focus ring and visible disabled and error states.
- **Do** show a single choice of up to four options as a full-width segmented bar.
- **Do** make Cancelar a 16px text button; outline a secondary only beside an input («Buscar») or in a next-step pair (an outlined secondary plus the yellow primary, the same width, capped at 260px).
- **Do** put one primary action per screen, at the end of the content, in the page flow, never pinned; full width on phones.
- **Do** label every field and choice group above it in 15px medium ink, 8px above the control and 24px between groups.
- **Do** keep taps at 48px, never under 44px.
- **Do** keep typed text at 16px so phones don't zoom.
- **Do** use the status ramp's pairs for order status, and the Brand's four pairs for messages.
- **Do** use the shared components and `app.css` tokens; a new value goes in `app.css` and here first.

### Don't:

- **Don't** put yellow text on white, or the logo on yellow.
- **Don't** set text on white lighter than #6B6B6B; #A3A3A3 is for disabled things.
- **Don't** outline a card with a shadow alone; shadows are for what floats.
- **Don't** add gradients, textures, illustrations, emojis or celebratory motion.
- **Don't** use blue or plain yellow for a link, a dark fill for a selected control, or a pill for anything but a status.
- **Don't** add a second accent color; teal and violet belong to the status ramp only.
- **Don't** use a hard-coded hex, size or radius in a component; use the token.
