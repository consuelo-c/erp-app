# Test seam for D1/R2 bindings under kit 3, and loading Vitest without the Cloudflare plugin

Research for ticket #1131 (map #1130). Facts only, no decision. Versions read: `@sveltejs/kit` 3.5.3 and `@sveltejs/adapter-cloudflare` 10.0.1 (both from `npm pack` tarballs), `@cloudflare/vite-plugin` 2.2.0, `@cloudflare/vitest-plugin` 1.13.0, `@cloudflare/vitest-pool-workers` 0.23.0 (all `latest` on 2026-12-17). The repo has Vitest 5.1.2 and Vite 8.4.3 (`package-lock.json`).

Not run: nothing was installed or executed, so every "works / fails" below is from docs, source or issue threads, and is marked when it is only that.

## 0. What the repo does today

- Bindings are read in `src/lib/server/platform.ts`: `getEnv(platform)` / `getDb(platform)` take `event.platform`. 95 non-test files in `src/` mention `platform`; 36 test files do (34 under `src/routes/`, plus `src/hooks.server.test.ts` and `src/lib/server/platform.test.ts`).
- Tests fake `platform: { env: { DB: db } }`, with `db` from `createMemoryD1()` (`src/lib/server/db/memory-d1.ts`): `node:sqlite` `DatabaseSync(':memory:')`, migrations read from `migrations/*.sql` with `fs.readdirSync`, and a hand-written D1 surface (`prepare().bind().first/all/run` and `batch`). `countStatements` monkey-patches `db.prepare`.
- R2: `BUCKET` is declared in `wrangler.jsonc` and typed by `wrangler types`, but `rg 'BUCKET|R2' src` finds no use in `src/`. No test fakes an R2 today.
- `vite.config.ts` has a single Vitest project (`server`, `environment: 'node'`) that `extends: './vite.config.ts'`, so it inherits `sveltekit({ adapter: adapter() })`.

## 1. How kit 3 / adapter 10 give bindings

- Kit 3 migration guide, "adapter-cloudflare": Cloudflare APIs are no longer on `platform`; `env`, `waitUntil` and the other `ctx` APIs are imported from `cloudflare:workers`; `cf` is `request.cf`; `caches` is a global. (https://svelte.dev/docs/kit/migrating-to-sveltekit-3)
- The adapter doc says `env` "is available on the `cloudflare:workers` module" and that local bindings are created from `cloudflare.config.ts` and "used to populate `env` during development and preview". (https://svelte.dev/docs/kit/adapter-cloudflare)
- `App.Platform` still exists in kit 3 as an empty extension point ("if your adapter provides platform-specific context via `event.platform`"), and adapter 10 provides none. (https://svelte.dev/docs/kit/types)

## 2. Does `cloudflare:workers` resolve in `vite dev` and `vite build`? (from adapter 10.0.1 source)

- Plugin `vite-plugin-sveltekit-adapter-cloudflare-virtual-workers-module` (`platform.js`) has `resolveId` for exactly `cloudflare:workers`, returning the stub `src/virtual-cloudflare-workers.js` with `external: true`. It applies in dev and build, not in preview (`is_dev_or_build = !env.isPreview`, `utils.js`).
- In dev, the stub's `env` is a `Proxy` over `globalThis.__sveltekit_cloudflare_platform.env`, which is a Wrangler `getPlatformProxy()` started in `configureServer`. State persists to `.cloudflare/state/v3` by default (`persistState`, default `true`).
- The stub also exports `withEnv`, `withEnvAndExports` (an `AsyncLocalStorage` override of `env`), `waitUntil` (no-op), and `exports` (throws "not available in dev mode"). Every access throws `Cannot access cloudflare:workers in a prerenderable route` when there is no proxy.
- In build, the stub import is string-replaced back to the real `cloudflare:workers` in the server output (`replace_stub` in `index.js`), and the Worker runs in workerd, where it is the runtime's own module. During `vite preview` the built Worker runs in workerd through the Cloudflare Vite plugin.
- Config: the adapter reads `cloudflare.config.ts` from the Vite root (the `config` and `platformProxy` options throw if passed). Cloudflare's Vite plugin v2 "does not load Wrangler configuration files" (https://developers.cloudflare.com/workers/vite-plugin/v2-beta/). So `wrangler.jsonc` stops driving dev, build and preview; `wrangler d1 migrations apply` is a separate Wrangler matter (the migrate guide, https://developers.cloudflare.com/cf/wrangler/migrate/, has a "D1 migrations" section, not read in detail here).

## 3. Types

- Kit's migration guide: "To make these types available to your app, install `wrangler` and run `wrangler types`" (that is the line the repo already follows: `package.json` runs `wrangler types --env-file .env.example`, and `tsconfig.json` has `types: ["./worker-configuration.d.ts"]`).
- Adapter doc (10): "see Cloudflare's generated types documentation" (https://developers.cloudflare.com/workers/vite-plugin/v2-beta/#generated-types). Vite plugin v2 writes `.cloudflare/types/index.d.ts` on dev and build, inferred from `cloudflare.config.ts`, including runtime types for the compatibility date and flags; `cf workers types` writes the same file. Docs say to add `"cloudflare.config.ts"` and `".cloudflare/types"` to `tsconfig.json` `include`. Per https://developers.cloudflare.com/cf/projects/ that file "contains the `Env` binding types and the Workers runtime types".
- Not confirmed from source here: whether `import { env } from 'cloudflare:workers'` is typed from that generated `Env` (the adapter doc example declares `cloudflare:workers` by hand in an ambient file; the Vitest plugin docs show augmenting `ProvidedEnv` for tests).
- The repo's `App.Platform` (`env`, `ctx`, `caches`, `cf`) has nothing left to type once `event.platform` is gone.

## 4. Test seams for D1 and R2

All options assume the code under test imports `env` from `cloudflare:workers` (directly or via a wrapper).

### A. `vi.mock('cloudflare:workers')` with a mutable `env`

- Vitest: modules that do not exist on disk can be mocked with a `vi.mock` factory, but "by default, Vitest will fail transforming files if it cannot find the source of the import". Two documented fixes: `test.alias` redirect to a file, or a plugin `resolveId` that returns the id. (https://vitest.dev/guide/mocking/modules#mocking-non-existing-module)
- If the adapter's plugins are loaded in the test run, `cloudflare:workers` already resolves to the adapter stub (section 2), but that stub throws without a platform proxy, so a mock factory is still needed.
- `env` must be mutable per test: a `vi.hoisted` object that the factory returns as `env`, with each test replacing `DB` (or a setup file that exposes a `setEnv()` helper). No need to start workerd; `createMemoryD1()` works unchanged because tests stay in Node.
- Cost here: the 36 test files change from `platform: { env: { DB: db } }` to setting that shared env; production code changes from `getDb(platform)` to reading `env.DB`. Does not itself provide R2; an in-memory R2 stand-in would be hand-written (none exists today, and no code uses R2).

### B. Wrapper module that reads `cloudflare:workers`, mocked in tests

- Same mechanism as A, but only the wrapper (for example `platform.ts` exporting `getDb()`/`getEnv()`) imports `cloudflare:workers`, and tests mock the wrapper (or alias it) instead. Services keep their current shape if the wrapper is called at the edge and the db/env is passed down.
- Per Vitest docs, a module mocked with a factory is replaced by the factory's result; the original (and its `cloudflare:workers` import) is not what tests execute. Not verified by running it here whether Vite's import analysis still scans the original file when it is mocked by factory.
- Cost: one mock point instead of one per binding use; tests that import anything reaching the wrapper without mocking it still hit the unresolved `cloudflare:workers` unless alias/`resolveId` is also set.

### C. `@cloudflare/vitest-plugin` (Cloudflare's current Vitest integration)

- The package `@cloudflare/vitest-pool-workers` is the older name. Its latest (0.23.0) peers `vitest ^4.1.0` only, so it does not accept Vitest 5. The current package is `@cloudflare/vitest-plugin` 1.13.0, peer `vitest ^4.1.0 || ^5.0.0`; Cloudflare's docs describe it as the replacement (https://developers.cloudflare.com/workers/testing/vitest-integration/ and its "migrate to the Vitest plugin" guide).
- Config: a `cloudflareTest({ config: true })` Vite plugin (reads `cloudflare.config.ts`), or `wrangler: { configPath }`, or only `miniflare: { bindings, d1Databases, r2Buckets, compatibilityDate }`. (https://developers.cloudflare.com/workers/testing/vitest-integration/configuration/)
- Tests then run inside workerd, with `import { env } from 'cloudflare:workers'` giving real local Miniflare D1/R2, per-test-file storage isolation (storage shared by tests within one file), and `readD1Migrations()` + `applyD1Migrations()` for the schema. Docs: "Custom Vitest `environment`s or `runners` are not supported", `cloudflare:test`/`cloudflare:workers` test helpers "can only be imported from test files that execute in the Workers runtime", V8 coverage unsupported (Istanbul only), fake timers do not affect KV/R2/D1 simulators. (configuration, test-apis and known-issues pages under the same path)
- Fit with the helpers in place: `createMemoryD1` uses `node:sqlite` and `fs` on `migrations/`. Cloudflare's Node compat table lists `node:sqlite` among the "Stub module" entries (enabled from compat date 2026-01-29), which are importable stubs rather than working implementations (https://developers.cloudflare.com/workers/runtime-apis/nodejs/), so `createMemoryD1` would not be expected to work inside workerd and would be replaced by real D1 + migrations. `countStatements` (patching `db.prepare`) is untested against a real binding.
- Tests that need Node (`scripts/**/*.test.js`, `.claude/hooks/*.test.js`, anything on `node:fs`) would need to stay in a separate Node Vitest project.
- Cost: a new devDependency (the developer installs it), `cloudflare.config.ts` or `miniflare` bindings in the Vitest config, all 36+ DB-backed test files re-seeded against real D1 (behavior differences from the hand-written fake become visible, in either direction), workerd start time on every run.

### D. Others (facts, not tried here)

- `test.alias` for `cloudflare:workers` to a repo file exporting a mutable `env` object, set by a setup file (A without `vi.mock`).
- The adapter stub's `withEnv(env, fn)` (`AsyncLocalStorage`): works only when the adapter's plugins are loaded in the Vitest Vite server and a proxy exists (it throws otherwise), which means starting `getPlatformProxy` (workerd) in tests.
- Calling Wrangler's `getPlatformProxy()` from a Vitest global setup for real local D1/R2 in Node. Same workerd cost as C but without the pool; the adapter itself uses it (`platform.js`).
- Keep passing the env as an argument (current style) and read `cloudflare:workers` only in `hooks.server.ts`, putting it in `event.locals`; then only the hook needs a seam. This avoids a module mock but still changes every `platform` consumer.

## 5. Running Vitest without the adapter's plugins

What fails today (ticket #912): Cloudflare's Vite plugin rejects Vitest's `ssr` `resolve.external`. Source of the error: `@cloudflare/vite-plugin` 2.2.0, `validateWorkerEnvironmentOptions`: it throws "The following environment options are incompatible with the Cloudflare Vite plugin: ... `resolve.external`" when the Worker environment's `resolve.external` is `true` or a non-empty array that is not only Node builtins.

What adapter 10.0.1 does about it:

- Its `vite-plugin-sveltekit-adapter-cloudflare-config` plugin has `configEnvironment` (order `post`) that sets `config.resolve.external = []` for `ssr` ("Cloudflare's Vite plugin doesn't allow external SSR deps"). The same line exists in 9.1.0, the version of the #912 attempt.
- Option `worker: false` stops the platform proxy (changelog 10.0.1, #17954) but does not remove the Cloudflare config/environment plugins.
- sveltejs/kit#18007 (closed 2026-12-14): a user on adapter 10.0.1 + Vitest 4.1.8 using `adapter({ worker: process.env.VITEST !== 'true' })` still got the `resolve.external` error. Maintainer (teemingc): "I think that's a Vitest 4 bug. It should be fixed in Vitest 5." Reporter: "Yup, that was it." PR #18013 (skip the Cloudflare integration when `VITEST === 'true'` and `worker: false`) was closed, unmerged.
- Conflict with the repo: Vitest 5.1.2 is installed here, yet #912's attempt (kit 3.5 + adapter 9.1) saw the same error. Whether 10.0.1 + Vitest 5.1.2 starts is not settled by the sources read; the quickest check is running `npx vitest run` on the upgraded branch.

Ways to load Vitest without the plugins (none is stated as the recommended one by kit/adapter docs; the adapter doc has no testing section beyond "Testing locally" via `vite preview`):

1. Mode/env check in `vite.config.ts`: `adapter: process.env.VITEST === 'true' ? undefined : adapter()`. This is the workaround the #18007 reporter used. In kit 3.5.3 the adapter is optional (`kit.adapter?.name` in `src/exports/vite/index.js`), so `sveltekit()` still loads without it. Without the adapter nothing resolves `cloudflare:workers` (needs section 4 A/B/D alias or `resolveId`). Small cost; the config stays one file. Inline projects inherit the root config's plugins (`extends` defaults to `true` since Vitest 5.0, https://vitest.dev/guide/projects).
2. Separate `vitest.config.ts` with its own `sveltekit({ ... })` and no adapter, and `vite.config.ts` keeps the adapter. Vitest also prefers `vitest.config.*` over `vite.config.*` (long-standing Vitest behavior; not re-read on vitest.dev in this research). Costs a second sveltekit option set to keep in sync (`compilerOptions.runes`, `paths.relative`), and the projects in the current `vite.config.ts` `test` block move over (their `extends: './vite.config.ts'` would point to the new file).
3. Keep the adapter in tests and rely on Vitest 5: possible only if the above check shows it starts; then `adapter({ worker: false })` under Vitest avoids the platform proxy, and `cloudflare:workers` needs a mock/alias either way when the proxy is off (the stub throws).
4. `@cloudflare/vitest-plugin` (4C) with `config` pointing at `cloudflare.config.ts`: its own plugin replaces the adapter's in the test run, and "custom environments or runners" are not supported.

## Sources

- https://svelte.dev/docs/kit/migrating-to-sveltekit-3
- https://svelte.dev/docs/kit/adapter-cloudflare
- https://svelte.dev/docs/kit/types
- `@sveltejs/adapter-cloudflare@10.0.1` and `@9.1.0` tarballs: `index.js`, `config.js`, `platform.js`, `utils.js`, `src/virtual-cloudflare-workers.js`, `index.d.ts`; changelog https://github.com/sveltejs/kit/blob/main/packages/adapter-cloudflare/CHANGELOG.md
- `@sveltejs/kit@3.5.3` tarball: `src/exports/vite/index.js`
- `@cloudflare/vite-plugin@2.2.0` tarball: `dist/index.mjs`
- `@cloudflare/vitest-plugin@1.13.0` and `@cloudflare/vitest-pool-workers@0.23.0` `package.json` (peers)
- https://github.com/sveltejs/kit/issues/18007, https://github.com/sveltejs/kit/pull/18013, https://github.com/sveltejs/kit/pull/17954
- https://developers.cloudflare.com/workers/vite-plugin/v2-beta/
- https://developers.cloudflare.com/cf/projects/ ("Generate types"), https://developers.cloudflare.com/cf/wrangler/migrate/
- https://developers.cloudflare.com/workers/testing/vitest-integration/ (configuration, test-apis, known-issues)
- https://developers.cloudflare.com/workers/runtime-apis/bindings/ (`withEnv`), https://developers.cloudflare.com/workers/runtime-apis/nodejs/ (stub modules)
- https://vitest.dev/guide/mocking/modules, https://vitest.dev/guide/projects
