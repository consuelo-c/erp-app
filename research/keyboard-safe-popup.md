# Keeping a popup above the phone's on-screen keyboard

Issue: [#1096](https://github.com/consuelo-c/erp-app/issues/1096), under map [#1091](https://github.com/consuelo-c/erp-app/issues/1091). Researched 2026-12-15.

Question: on current Chrome Android and Safari iOS (also as an installed PWA), what keeps a modal with a search input fully visible above the virtual keyboard? Options: `svh`/`dvh`/`lvh`, the `interactive-widget` viewport meta, the VisualViewport API, the VirtualKeyboard API, `<dialog>` behaviour.

## Current code

- `src/app.html`: `<meta name="viewport" content="width=device-width, initial-scale=1" />` (no `interactive-widget`, so the default applies).
- The product picker in `src/routes/(app)/pedidos/OrderLines.svelte` is a `<dialog>` opened with `showModal()`, `margin: auto`, `height: min(640px, 80dvh)`, search input at the top of the dialog.
- `src/lib/components/Modal.svelte`: `<dialog>` with `max-height: 100%`, `margin: auto`.

## Findings

### 1. Default behaviour (what the app has today)

- Default is `interactive-widget=resizes-visual`: the keyboard resizes only the visual viewport; the layout viewport (and the initial containing block, so `vh`/`svh`/`lvh`/`dvh` sizes) does not change. Spec: "the behavior implied by resizes-visual is used as the default". [CSS Viewport Module](https://drafts.csswg.org/css-viewport/#valdef-meta-viewport-interactive-widget); [MDN viewport meta](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport).
- Chrome Android changed to this default in Chrome 108 (before that it resized content). [Chrome blog](https://developer.chrome.com/blog/viewport-resize-behavior). iOS Safari always did resizes-visual (same article).
- Consequence: a dialog centred in the layout viewport (`margin: auto`, `dvh` height) keeps its size while the keyboard covers the lower part; the browser scrolls the visual viewport to reveal the focused input, but the dialog's bottom (results list, actions) stays covered.

### 2. `svh` / `lvh` / `dvh`

- `svh` = smallest viewport (browser UI expanded), `lvh` = largest (UI retracted), `dvh` = tracks the dynamic browser UI. `vh` equals `lvh`. [MDN `<length>`](https://developer.mozilla.org/en-US/docs/Web/CSS/length).
- These units are defined around the browser's own toolbars. MDN's page does not mention the on-screen keyboard, and the CSS Viewport spec does not tie the keyboard to svh/lvh/dvh. They change with the keyboard only through the initial containing block being resized, i.e. under `interactive-widget=resizes-content` (MDN: when the viewport is resized, the ICB is resized and viewport-unit sizes change; WebKit says the same, see 3).
- Conclusion: with the default meta, `dvh`/`svh` do not shrink for the keyboard; switching units alone does not fix the problem. Not independently tested on devices (see Open items).

### 3. `interactive-widget` viewport meta

Values ([spec](https://drafts.csswg.org/css-viewport/#valdef-meta-viewport-interactive-widget), [MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport)):

- `resizes-visual` (default): visual viewport shrinks; layout does not.
- `resizes-content`: initial viewport (layout) and visual viewport both shrink by the keyboard. `100dvh`/`100vh`-based sizes and `position: fixed` boxes then fit above the keyboard.
- `overlays-content`: nothing resizes; keyboard overlays. Equivalent to `VirtualKeyboard.overlaysContent = true`.

Support:

- Chrome Android: 108 and up (Chrome blog above). Firefox Android: supported (sources differ between 132 and 133; not primary-verified). Chrome on iOS uses WebKit and is excluded (Chrome blog).
- Safari iOS: not supported until Safari 27.3, released 2026-12-14 (one day before this research): "starting in Safari 27.3, the interactive-widget key in the viewport tag lets you choose how the page responds to the on-screen keyboard." [WebKit Features for Safari 27.3](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/). Before that it was ignored on iOS; a September 2026 post noted it was only in source, tested only in a Simulator shell, not in real Safari ([bram.us](https://www.bram.us/2026/09/11/webkit-supports-interactive-widget-and-hopefully-safari-will-too/), secondary).
- Caveats: the meta is page-wide (it changes every screen's layout when a keyboard opens, including the bottom nav and any `fixed` bar), not per dialog. Unsupported browsers (iOS before 27.3, i.e. phones not yet updated) silently fall back to the default. The WebKit post does not discuss `<dialog>`.

### 4. VisualViewport API

- `window.visualViewport`: `width`, `height`, `offsetTop`, `offsetLeft`, `pageTop`, `scale`; events `resize`, `scroll`, `scrollend`. Baseline widely available since August 2021. [MDN VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport).
- The keyboard shrinks `visualViewport.height` while the layout viewport stays the same (MDN; the Chrome blog describes the same model for resizes-visual).
- Use: on `resize`/`scroll`, set CSS vars on the dialog (e.g. `--vv-height`, `--vv-top` from `height` and `offsetTop`) and size/position the open dialog to the visual viewport (`max-height: var(--vv-height)`, `translate`/`top` by `offsetTop`). Works in Chrome Android and every iOS Safari/PWA with no meta change, so it is the one portable option.
- Caveats: JS needed; two events to handle (iOS moves `offsetTop` as it scrolls the visual viewport to the focused input); a `<dialog>` in the top layer is positioned against the layout viewport, so offsetting by `offsetTop` is part of the work; `resize` also fires on pinch-zoom (`scale`). The exact iOS PWA behaviour (standalone mode) is not covered by the primary docs read and needs a device check.

### 5. VirtualKeyboard API

- `navigator.virtualKeyboard.overlaysContent = true`, CSS `env(keyboard-inset-height | -top | -bottom ...)`, event `geometrychange`; secure context only; experimental, not Baseline. [MDN VirtualKeyboard API](https://developer.mozilla.org/en-US/docs/Web/API/VirtualKeyboard_API).
- Support (MDN browser-compat-data `api/VirtualKeyboard.json`): Chrome and Chrome Android 94+; Safari and Safari iOS not supported (WebKit bug 230225); Firefox and Firefox Android not supported (bugzilla 1730568).
- Verdict: Chrome-only, useless on iOS, so it cannot be the only mechanism.

### 6. `<dialog>` behaviour

- `showModal()` puts the dialog in the top layer, makes the rest inert, gives `::backdrop`; Baseline widely available since March 2022. Focus goes to the first focusable element (or `autofocus`). [MDN dialog](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog).
- MDN documents no keyboard-specific behaviour for `<dialog>`: a modal dialog is placed against the layout viewport like any fixed box, so it follows the viewport rules above (covered by default; fits under `resizes-content`; needs VisualViewport otherwise). Focusing the search input on open (as the picker does) is what opens the keyboard at the moment the dialog is already laid out at full height.

## Options compared

| Option                               | Chrome Android                        | Safari iOS / PWA                            | Effort              | Verdict                                             |
| ------------------------------------ | ------------------------------------- | ------------------------------------------- | ------------------- | --------------------------------------------------- |
| `dvh`/`svh` only                     | no change for keyboard (default meta) | no change                                   | none                | Does not solve it                                   |
| `interactive-widget=resizes-content` | 108+                                  | 27.3+ (released 2026-12-14); ignored before | one meta attribute  | Simplest; page-wide; iOS gap for non-updated phones |
| VisualViewport API                   | yes                                   | yes                                         | small JS + CSS vars | Portable; best fallback                             |
| VirtualKeyboard API                  | 94+                                   | no                                          | small               | Chrome-only                                         |

## Recommendation for this app

1. Make the popup size itself from the visual viewport, so it works on every phone today: a small attachment that, while the dialog is open, listens to `visualViewport` `resize` and `scroll` and sets `--vv-height` / `--vv-top` on the dialog; the picker's height becomes `min(640px, var(--vv-height, 80dvh))` and it is offset by `--vv-top`. Keep the search input at the top and the results list `flex: 1; min-height: 0; overflow: auto` (already the case), so only the list shrinks.
2. Optionally add `interactive-widget=resizes-content` to the viewport meta as a progressive enhancement, but only after checking the rest of the shell (bottom bar, sticky action bars) on a device, since it is page-wide and changes every screen. It is not required if (1) is done, and combining both is harmless only if the visual and layout viewports then agree (the vars simply equal the full height).
3. Do not use the VirtualKeyboard API (no iOS) and do not rely on `dvh`/`svh` for the keyboard.

## Open items (the prototype should settle)

- Real-device check of iOS Safari and the installed PWA (standalone) for the VisualViewport approach, including `offsetTop` behaviour when the input is focused, and Safari 27.3 with `resizes-content`.
- Whether `dvh` shrinks with the keyboard under `resizes-content` in each browser (derived from MDN/WebKit wording, not measured).
- Firefox Android version for `interactive-widget` (only secondary sources read).
