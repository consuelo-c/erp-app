---
paths:
  - 'src/**/*.svelte'
  - 'src/app.css'
---

# UI rules

- Screens use the Design System's components in `src/lib/components/` (search forms, rows, badges, buttons): extend one before writing a new one, and never restyle a copy in a page.
- No raw enum value reaches the screen: every one goes through `src/lib/labels.ts`.
- Forms show a refusal only through `form-errors.svelte.ts`: `createFormErrors(() => form)`, `FormBanner` first in a `novalidate` form, and `withBannerScroll` wrapping `use:enhance`.
- Components keep the Design System's BEM class names; layout uses the wrappers in `app.css` (`.form-stack`, `.chip-row`, `.detail-list`, `.screen__action`).
- Every screen with an edit form mounts `UnsavedChangesGuard`; one-field forms inside a `Modal` are exempt.
- `{@html}` only takes the output of `renderHelp` or `renderTerms` (`src/lib/server/markdown.ts`).
- The brand (logo, colors, font, radii, voice, messages) lives in [`consuelo-c/branding`](https://github.com/consuelo-c/branding) and the code copies it: when they disagree, the brand wins and the code is fixed. A brand change is made there first, only when the developer asks.
- A detail screen's next step goes in the `NextStep` block at the end of its content; the header's «⋯» menu (`ActionMenu`, in `ScreenHeader`'s `actions` slot) holds the rest, each row tagged with its `group` (`view`, `edit`, `money`, `notes`, `danger`); a form's save is its one labelled button. No pinned or fixed action bar.
- `Button` has two variants: `primary` and `outlined`. Every non-primary button is `outlined` (white, an ink border and the `--button-ledge`, the 6px radius), Cancelar and Volver included; a text button doesn't exist. Where a form has Cancelar, `.screen__action` lays out the pair.
- Controls the driver or warehouse use are at least 48px tall.
- Status-change buttons read «Marcar como {estado}» and are offered to any employee, never hidden as another role's job.
- Meta lines join their facts with « · ».
- A new icon comes from Lucide (24 grid, 2px stroke) and goes into `static/icons.svg`.
- A form the canvas draws on its own is its own route, never embedded in another screen; a `Modal` only confirms or takes one field (a punch's time), never a whole form.
- A `Popup` holds a short form opened from a row of a sheet (the Conteos sheet's count and review), never a form the canvas draws on its own; it is exempt from `UnsavedChangesGuard`, and closing it discards what was typed.
- Every text control (`Input`, `Select`, `Textarea`, `SearchInput`, the stepper, the Markdown editor) is a flat white well: the lighter `--field-border` at 1.5px, the inset `--field-shadow`, no ledge, and the `--focus-ring` on `:focus-visible` only.
- Disabled is a sand fill (`--disabled-bg`), a dashed `--disabled-border` and struck-through text, on every control; never opacity.
- Opacity never shows a state: an inactive or reversed row stays at full contrast and says so with a badge or a line.
- No font size under 12px (`--text-label` is the floor).
- No screen sets its own width: every screen fills the shared `Screen` column (`--content-max-w`), forms included. A narrower block inside a screen (a stat grid) is the exception.
- Every paginated list uses `PAGE_SIZE` (50, in `src/lib/server/query.ts`) and the `Pagination` component, which builds its own links; no page defines its own page size, `pageHref` or pager spacing.
- Two custom fonts only: Fraunces for titles, Public Sans for everything else, every number included (`--type-amount`, `--type-total`, `--type-net`, lining and tabular). Code (help pages, the audit report, the Markdown editor) uses the system monospace, `--font-mono`, never a loaded font. No other `font-family`; a form control takes `font: var(--type-input)` or inherits it. The base size is 16px (`--text-base`).
- The page color (`--surface-page`) is set on `html` as well as `body`, so it fills the viewport behind short and long pages.
