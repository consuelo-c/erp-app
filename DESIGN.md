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

<!-- impeccable:design-map -->

Name: Banquetes Consuelo C ERP
Colors: primary: brand-yellow #FFD313; neutral: ink #4A4038; surface: ivory #FCFCFA; interactive: bronze #7A5800; dark: ink-deep #2E2620; semantic: success-fg #2C6A34; status: teal-fg #1D5E5A (+ the rest in the frontmatter)
Fonts: Fraunces 600 (screen-title, section-title); Public Sans (net, total, amount, button, input, form-label, body, meta, label, badge, nav)
Type sizes: net 30px, screen-title 26px, total 22px, section-title 20px, amount 17px, button 17px, input 16px, form-label 16px, body 16px, meta 13px, label 12px, badge 13px, nav 12px
Spacing: 1 2px, 2 4px, 3 6px, 4 8px, 5 10px, 6 12px, 7 14px, 8 16px, 9 18px, 10 20px, 11 22px, 12 24px, 14 32px, space-section-above 28px, screen-pad-x 20px, control-gap 10px, field-gap 14px (+1 more in the frontmatter)
Radius: sm 6px, md 10px, input 6px, card 16px, net 16px, dialog 16px, pill 999px, round 50%
North Star: "The Dispatch Clipboard"
Rules:

- The Next Action Rule. Yellow means act or selected.
- The Selection Rule. Selected means a solid ink pill with a yellow ✓.
- The Ink Floor Rule. Text on white is never lighter than Ink Soft (#655A50); a placeholder never lighter than #6E655B.
- The Full Contrast Rule. Opacity never shows a state; disabled is sand, dashed and struck through.
- The Sans Figure Rule. Money and list figures are Public Sans, lining and tabular.
- The Border Holds Rule. Cards and controls are outlined by a border; shadows are for what floats.
  Elevation:
- Float: 0 8px 24px rgb(46 38 32 / 16%)
- Ledge: 0 3px 0 ink (a button's block, sinks when pressed)
- Well: inset 0 2px 3px rgb(74 64 56 / 14%) (a text field)
- Paper: 0 4px 20px rgb(0 0 0 / 15%)
  Don't:
- Don't put yellow text on a light ground, make a status yellow, or put the logo on yellow.
- Don't set text on white lighter than #655A50, or a placeholder lighter than #6E655B.
- Don't set text under 12px on screen.
- Don't use opacity to show that something is inactive, reversed or unavailable; say it with a badge, a line, or the disabled look.
- Don't make a text button; a button is primary or outlined.
- Don't pin or fix an action bar.
- Don't give a screen its own width, page size, `pageHref` or pager spacing.
- Don't outline a card with a shadow alone; shadows are for what floats.
- Don't add gradients, textures, illustrations, emojis or celebratory motion.
- Don't use blue or yellow for a link; links are bronze.
- Don't add a second accent color; copper, teal and plum belong to the order status ramp.
- Don't hard-code a hex, size or radius in a component; use the token.
  Components (17): Buttons, Inputs and fields (Switch, Tick box), Search form, Chips and choices, Pagination, Cards, Badges, Links, Notices, Detail list, Next step, «⋯» menu, Navigation, Dialogs, Sortable table header, Signature: Punch tile, Printouts
  Map: GLOSSARY.md
  Map: src/app.css
  Map: src/lib/components/
  Map: .claude/rules/ui.md
  Map: static/fonts/
  Map: src/lib/server/query.ts
  Map: static/icons.svg
  Full: .impeccable/design-full.md (read a section when you need its detail)
