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
  control-hover-bg: '#EFEFEF'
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
  status-confirmed-dot: '#B38F00'
  sand: '#7A5A2E'
  sand-hover: '#5E4321'
  sand-tint: '#F4ECDF'
typography:
  net:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '30px'
    fontWeight: 700
    lineHeight: 1.1
  screen-title:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '26px'
    fontWeight: 700
    lineHeight: 1.15
  total:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '22px'
    fontWeight: 700
    lineHeight: 1.2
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
  form-label:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '15px'
    fontWeight: 500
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
    padding: '16px'
  button-outlined-hover:
    backgroundColor: '{colors.control-hover-bg}'
  button-outlined-pressed:
    backgroundColor: '{colors.neutral-200}'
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
  pagination-item:
    backgroundColor: '{colors.neutral-50}'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.input}'
    height: '44px'
    padding: '0 10px'
  pagination-current:
    backgroundColor: '{colors.sand-tint}'
    textColor: '{colors.sand-hover}'
  sidebar:
    backgroundColor: '{colors.neutral-900}'
    textColor: '{colors.neutral-300}'
    width: '260px'
  drawer:
    backgroundColor: '{colors.neutral-900}'
    textColor: '{colors.neutral-300}'
    rounded: '{rounded.dialog}'
  bottom-bar:
    backgroundColor: '{colors.neutral-0}'
    textColor: '{colors.neutral-600}'
    typography: '{typography.nav}'
    height: '52px'
  bottom-bar-current:
    backgroundColor: '{colors.sand-tint}'
    textColor: '{colors.sand-hover}'
    rounded: '{rounded.net}'
  action-menu:
    backgroundColor: '{colors.neutral-0}'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.card}'
    padding: '4px'
  modal:
    backgroundColor: '{colors.neutral-0}'
    rounded: '{rounded.dialog}'
    padding: '22px'
    width: '360px'
---

# Design System: Banquetes Consuelo C ERP

The brand (`consuelo-c/branding`) wins over this file, and this file wins over the code (see **Design System** in `GLOSSARY.md`). `src/app.css` holds the tokens as custom properties, `src/lib/components/` builds the components, and `.claude/rules/ui.md` states the rules that code review checks. A design change lands here first.

## Overview

**Creative North Star: "The Dispatch Clipboard"**

The ERP is a working tool carried between the office, the truck and the warehouse. Like a clipboard on a delivery run, it must read at a glance in sunlight, in one hand, by someone who is not at ease with software, and still hold every peso and every chair exactly. Everything on a screen is either the record or the next thing to do with it.

The page is white and ink. Yellow is the brand's only accent, and it means one thing: the action to take. Solid yellow fills the primary button and the list actions, and nothing else; it also underlines links, and Confirmed takes only a pale tint of it. Screens are dense but not cramped: a plain label over every field, large tap targets, one primary action at the end of the content. Events range from weddings to funerals, so nothing is festive: no decoration, gradients, illustrations or celebratory motion.

On a phone the app is one column over a bottom bar. From a 1024px container width a dark sidebar takes over navigation. Every screen fills one shared column, centered at 1120px. Printouts are sheets of paper drawn on screen and printed as they are.

**Key Characteristics:**

- White surfaces, ink text, solid yellow only for the next action
- Selected means sand; links are sand with a yellow underline; blue is information only
- Controls are square-cornered at 10px; only status badges are pills
- Every text control has a 1.5px Control Gray border and the shared focus ring
- No text under 12px on screen, and no opacity to show a state
- One primary action per screen, in the page flow, never pinned
- Every screen fills the same column; every long list pages at 50 rows

## Colors

Ink on white with one bright accent and one earthy interactive color, plus soft semantic pairs. The whole palette is the brand's, the status colors and the control hover fill included.

### Primary

- **Consuelo Yellow** (#FFD313, `--brand-yellow`): the action to take. The fill of primary buttons and list actions, link underlines, accent borders, the Confirmed badge's border. Never text on white (1.5:1). Hover is **Hover Yellow** (#F2C500); pressed is **Pressed Yellow** (#E0B600).
- **Highlight Tint** (#FFFBEB, `--surface-highlight`): a soft surface for a highlighted block, a done punch tile and the Confirmed badge.

### Interactive

- **Sand** (#7A5A2E, `--link`, `--selected-border`): link text and the outline of a selected control.
- **Sand Hover** (#5E4321, `--link-hover`, `--selected-fg`): link text on hover and the text of a selected control.
- **Sand Tint** (#F4ECDF, `--selected-bg`): the fill of a selected control, the current page in navigation, the avatar.
- **Control Gray** (#8A8A8A, `--control-border`): the border of every resting control (3.45:1 on white). Never text.
- **Control fills:** Subtle Surface (#F7F7F7, `--control-bg`) at rest, **Control Hover** (#EFEFEF, the brand's `neutral-100`, `--control-hover-bg`) on hover, Hairline (#E5E5E5, `--control-pressed-bg`) pressed.

### Neutral

- **Ink** (#333333): body text, text on yellow, form labels, the outlined button's border, a hovered control's border, the focus ring, the top rule of a detail list.
- **Secondary Gray** (#6B6B6B): hints, meta lines, table headers, inactive bottom-bar items. The lightest text allowed on white.
- **Disabled Gray** (#A3A3A3): disabled text only, and the small headings and chevrons on the dark sidebar.
- **Hairline** (#E5E5E5): card borders, row dividers, disabled borders.
- **Subtle Surface** (#F7F7F7): the resting fill of controls, disabled fills, the back button and «⋯» toggle, code and quote blocks.
- **Night** (#1E1E1E, `--surface-sidebar`): the sidebar and the phone's «Más» sheet, the one dark surface. Its text is **Night Text** (#D4D4D4), its dividers #333333.

### Semantic pairs

Text on a fill of the same hue, as the brand's messages define them: success (#1B7F4B on #DCFCE7), warning (#B45309 on #FEF3C7, with a #FDE68A border), error (#B3261E on #FEE2E2), info (#1D4ED8 on #DBEAFE). Money in is success green (`--income`), money out is error red (`--expense`).

### Order status ramp

An order's status is a badge with its own pair: Draft (gray on #F7F7F7, a faint Hairline ring), Confirmed (ink on Highlight Tint, a yellow ring and a dot in the brand's Gold, #B38F00, `--status-confirmed-dot`), Picked (warning), Out for delivery (info), Delivered (teal, #0F766E on #CCFBF1), Out for pickup (violet, #6D28D9 on #EDE9FE), Completed (success), Cancelled (error). Teal, violet and Gold are brand status colors: the app uses them only in this ramp.

### Named Rules

**The Next Action Rule.** Solid yellow marks what to do next. If a solid yellow element is not something to press, it is wrong. Confirmed is a tint with a yellow ring, so a page of orders is not a page of buttons.

**The Sand Rule.** Selected means sand: a Sand Tint fill, a 2px sand outline, Sand Hover text and a ✓. A link is sand text at 600 with a 2px yellow underline. Blue never marks a link or a selection.

**The Ink Floor Rule.** Text on white is never lighter than Secondary Gray (#6B6B6B); Disabled Gray is for disabled things only.

**The Full Contrast Rule.** Opacity never shows a state. An inactive, reversed or cancelled record stays at full contrast and says so with a badge or a line of text.

## Typography

**Font:** Work Sans (400, 500, 600, 700), self-hosted as WOFF2 in `static/fonts/` with `font-display: swap`, and `sans-serif` as fallback, for all text. A monospace (`ui-monospace`) only for code in help pages and the audit report's stat grid. Sentence case for titles, buttons and labels; printout titles in UPPERCASE, as the brand says.

### Hierarchy

The screen scale runs from 12px to 30px. The `--text-*` sizes are 12, 13, 14, 15, 16, 17, 18, 19, 20, 22 and 30px; the roles below are the ones in use.

- **Net** (700, 30px, 1.1, `--type-net`): the one figure a screen exists to show, such as a cash net or a payroll total.
- **Screen title** (700, 26px, 1.15, `--type-screen-title`): the screen header and bottom-sheet titles.
- **Total** (700, 22px, 1.2, `--type-total`): document and section totals.
- **Section title** (700, 20px, 1.25, `--type-section-title`): sections within a screen, modal and popup titles; 28px above and 10px below.
- **Amount / Button** (700, 17px, 1.2): money in a row; primary button text. An outlined button is 600.
- **Input** (400, 16px, 1.3, `--type-input`): every typed field, at 16px so phones do not zoom.
- **Form label** (500, 15px, 1.3, `--type-form-label`, ink): the label of a field and the legend of a choice group.
- **Body** (400, 15px, 1.45, `--type-body`): running text, detail rows, help prose.
- **Navigation** (600, 14px on the phone sheet, 15px on the sidebar): section rows; page rows are 400.
- **Meta** (400, 13px, 1.4, `--type-meta`): secondary lines in Secondary Gray, facts joined with « · »; a disabled action's reason.
- **Label / Badge** (600, 12px, `--type-label`, `--type-badge`): table headers and captions in Secondary Gray; status badges. Field hints (italic) and field errors (600, red) are 12px too.
- **Nav** (400, 12px, `--type-nav`; 600 when current): bottom-bar labels.

Printouts use their own scale (9.5px to 20px, `--print-*`), sized for a half-letter sheet. They are paper, not screen, so the floor below does not apply to them.

### Named Rules

**The 12px Floor Rule.** No text on screen is smaller than 12px (`--text-label`). A smaller size needs a new token, and there is none.

**The Bold Number Rule.** Money and quantities that matter are bold; the label beside them is not.

## Layout

- **Shell.** Below a 1024px container width: one column, the screen above a sticky bottom bar. From 1024px: a 260px dark sidebar, sticky at the full viewport height, and no bottom bar. A skip link («Saltar al contenido», yellow) is the first thing Tab reaches.
- **The shared column.** `Screen` and `ScreenHeader` pad their content 20px each side (`--screen-pad-x`) and center it at 1120px (`--content-max-w`). Every screen fills that column, forms included; no screen sets its own width. A narrower block inside a screen, such as the profit-and-loss stat grid (720px), is the one kind of exception.
- **Header.** 56px from the top, a 36px round back button in Subtle Surface, the title, then the actions slot (the «⋯» menu) at the right.
- **Spacing.** A 2px-based scale (2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 32px). Fields stack 14px apart (`--field-gap`), sections 20px (`--section-gap`), side-by-side controls 10px (`--control-gap`). A form label sits 8px above its control; choice groups are 24px apart.
- **Wrappers.** Layout uses the classes in `app.css`: `.form-stack`, `.chip-row`, `.detail-list`, `.screen__action`, `.order-detail`.
- **Actions.** A screen's primary action sits at the end of the content, in the page flow, never pinned. A form's buttons go in `.screen__action`: stacked full width on phones with the save on top; from 1024px a row at the right, each button up to 260px (`--button-max-w`), the save last. The DOM follows that order, so Tab reaches Cancelar first. A detail screen's next step uses `NextStep`.
- **Detail layout.** An order's detail (`.order-detail`) is one column on phones; from 1024px a grid of the content and a 360px side column, 24px apart, with the next step in the side column, stacked primary on top and filling it.
- **Pagination.** Every paginated list shows 50 rows a page (`PAGE_SIZE` in `src/lib/server/query.ts`) and ends with `Pagination`, 16px below the list.
- **Targets.** 48px (`--tap-min`) for taps: detail rows, modal and next-step buttons, segments, menu rows, the «⋯» toggle, «Buscar». Never under 44px: chips, list actions, icon buttons, page numbers, sidebar rows.
- **Breakpoints.** A 1024px container query for the shell, the action row, the detail layout and the next step; 1280px for wide forms (orders, payroll); a 639px media query puts «Buscar» at full width; 744px for the client's public pages.

## Elevation & Depth

Flat. What sits on the page is outlined by a border. Only what floats over it (modals, popups, menus, help callouts, the product picker, the phone sheet) casts a shadow, over a 35% black scrim (`--scrim`) for the modal ones. Printouts on screen are lifted like paper and lose their shadow in print.

**Shadow Vocabulary**

- **Float** (`0 8px 24px rgb(51 51 51 / 16%)`, `--shadow-dialog`, the brand's `shadow-lg`): modals, popups, the «⋯» menu, help callouts, the product picker.
- **Paper** (`0 4px 20px rgb(0 0 0 / 15%)`, `--shadow-paper`): printouts previewed on screen, and the phone's «Más» sheet.

### Named Rules

**The Border Holds Rule.** Cards are outlined by a 1.5px Hairline border, and controls by a 1.5px Control Gray border, not a shadow: a soft shadow vanishes on a phone in sunlight. The brand gives an application this border and keeps the soft shadow (`shadow-sm`) for its website.

## Shapes

Rounded, never sharp, never fully soft, and the shape tells a control from a status. Radii step up with size: 6px for small marks, 8px for notices and navigation rows, 10px (`--radius-input`) for inputs, chips, segmented bars, page numbers, icon buttons, list actions and «⋯» rows, 12px for cards, buttons and the «⋯» menu, 14px (the brand's `radius-net`) for the net figure's block and the current bottom-bar slot, 16px for dialogs (sheets round their top corners only), 20px for status badges only, round for the back button, the «⋯» toggle and the avatar.

Borders are 1px for dividers, 1.5px (`--border-w`) for controls, buttons and cards, 2px for selected, modified or emphasized states and the top rule of a detail list.

The focus ring is one token, `--focus-ring`: a 2px white gap and a 2px ink ring, drawn as a `box-shadow` so it follows the corners, shown on `:focus-visible` only. An invalid field adds a 2px red outline on focus.

Icons are Lucide line icons (24 grid, 2px stroke, `currentColor`) from one sprite, `static/icons.svg`.

## Components

### Buttons

Big and plain, full width on phones, so the next step is hard to miss. `Button` has two variants and no text button.

- **Primary:** yellow fill and border, ink text, 700 17px, 16px padding, 12px radius. Hover: Hover Yellow. Pressed: Pressed Yellow.
- **Outlined:** every other button, Cancelar and Volver included. White fill, a 1.5px ink border (`--action-secondary-border`), ink text at 600, 12px radius. Hover: Control Hover fill. Pressed: Hairline fill.
- **Sizes:** `xl` (18px text, 17px padding) for the one action of a field screen; `md` (16px, 14px); `sm` (13px, 9px); `inline` for a button that sits in a line.
- **Width:** full width on phones; up to 260px from 1024px.
- **Focus:** the shared focus ring on both variants.
- **Disabled:** Subtle Surface fill, Hairline border, Disabled Gray text.
- **A destructive confirm** keeps the yellow fill and names the act («Borrar marcas»), never «Sí»; there is no red button.
- **Icon button:** no chrome at rest; a 44px (or 48px for `lg`) hit area at 10px radius that does not grow the layout. Hover and pressed take the control fills.
- **List action:** a compact yellow button on a list row: 44px tall, 10px radius, 600 15px, the primary's hover and pressed yellows, the focus ring; its label is cut at 20 characters.

### Inputs and fields

- **Field:** a form label (500 15px ink) 8px above the control, then an italic 12px hint in Secondary Gray or a 600 12px error in red. An optional aside (a 12px link such as «Todas las fechas») sits at the right of the label's line.
- **Text controls** (`Input`, `Select`, `Textarea`, `SearchInput`, the quantity stepper, the Markdown editor): white, a 1.5px Control Gray border (`--control-border`), 10px radius, 16px text, 12px × 14px padding. Focus: the shared ring on `:focus-visible` only. Invalid: red border, and a 2px red outline on focus. A textarea grows from 3 to 5 lines, then scrolls.
- **SearchInput** adds a 48px clear button inside the right edge.

### Search form

`ListSearchForm` is one layout on every list, top to bottom:

1. A «Filtros» heading in the form-label type, with «Limpiar filtros» (a 12px link) beside it while the URL carries a value for one of the form's fields.
2. Desde and Hasta in two equal columns at every width. On an optional range, «Todas las fechas» (or the screen's own label) is the aside on Hasta's label.
3. The text search first, taking the free width, then selects and chips wrapping beside it; a chip-only field shrinks to its chip, 48px tall.
4. «Buscar» last, at the right, full width under 640px. It is 48px tall with a 1.5px Control Gray border and 600 16px text; once the form has changed since the last search it turns yellow.

### Chips and choices

A chip is a control, so it is square-cornered at 10px, never a pill.

- **Resting:** Subtle Surface fill, 1.5px Control Gray border, 500 15px ink, at least 44px tall. **Hover:** Control Hover fill, ink border. **Pressed:** Hairline fill.
- **Selected:** Sand Tint fill, a 2px sand outline (the border plus a 1px inset shadow), Sand Hover text at 600 and a leading ✓ drawn from the input's `:checked`.
- **Disabled:** Subtle Surface fill, Hairline border, Disabled Gray text. **Error:** red text, fill and border, still red when selected. **Focus:** the shared ring.
- **Choice** groups chips under a legend in the form-label type. A single choice of up to four options is a full-width segmented bar at 48px: segments share borders, only the outer corners round, and a label may wrap to two lines. A single choice of more options, and every multiple choice, is a row of chips that scrolls sideways. `stack` stacks chips at 48px.

### Pagination

`Pagination` builds its own links from the current URL, dropping `pagina` on page 1. Page numbers and the «‹ Anterior» and «Siguiente ›» steps are 44px controls with the chip's resting, hover, pressed and focus looks. The current page takes the sand selected look without a ✓: it is a position, not a choice. A step that cannot move keeps its shape with a Hairline border and Disabled Gray text. Long runs collapse to «…». It hides itself on a list of one page.

### Cards

A white block with a 1.5px Hairline border and a 12px radius, 14px × 16px padding, 10px apart. A card that opens on tap carries `.card-link`: a trailing › in Secondary Gray, with 32px kept free on the right; hover a Control Gray border and Subtle Surface fill; pressed an ink border; the focus ring. **Modified** (a 2px warning border) marks a record changed since it was printed or sent.

### Badges

The only pills (20px radius): 600 12px text on a semantic or status-ramp pair, 3px 10px 3px 8px padding, no border, a 7px leading dot in the text color. Draft and Confirmed carry a 1px inset ring. A badge states a status and is never a button.

### Links

Sand text at 600 with a 2px yellow underline offset 3px. Hover: Sand Hover text, sand underline. Focus: the shared ring. It applies to plain anchors, `a.link` and `button.link`; anchors drawn as controls carry their own class and look.

### Notices

The brand's messages on screen: 600 13px text on its pair, 8px radius. A warning has a #FDE68A border and may start with ⚠; the others' border matches their fill. A form's refusal shows in `FormBanner`, first in the form.

### Detail list

`.detail-list` is the layout of a detail screen and of a person's page: label–value rows at least 48px tall, the value at 600 and right-aligned, under a 2px ink top rule, with hairline dividers. A strong row (a total) is bold on both sides; a plain row's value is 400.

### Next step

`NextStep` holds a detail screen's next step, at the end of its content, in the page flow, under a hairline: an optional meta line, then an outlined secondary and the yellow primary, each 48px tall. On phones they stack full width with the primary on top; from 1024px they sit at the right, 260px each, the primary last. A disabled action shows its reason in meta type under the button. A lone action is allowed.

### «⋯» menu

`ActionMenu` sits in `ScreenHeader`'s actions slot and holds the screen's other actions. The toggle is a 48px round button in Subtle Surface. The menu is a dropdown on every screen size, never a sheet: white, 12px radius, the Float shadow, at least 240px wide. Rows are 48px, with an icon, in groups split by hairlines in a fixed order: view, edit, money, notes, danger. Danger rows are red and last. A disabled row is Disabled Gray and gives its reason under the label. The list ends 8px above the bottom bar (or the viewport edge) and scrolls. Escape or a tap outside closes it and returns focus to the toggle.

### Navigation

- **Bottom bar (phones):** white, a hairline top border, sticky at the bottom. Each slot is an icon over a 12px label, at least 52px tall (`--bar-item-min`), in Secondary Gray. The current slot is a Sand Tint block over the whole slot with a 14px radius, its label 600 in Sand Hover. «Más» is current only when no other slot is.
- **Sidebar (1024px and up):** Night, 260px, sticky at the full viewport height. The logo in white on top, a scrolling accordion of sections, a pinned footer (avatar, name, «Ayuda», «Cerrar sesión»). Section rows are 44px, 600 15px Night Text, with an icon and a › that turns when open; hover lifts the text to white on a 6% white fill. The open section's pages hang from a 2px rail; the current page is a Sand Tint row at 600 in Sand Hover with a sand mark on the rail. Several sections can stay open, remembered on the device; the section holding the current page stays open.
- **The phone sheet (`Drawer`):** «Más» opens the same navigation as a Night sheet that rises from the bottom (220ms; none under reduced motion) over the scrim: a grip, then the footer as its header, then the accordion with 48px rows at 14px. It rounds its top corners at 16px, is at most 85% of the screen tall, and closes on Escape or a tap on the scrim.

### Dialogs

- **Modal:** confirms or takes one field. White, a 2px ink border, 16px radius, the Float shadow over the scrim, 360px wide at most, 22px padding. Its buttons share a row on every screen, each at least 48px tall; the safe one comes first and takes the focus, the primary is last.
- **Popup:** a short form opened from a row of a sheet. White, 16px radius, the Float shadow, 360px at most; a head, a scrolling body and a row of buttons, split by hairlines.
- **Bottom sheet:** full width from the bottom, top corners at 16px, a screen-title heading.

### Sortable table header

`SortHeader` makes an office list's column header a link in the table's 600 12px Secondary Gray, with a 14px icon after the label. Sorted, the label turns ink and the icon is a solid arrow. Hover underlines it; focus draws a 2px ink outline. Numeric columns align right. It sets `aria-sort` and keeps the rest of the query.

### Signature: Punch tile

The driver's and warehouse's clock-in button: a full-width white tile, a 2px Hairline border, 12px radius, a 12px label over a 600 15px time. Once punched it turns Highlight Tint with a yellow border, bold ink text and a green ✓.

## Do's and Don'ts

### Do:

- **Do** use solid yellow (#FFD313) only for the action to take; Confirmed is a pale tint with a yellow ring.
- **Do** make every non-primary button `outlined` (white, a 1.5px ink border, the 12px card radius), Cancelar and Volver included.
- **Do** give every text control the 1.5px `--control-border` and the `--focus-ring` on `:focus-visible` only.
- **Do** put one primary action per screen at the end of the content, in the page flow: a form's in `.screen__action`, a detail screen's in `NextStep`, the rest in the «⋯» menu.
- **Do** let every screen fill the shared `Screen` column (`--content-max-w`, 1120px).
- **Do** page every long list at `PAGE_SIZE` (50) with the `Pagination` component.
- **Do** show a single choice of up to four options as a full-width segmented bar.
- **Do** label every field and choice group above it in 500 15px ink, 8px above the control.
- **Do** keep taps at 48px, never under 44px, and typed text at 16px.
- **Do** use the status ramp's pairs for order status, and the brand's four pairs for messages.
- **Do** use the shared components and `app.css` tokens; a new value goes in `app.css` and here first.

### Don't:

- **Don't** put yellow text on white, or the logo on yellow.
- **Don't** set text on white lighter than #6B6B6B; #A3A3A3 is for disabled things.
- **Don't** set text under 12px on screen.
- **Don't** use opacity to show that something is inactive, reversed or unavailable; say it with a badge or a line.
- **Don't** make a text button; a button is primary or outlined.
- **Don't** pin or fix an action bar.
- **Don't** give a screen its own width, page size, `pageHref` or pager spacing.
- **Don't** outline a card with a shadow alone; shadows are for what floats.
- **Don't** add gradients, textures, illustrations, emojis or celebratory motion.
- **Don't** use blue or yellow for a link, a dark fill for a selected control, or a pill for anything but a status.
- **Don't** add a second accent color; teal and violet belong to the status ramp only.
- **Don't** hard-code a hex, size or radius in a component; use the token.
