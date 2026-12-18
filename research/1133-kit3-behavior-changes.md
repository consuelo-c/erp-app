# #1133: where kit 3 changes what users of this app see

Map: #1130. Kit 2.70.4 to 3.5.3 (adapter-cloudflare 7.2.8 to 10.0.1). Facts only; which changes to compensate for is the grilling ticket.

## Sources

- SvelteKit 3 migration guide: <https://svelte.dev/docs/kit/migrating-to-sveltekit-3>
- `packages/kit/CHANGELOG.md` 3.0.0 to 3.5.3: <https://github.com/sveltejs/kit/blob/main/packages/kit/CHANGELOG.md>
- Source read from `npm pack @sveltejs/kit@3.5.3` and `@2.70.4` (client `app/forms/client.js`, `client/client.js`, `client/utils.js`, `server/page/actions.js`, `exports/index.js`, `exports/url.js`, `exports/internal/shared.js`, `server/cookie.js`, `server/errors.js`, `app/state/client.svelte.js`). Cited below as `kit3:<path>` / `kit2:<path>` under `src/runtime/`.
- Repo at commit d93b12f.

## Summary

| #   | Kit 3 change                                                                           | Call sites hit                                                     | User sees                                                                    | Flow-breaking                  |
| --- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------ |
| 1   | Enhanced form whose action URL differs from the current URL now **navigates** (#16684) | 2 forms cross-page (handled); 16 forms on 8 query-carrying screens | Scroll jumps to top, a history entry is added, the query string is dropped   | **Yes**, on 4 screens (see 1b) |
| 2   | `data-sveltekit-keepfocus` / `-noscroll` ignored (#16558)                              | 1 component, 13 screens                                            | Searching a list scrolls to top and drops focus                              | No (visible, minor)            |
| 3   | `fail()` HTTP status reaches the enhanced fetch (#16200)                               | all `fail()` sites                                                 | Nothing (network panel only)                                                 | No                             |
| 4   | Cookie `path` defaults to `'/'` (#15398)                                               | 0 rely on it (9 set/delete calls, all explicit)                    | Nothing                                                                      | No                             |
| 5   | `error()` message must be a string (#16540)                                            | 59 sites, all already strings                                      | Nothing                                                                      | No                             |
| 6   | External `redirect()` needs `{ external }` (#16198)                                    | 46 sites, none external                                            | Nothing                                                                      | No                             |
| 7   | New-deployment detection, hourly poll (#16496)                                         | global                                                             | Extra `version.json` GETs; hard reload after a deploy on a failed navigation | No (improvement)               |
| 8   | Link to the current URL runs `refreshAll()` (#16572)                                   | every self-link (active menu item)                                 | The loads re-run                                                             | No (improvement)               |

## 1. Enhanced actions: "the action's page" is now compared with the current URL

### What changed

- Kit 2 applied a `success`/`failure` result in place when `location.origin + location.pathname` equalled the action's. Query strings were ignored. A different pathname was silently not applied (`kit2:app/forms.js:109-117`).
- Kit 3 compares pathname **and every search parameter** (`kit3:client/client.js:3031-3051`, `is_current_location`). The server sends `result.location` = the action URL minus the `?/name` key (`kit3:server/page/actions.js:74-88`). If `update()` runs and the location differs, kit calls `goto(location, { type: 'form', action_result })` (`kit3:app/forms/client.js:88-110`, `kit3:client/client.js:3063-3069`).
- That `goto` uses defaults: `reset: true` (scroll to top, blur the active element, focus reset) and no `replace`, so a new history entry is pushed (`kit3:client/client.js:688-740`). `beforeNavigate` callbacks run.
- Redirect results and custom callbacks that do not call `update()` are unaffected. `update({ navigate: false })` opts out.

The trap in this app: `action="?/name"` is a relative URL, so it **replaces the whole query string** (`/pedidos/12?pago=5` posts to `/pedidos/12?/cancelar`). Forms without an `action` attribute post to the full current URL and are not affected.

### 1a. Cross-page forms (2) - handled, no change

`src/routes/(app)/IncidentCards.svelte:172` (`?/responsable`) and `:211` (`?/revertir`) post to `/novedades/[id]` from the order detail (`OrderDetail.svelte:312`). Success is always `redirect(303, ...)` (`novedades/[id]/+page.server.ts:68,80`), which both kits follow. On failure the callback `keepMessage` (`IncidentCards.svelte:87-93`) does not call `update()`, and `createMessageErrors.submit` (`src/lib/form-errors.svelte.ts`) only reads `result.data[key]`. So no navigation happens. Only matters if `keepMessage` ever starts calling `update()` on failure.

### 1b. Same-page forms with `action="?/x"` on screens that carry a query string (16 forms)

All call `update()` (`closeOnSuccess`, `keepValues`, `closeOnSave`, `submit(...)` wrappers) and return data on success (`{ cancelled }`, `{ saved }`, `{ advanced }`, `{ noteAdded }`...) or `fail(400, ...)`. With a non-empty query in the address bar, each of those results now navigates.

| Screen (URL with query)                                                                               | Query source                                                                                                                                          | Forms (file:line)                                                                                                                                | Result today in kit 2                                       | Result in kit 3                                                                                                                                                                                                                                                             | Breaks a flow         |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `/horas/empleado?empleado&dia&semana`, `/horas?dia&semana`                                            | `horas/empleado/+page.server.ts:48-50`, `horas/+page.server.ts:18-19`                                                                                 | `horas/DayPunches.svelte:123` (`?/borrar`), `:145` (`?/marcar`); host `HoursView.svelte:34`                                                      | Saves the punch, modal closes, same day stays               | Success navigates to `/horas/empleado`: **`dia` and `semana` are lost, the screen shows today**; (employee survives via the `chosen_employee` cookie, `chosen-employee.ts:10`). Failure navigates too, so the day the user was correcting changes                           | **Yes**               |
| `/nomina/nueva?semana&empleado`                                                                       | `nomina/nueva/+page.server.ts:15-19`; links `Settlement.svelte:100`                                                                                   | `Settlement.svelte:254` (`?/guardar`, success `{ saved: true }` in `nomina/actions.ts:20-22`); NoteThread at `:436`                              | Notice "Borrador guardado", same week                       | **`semana` is lost, a past week lands on the default week**, with the "saved" notice on a different week                                                                                                                                                                    | **Yes**               |
| `/nomina/nueva?...` or `/nomina/[id]?pago` with unsaved edits                                         | `UnsavedChangesGuard` at `Settlement.svelte:197`                                                                                                      | Any other form on the page (`?/agregarNota` NoteThread `:436`, `?/anularPago` `:455`)                                                            | Note added in place                                         | The navigation is of type `'form'`, so `beforeNavigate` in `lib/components/UnsavedChangesGuard.svelte:37-49` cancels it and opens "Salir sin guardar" when the settlement form is dirty. Choosing "leave" runs `goto(to.url)`, losing the typed edits and the action result | **Yes**               |
| `/despachos/[id]?pago&<kept origin params>`                                                           | `despachos/[id]/+page.ts:20-22`, `despachos/[id]/+page.svelte:143-147` (`originSearch` builds the back link to the list day), `pagos/volver.ts:15-17` | `despachos/[id]/+page.svelte:230` (`?/avanzar`); NoteThread via `OrderDetail.svelte:327`                                                         | Status advances, modal closes, back link keeps the list day | Navigates to `/despachos/[id]`: **the origin params are lost, the back button goes to the default day/list instead of where the user came from**; `?pago` notice disappears                                                                                                 | **Yes** (back target) |
| `/pedidos/[id]?pago` (`?guardado` is stripped by `replaceState` at `pedidos/[id]/+page.svelte:41-46`) | `pedidos/[id]/+page.server.ts:34`, `pagos/volver.ts:41-43`                                                                                            | `+page.svelte:263` (`?/cancelar`), `CorrectStatusSheet.svelte:72` (`?/corregir`, host `+page.svelte:240`), NoteThread (`OrderDetail.svelte:327`) | In place                                                    | Only when `?pago` is present: navigates to `/pedidos/[id]`, page scrolls to top, the payment notice (`OrderDetail.svelte:76`) goes away, history entry added                                                                                                                | No (visible)          |
| `/cotizaciones/[id]?guardado`                                                                         | `cotizaciones/nueva/+page.server.ts:43`, `editar/+page.server.ts:36`; notice `+page.svelte:125` (not stripped)                                        | `+page.svelte:247` (`?/cancelar`), NoteThread `:226`                                                                                             | In place                                                    | Navigates to `/cotizaciones/[id]`, the "guardado" notice goes away, scroll top                                                                                                                                                                                              | No (visible)          |
| `/caja/[id]?aviso=registrado\|editado`                                                                | `pagos/+page.server.ts:190`; notices `caja/[id]/+page.svelte:25-26`                                                                                   | NoteThread `caja/[id]/+page.svelte:215`                                                                                                          | In place                                                    | Notice goes away, scroll top                                                                                                                                                                                                                                                | No (visible)          |
| `/pedidos/[id]`, `/despachos/[id]` after a save with `?guardado` etc.                                 |                                                                                                                                                       | covered above                                                                                                                                    |                                                             |                                                                                                                                                                                                                                                                             |                       |

Form count in 1b: DayPunches 2, Settlement 2 + 1 NoteThread (2 forms), despachos 1 + NoteThread (2), pedidos 1 + CorrectStatusSheet 1 + NoteThread (2), cotizaciones 1 + NoteThread (2), caja NoteThread (2) = 16 form elements on 8 screens (NoteThread contributes `NoteThread.svelte:118` and `:143` wherever it is hosted).

### 1c. Same-page forms where the query is always empty - unchanged

`action="?/x"` on screens no in-app link or redirect gives a query string: `inventario/nuevo/+page.svelte:235`; `inventario/[id]/+page.svelte:378,427,462`; `personal/[id]/+page.svelte:96,116` (DateForm) and its NoteThread `:131`; `logins/[id]/+page.svelte:79,90,98`; `configuracion/festivos/+page.svelte:334,411`; `configuracion/temporada/+page.svelte:79`; `configuracion/etiquetas/+page.svelte:96,126,189`; `contactos/[id]/+page.svelte:44` and `productos/[id]/+page.svelte:36` (NoteThread). A user who edits the URL by hand to add a query would hit the same behaviour as 1b.

### 1d. Forms with no `action` attribute - unchanged

The other ~22 `use:enhance` sites (login, pagos forms, OrderForm, QuoteForm, EmployeeForm, settings forms, HandoverForm, etc.) post to the full current URL, so the action location equals the current one in every case, including `/pagos?pedido&volver` and `/novedades/nueva?volver`. Native forms without `use:enhance` (`LogoutButton.svelte:20`, `ContactForm` action prop) are untouched.

## 2. `data-sveltekit-keepfocus` and `data-sveltekit-noscroll` are ignored

Kit 3 reads only `data-sveltekit-reset` (`kit3:client/utils.js:171-215`); the two old attributes only produce a dev warning `link_option_replaced` (`kit3:client/utils.js:179-186`). Kit 2 honoured them (`kit2:client/client.js`).

Call site: `src/lib/components/ListSearchForm.svelte:72-73`, used by 13 screens (`<ListSearchForm`). After a search/filter submit the page now scrolls to the top and the input loses focus (the keyboard closes on a phone). The dev warning also counts against the "no deprecation warnings" rule. Kit's own replacement: `data-sveltekit-reset="false"`. Not flow-breaking.

## 3. `fail()` status reaches the enhanced form

- Kit 2 answered a `fail(400)` action with HTTP 200 and the status in the body; kit 3 answers with the real status (`kit3:server/page/actions.js:61-64`, `{ status: result.status }`). The client copies `response.status` into the result and still parses the body for non-OK responses (`kit3:app/forms/client.js:199-218`).
- `page.status` was already set from `result.status` in kit 2 (`kit2:client/client.js:2606`), so UI logic reading it is identical: `src/routes/(app)/+layout.svelte:24` (403 only) and `src/lib/components/UnsavedChangesGuard.svelte:32-34` (`400 <= page.status`).
- `src/service-worker.ts:59-62` returns early for any non-GET, so no cached or intercepted POST changes.
- Errors thrown from actions (`error()`, `requireRole`) already used their real status.
- Tests call the action handlers directly; none read an HTTP status from an enhanced response.
- What changes: 4xx counts in the browser network panel and Cloudflare request metrics, one per failed validation. Invisible to users.

## 4. Cookie `path` defaults to `'/'`

All 9 write sites pass `path` explicitly: `src/lib/server/session-cookie.ts:6,16` (`/`), `chosen-employee.ts:10` (`/`), `list-filters.ts:26,31,45,54` (`OPTIONS.path` `/`, `:14`), `reschedule-warning.ts:14,22` (`path: detailPath`, the `/despachos/[id]` page; read by `despachos/[id]/detalle/+server.ts:26`, a child path, so it is still sent). Nothing relies on the default, so nothing changes. Related, invisible here:

- `cookie` v2 makes names ASCII-only (`kit3 CHANGELOG 3.0.0`): all names are ASCII (`session`, `chosen_employee`, `reschedule_warning`, `filters_*`).
- Secure defaults to `false` in dev only; every site sets `secure: true`.
- A dev-only `cookie_path_mismatch` warning exists (`kit3:server/cookie.js:109-123`); 3.5.3 stops it firing for the trailing-slash case.

## 5. `error()` messages must be strings

- Kit 3.5.3 `error(status, message, properties)`: a non-string second argument still works but logs `error_body_deprecated` in dev and is split into message plus properties (`kit3:exports/index.js:83-97`).
- Repo: 59 `error(` call sites, all pass a string (`rg -n "^\s*error\(" src --glob '!*.test.ts'`). Non-literal arguments: `pagos/+page.server.ts:89` (`found.allows.edit`) and `:100` (`offset.message`), `nomina/[id]/comprobante/+page.server.ts:26` (`MISSING[...]`), `despachos/+page.ts:22` and `despachos/[id]/+page.ts:30` (`NO_CACHE_MESSAGE`), `reportes/alistar/+page.ts:23`, `src/lib/offline.ts:28` (`body?.message ?? '...'`). No call uses an object form.
- The error body now always carries `status` (`HttpError` body = `{ status, message }`, `kit3:exports/internal/shared.js:3-10`; kit 2 body was `{ message }`, `kit2:exports/internal/index.js:3-17`). Consumers read only `message`: `src/routes/+error.svelte:18`, `(app)/+error.svelte:31,33`, `mi-pedido/[token]/+error.svelte:9`, `mi-cotizacion/[token]/+error.svelte:9`, `offline.ts:27`; tests read `thrown.body.message`. JSON error bodies from `+server.ts` (`despachos/[id]/detalle`, `*/historial/[evento]`) gain one field.
- All errors now run through `handleError`. The app has no `handleError`; kit's default logs only unknown errors (`kit3:server/errors.js:119-150`), so 404/403 stay silent.
- Invisible.

## 6. External redirects need `{ external }`

- `redirect()` validates the location in production too (`kit3:exports/index.js:126-139`, `kit3:exports/url.js:42-68`); an absolute URL on another origin throws unless `{ external }` is passed.
- Repo: 46 `redirect(` sites in 33 files. None targets another origin: they use `resolve(...)`, or `volver` values that `getReturnHref` / `getIncidentReturnHref` (`pagos/volver.ts:20-38`, `novedades/volver.ts:5-21`) only return as `resolve()` output, `/caja/<n>`, or the despachos path plus a filtered query; `list-filters.ts:27,37` use `url.pathname`, and `hooks.server.ts:22-24,28` returns 404 for `//` pathnames before any handler runs.
- Invisible.

## 7. New-deployment detection

Kit 3 sets `version.pollInterval` to 1 hour, also checks `/_app/version.json` on tab focus/visibility, reads `x-sveltekit-version` on data and form responses, and on a failed navigation or failed node import with a newer build updates the service worker and hard-reloads (`kit3:app/state/client.svelte.js:132-200`, `kit3:client/client.js:1536-1546,2077-2083,3126-3141`). The app does not use `updated` and sets no `version` option. `check()` swallows fetch failures (`:173`), so offline use is unaffected, and the service worker does not intercept the request (`service-worker.ts:59-70`). Visible effect: extra background GETs; after a deploy, a stale tab recovers with a reload instead of a broken navigation.

## 8. Link to the current URL refreshes everything

Clicking an `<a>` whose URL equals the current one now runs `refreshAll()` (#16572). Applies to any self-link, e.g. the active item of the app menu (`(app)/+layout.svelte`). Not enumerated per anchor. Improvement: the same as a refresh without a page reload.

## Other kit 3 behaviors checked, no call site or no visible effect

- `goto` rejects non-route URLs: only `lib/components/UnsavedChangesGuard.svelte:47`, with an in-app `to.url`. `delta` exists only for popstate: line 46-47 already reads it only when `navigation.type === 'popstate'`. `preloadData` error result: no calls (`data-sveltekit-preload-data` at `src/app.html:20` is unaffected).
- 204: no `+server.ts` returns 204 (`rg`); actions returning no data would answer 204 (all return objects or redirect).
- Cross-origin POST without `Content-Type` rejected: the only hand-written POST fetch is same-origin (`inventario/[id]/+page.svelte:83-86`).
- `invalidateAll` deprecated: `configuracion/numeracion/+page.svelte:3,55` (still works).
- Deprecated, behavior-neutral (API work for other tickets): `json()` 14 `+server.ts` sites, `replaceState` `pedidos/[id]/+page.svelte:44`, `$service-worker` import `src/service-worker.ts:6` (removed; build error), service worker registered with `type: 'module'`.
- Not used: `$app/stores`, `src/params`, remote functions, `csrf.checkOrigin`, `handleValidationError`, `+server.ts` 204s, `paths.base`.

## Needs-compensation candidates (for the grilling ticket)

Only 1b and 2 change what users see in a way that matters.

- Same-page `?/x` forms on screens with a query (1b): either give those forms an action that keeps the query (omit `action`, or `action={'?/x&' + ...}` style), or call `update({ navigate: false })` from the shared callbacks. The affected screens are horas, nomina/nueva, despachos/[id] (breaking) and pedidos/[id], cotizaciones/[id], caja/[id] (cosmetic). A shared fix in `NoteThread.svelte`, `form-errors.svelte.ts` (`withBannerScroll`) or a local `closeOnSuccess` would cover most of them.
- `ListSearchForm.svelte:72-73`: replace with `data-sveltekit-reset="false"` (also removes the dev warning).
