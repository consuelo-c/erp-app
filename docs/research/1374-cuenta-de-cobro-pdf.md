# Can the app make a cuenta de cobro PDF on Cloudflare Workers, and at what cost?

Research for issue #1374, which feeds #1358 (the «Guardar como PDF» request). Written 2026-12-29.

## Short answer

Yes. The best fit is **Cloudflare Browser Run (formerly Browser Rendering) with its `/pdf` quick action**, called from the Worker through a `BROWSER` binding. It renders the page that exists today, so the PDF looks like the printout. At a few hundred cuentas de cobro a month it costs nothing extra on Workers Paid (10 browser hours are included), and it adds no code to the Worker bundle. The cheapest option of all is the browser's own «Imprimir > Guardar como PDF», which the print page already supports.

PDF libraries are a poor fit. pdf-lib and jsPDF cannot turn HTML and CSS into a PDF, so the whole layout would be rebuilt by hand in code and would drift from the print page.

## What the print page is today

- Route: `src/routes/(app)/cuentas-de-cobro/[id]/impresion/` (`+page@.svelte`, `+page.server.ts`). It uses a layout reset (`@`), calls `window.print()`, and sets `@page { size: letter; margin: 0 }`.
- Its load function calls `requireRole(locals.user, POLICIES.receivables)`, so it **needs a signed-in session**. Anyone fetching it from outside (including a headless browser) gets no data without the session cookie.
- Fonts: `src/app.css` declares `@font-face` for `/fonts/PublicSans-Variable.woff2` (26 KB) and `/fonts/Fraunces-SemiBold.woff2` (18 KB). The logo is `static/banquetes-consuelo-c-logo.svg` (about 30 KB, an SVG).
- The page paginates itself (`splitOrdersIntoPages`), so one print page layout is the single source of truth.

## Comparison

| Option                                     | Works on the plan?         | Monthly cost, a few hundred PDFs                                            | Bundle-size cost                                    | Fidelity to the print page                                                           | Work involved                                             |
| ------------------------------------------ | -------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Browser Run `/pdf` from the Worker         | Free and Paid, with limits | About $0 on Paid (10 h included); within the Free daily cap for a few a day | None (a binding, no library)                        | Highest: real Chromium renders the same page, CSS `@page` included                   | Low to medium: binding, one endpoint, auth for the render |
| PDF library in the Worker (pdf-lib, jsPDF) | Yes, with caveats          | $0 extra                                                                    | Adds the library plus embedded fonts                | Low: layout rebuilt by hand, no CSS, SVG logo needs converting                       | High, and two layouts to keep in step                     |
| PDF library in the browser                 | Yes                        | $0                                                                          | Adds the library to the client (can be lazy-loaded) | Medium to low: `jsPDF.html()` rasterizes through html2canvas; or a hand-built layout | Medium to high                                            |
| No PDF: «Imprimir > Guardar como PDF»      | Yes                        | $0                                                                          | None                                                | Identical to what the print page shows today                                         | None (already works)                                      |

## Option 1: Cloudflare Browser Run (Browser Rendering)

Facts, all from the Cloudflare docs:

- **Pricing.** Workers Free: 10 minutes of browser time per day. Workers Paid: 10 hours a month included, then $0.09 per extra hour. Quick actions are billed for browser hours only; the concurrent-browser charge applies only to browser sessions (Puppeteer, Playwright). Monthly time is rounded to the nearest hour. Source: <https://developers.cloudflare.com/browser-rendering/pricing/>
- **Limits.** Free: 1 quick-action request every 10 seconds, 3 concurrent browsers (sessions), 60 s inactivity timeout. Paid: 30 quick-action requests per second. Source: <https://developers.cloudflare.com/browser-rendering/limits/>
- **Calling it from a Worker.** Add a `browser` binding (for example `BROWSER`) and call `env.BROWSER.quickAction("pdf", ...)`. No API token is needed. This needs a compatibility date of 2026-03-24 or later; the app uses 2026-09-29, so it qualifies. Locally it drives Chrome on the developer's machine; `remote: true` uses the managed service. Source: <https://developers.cloudflare.com/browser-rendering/rest-api/>
- **The `/pdf` endpoint.** Takes `url` or `html`, plus `pdfOptions` (format, margin, header and footer templates, and `preferCSSPageSize` appears in an example but is not explained), `addStyleTag`, `gotoOptions` (`waitUntil`, timeout up to 60 s), `waitForSelector`, `cookies`, and `authenticate` (HTTP basic credentials only). Sources: <https://developers.cloudflare.com/browser-rendering/rest-api/pdf-endpoint/> and <https://developers.cloudflare.com/api/resources/browser_rendering/subresources/pdf/methods/create/>
- **Fonts.** The managed Chromium has a fixed set of pre-installed fonts and falls back to a similar one otherwise. Custom fonts are injected per render with `addStyleTag` (an `@font-face` pointing to a URL or a base64 data URI). Source: <https://developers.cloudflare.com/browser-rendering/features/custom-fonts/>

Cost at scale: a render takes a few seconds. Even at 10 seconds each, 300 PDFs is about 50 minutes, well under the 10 included hours. This is an estimate; real timing should be measured on the first build. Failures from `waitForTimeout` are not charged.

Open points the docs do not settle (verify when building):

1. **Auth.** The print page needs a session. The docs list a `cookies` parameter, but do not say whether it can carry a session cookie to your own site, so this must be tested. There are three ways around it:
   - Pass the signed-in user's session cookie in `cookies`. Simple, but the Worker forwards a live credential to Cloudflare's browser.
   - Render from a token link. Issue #1359 plans a public, token-based client link to the cuenta de cobro. If the PDF is rendered from that public page, no cookie is needed, and the PDF button and the client link share one view. This is the cleanest fit.
   - Server-render the print markup to a string in the Worker and send it as `html`. Then `/pdf` never calls back to the app. Fonts and the logo then have to be inlined (base64) or reachable by public URL.
2. **Fonts.** If the page loads from a public URL, its own `@font-face` rules should fetch `/fonts/*.woff2` from the live site. The docs only describe `addStyleTag` for custom fonts, so test that the page's own rules are enough; otherwise inject the two woff2 files (44 KB together) as base64.
3. **`@page` size.** `preferCSSPageSize` is shown in an example without an explanation; confirm it picks up `size: letter; margin: 0`, or set `format: "letter"` and zero margins in `pdfOptions`.
4. **Plan.** I could not see which Workers plan the app runs on. The Free plan works for occasional use (10 minutes a day, one request every 10 seconds); the Paid plan removes the practical limits.

Work involved: add the binding to `cloudflare.config.ts` (the developer runs Wrangler and `cf` commands), add a `GET` endpoint that returns `application/pdf` with a filename, add a «Guardar como PDF» button, and test fonts and page breaks. Also add a fallback message for when the render fails or times out.

## Option 2: PDF library in the Worker

- **pdf-lib** 1.17.1, MIT. Designed for "any modern JavaScript runtime" but its README does not list Cloudflare Workers as tested. It does **not** support HTML or CSS; its README points to Puppeteer for that. Custom fonts need `@pdf-lib/fontkit`, and SVG support is limited to path strings, so the logo must be converted to PNG or redrawn. The npm package is 19.5 MB unpacked (the built bundle is far smaller; I did not measure it). Sources: <https://github.com/Hopding/pdf-lib>, <https://registry.npmjs.org/pdf-lib/latest>
- **jsPDF** 4.2.1, MIT, 30.2 MB unpacked. Its `html()` method depends on `html2canvas` (and `dompurify` for strings), which need a browser DOM, so it does not run in a Worker. Without `html()`, text is placed by coordinates by hand. UTF-8 text needs a registered TTF font. Sources: <https://github.com/parallax/jsPDF>, <https://registry.npmjs.org/jspdf/latest>
- **Platform limits.** The Worker bundle is limited to 64 MiB uncompressed on both plans; 128 MB memory; 10 ms CPU per request on Free, 30 s default on Paid. A small PDF fits, but 10 ms CPU on Free is tight. Source: <https://developers.cloudflare.com/workers/platform/limits/>
- **Fonts.** Fraunces and Public Sans ship as woff2. pdf-lib's fontkit and jsPDF's `addFont` are documented for TTF/OpenType; woff2 would need converting (not verified here). A variable font (Public Sans) adds more risk.
- **Fidelity and upkeep.** Every layout rule in the print page (pagination, tables, totals, spacing) would be rewritten as drawing code and kept in step with the Svelte page forever. This is the highest long-term cost.

## Option 3: PDF library in the browser

- The same libraries work in the browser, and a lazy `import()` keeps them out of the main bundle, so the cost is paid only when someone clicks the button.
- `jsPDF.html()` renders the page to a canvas with html2canvas and places the image in the PDF. The result is a picture, not selectable text, and it is unreliable with `@page` and page breaks. This is the usual weak point of this approach (my judgment; the jsPDF README only states the html2canvas dependency).
- A hand-built layout with pdf-lib or jsPDF has the same duplication problem as option 2.
- It does avoid the auth problem, since the page is already open with the user's session.

## Option 4: «Imprimir > Guardar como PDF»

- Already works: the print page has an «Imprimir» button calling `window.print()` and a `letter` `@page` rule, and every desktop browser and most phone browsers offer «Guardar como PDF» in the print dialog.
- Zero cost, zero bundle, perfect fidelity (it is the same render the user sees).
- The gap: it is a manual step, and the PDF is generated on the user's device, so the server cannot attach it to an email or send it by WhatsApp. If the real need is «the client wants it by email», the staff member can save the PDF and attach it themselves.
- A small improvement at no cost: rename the button to «Imprimir o guardar como PDF», and set `<title>` to `Cuenta de cobro Nº <id>`, because browsers use the page title as the default PDF file name (the print page already sets a title of this form).

## Recommendation

1. **Decide whether a server-made PDF is needed.** If staff only need to save a PDF and attach it, option 4 with a clearer button label already meets #1358 for free.
2. **If the app must produce the PDF itself** (for a download link the client can open, or later for sending), use **Browser Run `/pdf`**. Render from the token link planned in #1359 so no session cookie has to leave the app. Cost is $0 at this volume; the bundle does not grow; fidelity matches the print page.
3. **Do not build a PDF with pdf-lib or jsPDF.** It duplicates the layout, loses the CSS pagination, and its Worker support and font handling are unconfirmed.

Before committing to option 2, a spike should check three things against the real service: that the page's own `@font-face` rules load the two fonts, that `@page { size: letter }` is honoured, and that rendering from a token URL needs no cookie.
