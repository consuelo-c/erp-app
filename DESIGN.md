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

<!-- impeccable:design-map -->

Name: Banquetes Consuelo C ERP
Colors: primary: brand-yellow #FFD313; neutral: brand-ink #333333; interactive: control-hover #EFEFEF; semantic: success-fg #1B7F4B; status: teal-fg #0F766E; primary: brand-yellow-hover #F2C500 (+25 more in the sidecar)
Fonts: Work Sans (net, screen-title, total, section-title, amount, button, input, form-label, body, meta, label, badge, nav)
Type sizes: net 30px, screen-title 26px, total 22px, section-title 20px, amount 17px, button 17px, input 16px, form-label 15px, body 15px, meta 13px, label 12px, badge 12px, nav 12px
Spacing: 1 2px, 2 4px, 3 6px, 4 8px, 5 10px, 6 12px, 7 14px, 8 16px, 9 18px, 10 20px, 11 22px, 12 24px, 14 32px, space-section-above 28px, screen-pad-x 20px, control-gap 10px, field-gap 14px (+1 more in the frontmatter)
Radius: sm 6px, md 8px, input 10px, card 12px, net 14px, dialog 16px, pill 20px, round 50%
North Star: "The Dispatch Clipboard"
Rules:

- The Next Action Rule. Solid yellow marks what to do next.
- The Sand Rule. Selected means sand: a Sand Tint fill, a 2px sand outline, Sand Hover text and a ✓.
- The Ink Floor Rule. Text on white is never lighter than Secondary Gray (#6B6B6B); Disabled Gray is for disabled things only.
- The Full Contrast Rule. Opacity never shows a state.
- (+3 more)
  Elevation:
- Float: 0 8px 24px rgb(51 51 51 / 16%)
- Paper: 0 4px 20px rgb(0 0 0 / 15%)
  Don't:
- Don't put yellow text on white, or the logo on yellow.
- Don't set text on white lighter than #6B6B6B; #A3A3A3 is for disabled things.
- Don't set text under 12px on screen.
- Don't use opacity to show that something is inactive, reversed or unavailable; say it with a badge or a line.
- Don't make a text button; a button is primary or outlined.
- Don't pin or fix an action bar.
- Don't give a screen its own width, page size, `pageHref` or pager spacing.
- Don't outline a card with a shadow alone; shadows are for what floats.
- Don't add gradients, textures, illustrations, emojis or celebratory motion.
- Don't use blue or yellow for a link, a dark fill for a selected control, or a pill for anything but a status.
- Don't add a second accent color; teal and violet belong to the status ramp only.
- Don't hard-code a hex, size or radius in a component; use the token.
  Components (25): Buttons, Inputs and fields, Search form, Chips and choices, Pagination, Cards, Badges, Links, Notices, Detail list, Next step, «⋯» menu, Navigation, Dialogs, Sortable table header, Signature: Punch tile, Primary Button, Outlined Button, Field, Chip, Card, Status Badges, Next Step, Action Menu, Bottom Bar
  Map: GLOSSARY.md
  Map: src/app.css
  Map: src/lib/components/
  Map: .claude/rules/ui.md
  Map: static/fonts/
  Map: src/lib/server/query.ts
  Map: static/icons.svg
  Full: .impeccable/design-full.md (read a section when you need its detail)
