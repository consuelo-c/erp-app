---
name: Banquetes Consuelo C ERP
description: The working tool of an event rental business, carried between office, truck and warehouse.
colors:
  brand-yellow: '#FFD313'
  brand-yellow-hover: '#F2C500'
  brand-yellow-tint: '#FFFBEB'
  brand-ink: '#333333'
  neutral-0: '#FFFFFF'
  neutral-50: '#F7F7F7'
  neutral-200: '#E5E5E5'
  neutral-300: '#D4D4D4'
  neutral-400: '#A3A3A3'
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
  info-fg-hover: '#1B3FAE'
  info-bg: '#DBEAFE'
  teal-fg: '#0F766E'
  teal-bg: '#CCFBF1'
  violet-fg: '#6D28D9'
  violet-bg: '#EDE9FE'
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
    fontSize: '19px'
    fontWeight: 700
    lineHeight: 1.25
  section-title:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '16px'
    fontWeight: 700
    lineHeight: 1.3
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
    fontWeight: 700
    lineHeight: 1.2
  nav:
    fontFamily: 'Work Sans, sans-serif'
    fontSize: '11px'
    fontWeight: 400
    lineHeight: 1.2
rounded:
  sm: '6px'
  md: '8px'
  input: '10px'
  card: '12px'
  net: '14px'
  chip: '16px'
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
  button-secondary:
    backgroundColor: 'transparent'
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
    backgroundColor: '{colors.neutral-0}'
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.chip}'
    padding: '7px 14px'
  chip-selected:
    backgroundColor: '{colors.brand-ink}'
    textColor: '{colors.neutral-0}'
  badge:
    backgroundColor: '{colors.neutral-50}'
    textColor: '{colors.neutral-600}'
    typography: '{typography.badge}'
    rounded: '{rounded.pill}'
    padding: '4px 12px'
  list-action:
    textColor: '{colors.brand-ink}'
    rounded: '{rounded.input}'
    height: '36px'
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

The page is white and ink. Yellow is the brand's only accent, and here it means one thing: the action to take. It fills the primary button and the list actions, and marks the Confirmed status, and nothing else. The screens are dense but never cramped: plain labels over every field, generous tap targets, one primary action per screen, at the bottom where the thumb is. Events range from weddings to funerals, so nothing is festive by default: no decoration, gradients, illustrations or celebratory motion.

On a phone the app is one column with a bottom bar; on a tablet or desktop (container 1024px and up) a dark sidebar takes over navigation and the content centers at 1120px. Printouts are sheets of paper drawn on screen and printed as is.

**Key Characteristics:**

- White surfaces, ink text, yellow only for the next action
- One primary action per screen, full width on phones
- Plain labels above fields, hints in italics, errors in red under the field
- A status color ramp that tracks an order from draft to completed
- Borders, not shadows, outline what sits on the page; shadows only lift what floats

## Colors

Ink on white with one bright accent, plus soft semantic pairs; the palette is the Brand's, extended only by the order-status ramp.

### Primary

- **Consuelo Yellow** (#FFD313): the action to take. Primary buttons, list actions (at 60% mix, full on hover), the Confirmed status, accent borders. Never text on white (1.5:1). Hover is **Pressed Yellow** (#F2C500).
- **Highlight Tint** (#FFFBEB): a soft surface to set apart a highlighted block.

### Neutral

- **Ink** (#333333): body text, text on yellow, strong borders, selected chips, the top rule of a detail list.
- **Secondary Gray** (#6B6B6B): labels, hints, meta lines. The lightest text allowed on white.
- **Disabled Gray** (#A3A3A3): disabled text only.
- **Hairline** (#E5E5E5): input, card and chip borders; row dividers.
- **Subtle Surface** (#F7F7F7): disabled fills, the back button, code and quote blocks, secondary button hover.
- **Night** (#1E1E1E): the sidebar, the one dark surface; its text is **Night Text** (#D4D4D4).

### Semantic pairs

Text on a fill of the same hue, as the Brand's messages define them: success (#1B7F4B on #DCFCE7), warning (#B45309 on #FEF3C7, with a #FDE68A border on notices), error (#B3261E on #FEE2E2), info (#1D4ED8 on #DBEAFE). Links are info blue (#1D4ED8, #1B3FAE on hover). Money in is success green, money out is error red.

### Order status ramp

An order's status is a Badge with its own pair: Draft (gray on #F7F7F7), Confirmed (ink on yellow), Picked (warning), Out for delivery (info), Delivered (teal, #0F766E on #CCFBF1), Out for pickup (violet, #6D28D9 on #EDE9FE), Completed (success), Cancelled (error). Teal and violet exist only for this ramp.

### Named Rules

**The Next Action Rule.** Yellow marks what to do next. If a yellow element isn't something to press or the Confirmed status, it's wrong.

**The Ink Floor Rule.** Text on white is never lighter than Secondary Gray (#6B6B6B); Disabled Gray is for disabled things only. The manager and the drivers outdoors depend on it.

## Typography

**Font:** Work Sans (400, 500, 600, 700), with `sans-serif` as fallback, for everything. A monospace (`ui-monospace`) only for code in help pages. Sentence case for titles, buttons and labels; printout titles in UPPERCASE.

### Hierarchy

- **Net** (700, 30px, 1.1): the one figure a screen exists to show, such as a cash net or a payroll total.
- **Total** (700, 22px, 1.2): document and section totals.
- **Screen title** (700, 19px, 1.25): the screen header and bottom-sheet titles.
- **Section title** (700, 16px, 1.3): sections within a screen, modal titles.
- **Amount / Button** (700, 17px, 1.2): money in a row; primary button text.
- **Input** (400, 16px, 1.3): every typed field, at 16px so phones don't zoom.
- **Body** (400, 15px, 1.45): running text, detail rows, help prose.
- **Meta** (400, 13px, 1.4): secondary lines in Secondary Gray, joined with « · ».
- **Label / Badge** (600 or 700, 12px): field labels in Secondary Gray; status badges.
- **Nav** (400, 11px; bold when current): bottom-bar labels only.

Printouts use their own smaller scale (9.5px to 20px, `--print-*` in `app.css`), sized for a half-letter sheet.

### Named Rules

**The Bold Number Rule.** Money and quantities that matter are bold; the label beside them is not.

## Layout

- **Shell.** Below a 1024px container width: one column, the screen above a sticky bottom bar. From 1024px: a 260px dark sidebar on the left, no bottom bar.
- **Screen.** Header, body and an optional footer. Content is padded 20px each side and centered at 1120px max. The header sits 56px from the top, with a 36px round back button.
- **Spacing.** A 2px-based scale (2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 32px). Fields stack 14px apart, sections 20px, controls 10px.
- **Actions.** Primary actions sit at the bottom of the screen (`.screen__action` or the screen footer): full width on phones, secondary buttons sharing a row in halves. From 1024px they align right, buttons capped at 260px.
- **Targets.** 48px minimum for taps (rows of a detail list, modal buttons), never under 44px (icon buttons, bottom-bar items).
- **Breakpoints.** Container queries at 1024px for the shell and actions; one 360px media query shrinks bottom-bar labels.

## Elevation & Depth

Flat. What sits on the page is outlined by a border; only what floats over it (modals, menus, popovers, pickers) casts a shadow, over a 35% black scrim for modal ones. Printouts on screen are lifted like paper and lose their shadow in print.

**Shadow Vocabulary**

- **Float** (`0 8px 24px rgba(51, 51, 51, 0.16)`, the Brand's `shadow-lg`): modals, action menus, help callouts, product picker.
- **Paper** (`0 4px 20px rgb(0 0 0 / 15%)`): printouts previewed on screen.

> The code's `--shadow-dialog` is `0 8px 24px rgb(0 0 0 / 12%)`; it is to be brought to the Brand's value above.

### Named Rules

**The Border Holds Rule.** Cards, chips and inputs are outlined by a 1.5px Hairline border, not a shadow: a soft shadow vanishes on a phone in sunlight. This departs from the Brand's "shadows instead of borders" and is pending a Brand amendment; until the branding repo is changed, raise it before building on it.

## Shapes

Rounded, never sharp, never fully soft. Radii step up with size: 6px for small marks, 8px for notices, 10px for inputs and list actions, 12px for cards and buttons, 14px for the net figure's block, 16px for chips and dialogs (bottom sheets round their top corners only), 20px for pill badges, round for the back button. Borders are 1px for dividers, 1.5px for controls and cards, 2px for selected, emphasized or modified states. Icons are Lucide-style line icons, 24px, 2px stroke, `currentColor`.

## Components

### Buttons

Big, plain and full width on phones, so the next step is hard to miss.

- **Primary:** yellow fill and border, ink text, bold 17px, 16px padding, 12px radius. Hover: Pressed Yellow.
- **Secondary:** transparent with a 1.5px ink border, semibold 16px, 14px padding. Hover: Subtle Surface.
- **Sizes:** `xl` (18px, 17px padding) for the one action of a field screen; `md` (16px, 14px); `sm` (13px, 9px); `inline` for buttons that sit in text.
- **Disabled:** Subtle Surface fill, Hairline border, Disabled Gray text.
- **Icon button:** no chrome, a 44px (or 48px) hit area that doesn't grow the layout.
- **List action:** a compact yellow pill (36px tall, 10px radius, 60% yellow, full on hover) for the action on a list row.

### Inputs and fields

- **Field:** a 12px semibold Secondary Gray label above, the control, then an italic 12px hint or a semibold 12px error in red. An optional aside (a small 12px link, such as "Todas las fechas") sits on the label's line, pushed to the right.
- **Input / Select / Textarea:** white, 1.5px Hairline border, 10px radius, 16px text, 12px × 14px padding. Focus: ink border. Invalid: red border, with a 2px red outline on focus.

### Chips

Filters and single choices in a scrollable row: white, Hairline border, 16px radius, 13px text. Selected: ink fill, white semibold text. An error chip is red-outlined and fills red when selected.

### Cards

A white block with a 1.5px Hairline border and 12px radius, 14px × 16px padding, 10px apart. A linked card darkens its border to Disabled Gray on hover. **Dimmed** (55% opacity) for inactive records; **Modified** (2px warning border) for a record changed since it was printed or sent.

### Badges

Pill labels (20px radius, bold 12px) in a semantic pair or a status-ramp pair. A badge states a status; it's never a button.

### Notices

The Brand's messages on screen: semibold 13px text on its pair, 8px radius, a 1.5px border in the fill's tone (warnings use #FDE68A). A warning may start with ⚠ and says the user can continue.

### Navigation

- **Bottom bar (phones):** white, a hairline top border, icons over 11px labels, the current one bold in ink. Sticky at the bottom. Inactive items are in Secondary Gray (#6B6B6B).

> The code renders inactive items in Disabled Gray (#A3A3A3), which the Brand keeps for disabled text; it is to be brought to Secondary Gray.

- **Sidebar (1024px and up):** Night background, the logo in white, an accordion of sections with 14px semibold Night Text items and 8px radius.

### Dialogs

- **Modal:** white, 2px ink border, 16px radius, Float shadow over the scrim, 360px max, 22px padding; buttons share a row, each at least 48px tall.
- **Bottom sheet:** full width from the bottom, top corners at 16px, the screen-title type for its heading.

### Detail list

Label–value rows at least 48px tall, value semibold and right aligned, under a 2px ink top rule, with hairline dividers. A strong row (a total) is bold on both sides.

### Sortable table header

The office lists (pedidos, cuentas de cobro) sort by their headers: a column header that is a link, in the table's bold 12px Secondary Gray, with a 14px icon after the label. Unsorted: a faint up-down chevron (45% opacity). Sorted: the label turns ink and the icon becomes a solid up or down arrow. Hover underlines it in ink; focus draws a 2px ink outline. Numeric columns align right. It carries `aria-sort` and keeps the rest of the query.

### Signature: Punch tile

The driver's and warehouse's clock-in button: a full-width white tile with a 2px Hairline border and 12px radius, a small label over a semibold 15px time.

## Do's and Don'ts

### Do:

- **Do** use yellow (#FFD313) only for the action to take and the Confirmed status.
- **Do** put one primary action per screen, at the bottom, full width on phones.
- **Do** label every field above it in 12px semibold Secondary Gray (#6B6B6B).
- **Do** keep taps at 48px, never under 44px.
- **Do** keep typed text at 16px so phones don't zoom.
- **Do** use the status ramp's pairs for order status, and the Brand's four pairs for messages.
- **Do** use the shared components and `app.css` tokens; a new value goes in `app.css` and here first.

### Don't:

- **Don't** put yellow text on white, or the logo on yellow.
- **Don't** set text on white lighter than #6B6B6B; #A3A3A3 is for disabled things.
- **Don't** outline a card with a shadow alone; shadows are for what floats.
- **Don't** add gradients, textures, illustrations, emojis or celebratory motion.
- **Don't** add a second accent color; teal and violet belong to the status ramp only.
- **Don't** use a hard-coded hex, size or radius in a component; use the token.
