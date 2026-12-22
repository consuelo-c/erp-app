# Reading the root `.dev.vars` under adapter-cloudflare 10 (#1186)

Question: how can `vite dev` and `vite preview` read the root `.dev.vars` without the `set -a && . ./.dev.vars` prefix in the `dev` and `preview` scripts, and does that also silence the "Missing required secrets" warning for `bindings.secret()`?

Versions read: `@sveltejs/adapter-cloudflare` 10.0.2 (repo has 10.0.1), `wrangler` 4.177.0 (repo 4.173.1), `cf` 1.3.0, `@cloudflare/config` 1.3.1, `@cloudflare/vite-plugin` 2.2.3. Read from `npm pack` tarballs, nothing run.

## Answer

- Upstream has not changed. The adapter (10.0.2, the latest 10.x) still does not read the root `.dev.vars` and does not pass `envFiles` to `getPlatformProxy`. No adapter option exists for it.
- Best repo-side fix: load `.dev.vars` into `process.env` at the top of `vite.config.ts`, guarded for a missing file. Wrangler reads `process.env` for declared secrets, so it also removes the `Missing required secrets` warning. It is the same effect as today's script prefix, with no script change.
- Preview is the one part not proven from source (see "Open points").

## Findings

### 1. The adapter passes no env options

`packages/adapter-cloudflare/platform.js` (10.0.2) writes the converted config to `<root>/<outDir>/cloudflare/wrangler.json` and calls:

```js
return getPlatformProxy({ ...options, configPath: config_path });
```

`options` holds only `persist` and `remoteBindings` (built in `configResolved`). No `envFiles`, no `environment`. The adapter's own `process.env` handling (`utils.js` `sync_process_env`) only copies text and JSON bindings from `cloudflare.config.ts` into `process.env`; it never loads files.

Upstream issue https://github.com/sveltejs/kit/issues/17968 ("Environment variables differ between dev and preview", open) is about parity: undeclared shell and `.env` values leaking into dev, shell values beating config, secrets read from both `.dev.vars` and `.env`, a declared secret with no local value not warning, JSON vars as strings. It does not ask for the root `.dev.vars` to be read, and the only comment (a bot) says a fix needs cross-subsystem design and is tied to workerd-in-dev work (https://github.com/sveltejs/kit/issues/17749). #1147 cites it as context; it is not a fix to wait for. A search of sveltejs/kit issues for "dev.vars" found no open issue or PR about the location.

### 2. How Wrangler finds local secrets

`wrangler-dist/cli.js`, `getVarsForDev` (dev-helpers `dev-vars.ts`) and `getPlatformProxy`:

- `configDir` is the directory of `configPath`, here `.svelte-kit/cloudflare/`.
- If `envFiles` is empty or unset: look for `.dev.vars` in `configDir`. If it is not there, and `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV` is not `"false"`, load `.env`, `.env.local` (plus `.env.<env>` variants) from `configDir`.
- If `envFiles` is set: `.dev.vars` is not read at all. Only the listed dotenv-format files are loaded, with paths resolved against `configDir`. (So `envFiles: ['../../.dev.vars']` would work, as the file is dotenv syntax, but the adapter gives no way to set it.)
- The `.env` branch calls `loadDotEnv` with `includeProcessEnv: !!secrets || getCloudflareIncludeProcessEnvFromEnv()`. `cloudflare.config.ts` declares `bindings.secret()`, which `@cloudflare/config` 1.3.1 converts to `secrets: { required: [...] }` in the Wrangler config. So `secrets` is set, and `process.env` is merged in. This is the "Using secrets defined in process.env" line.
- With `secrets` defined, only keys in `secrets.required` (or existing config vars) are kept. Then the warning: `Missing required secrets: X, Y. Add them to .dev.vars, .env, or set as environment variables.` fires for each required key absent from what was loaded.
- `getPlatformProxy` JSDoc for `envFiles` confirms: "relative to the project directory", the directory of `configPath`.

Consequences: a root `.env` is not read either (wrong directory), so "a `.env` file Wrangler also reads" does not work at the root. Anything that puts the two names in `process.env` before the proxy starts satisfies Wrangler and removes the warning. The adapter's `platform_key` also hashes `process.env[name]` of each required secret when the proxy starts, so the values must be set before the Vite plugins run.

### 3. `cf` package

`cf` 1.3.0 `dist` and README have no `.dev.vars`, `envFiles` or `--env-file` handling. It does not help here.

### 4. Preview

`@cloudflare/vite-plugin` 2.2.3 `dist` has no `.dev.vars`/`envFiles`/`secrets` strings; miniflare 5.20261217.1 `dist` has none either. The secrets for preview reach workerd by a path not found in these packages, so whether `vite preview` reads `process.env` the same way is not proven here. See open points.

## Options, ranked

| #   | Option                                                                                                                          | Covers dev                             | Covers `bindings.secret()` warning | Cost                                                                                                                                                                                                                                    | Notes                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | In `vite.config.ts`, before `defineConfig`: `if (existsSync('.dev.vars')) process.loadEnvFile('.dev.vars')`                     | yes, by 2 above                        | yes                                | 2 lines, no script change, no dependency. Needs Node 20.12 / 21.7+ (`process.loadEnvFile`; docs not fully re-read, version from Node release notes knowledge)                                                                           | Does not override variables already in the shell (Node's behavior), so CI or a manual export still wins. Guard keeps CI builds and Vitest (which loads `vite.config.ts`) working when the file is absent. Values land in the Vite process `process.env`, which is already true of today's script prefix (and is gap 1/2 in #17968) |
| 2   | Scripts use Node's `--env-file-if-exists=.dev.vars` (`node --env-file-if-exists=.dev.vars ./node_modules/vite/bin/vite.js dev`) | yes                                    | yes                                | Still a script workaround, so it misses the ticket's goal; needs Node 22.9+; `--env-file` since 20.6. Docs say existing env wins and a missing file errors for `--env-file` only                                                        | More robust than `. ./.dev.vars` (no shell parsing of values), but not "plain `vite dev`"                                                                                                                                                                                                                                          |
| 3   | Symlink `.svelte-kit/cloudflare/.dev.vars` to `../../.dev.vars`                                                                 | yes (Wrangler finds it in `configDir`) | yes                                | A `prepare` or setup step the developer must remember; the adapter and `svelte-kit sync` own `.svelte-kit/`, and whether either clears `.svelte-kit/cloudflare/` was not verified. `npm run dev` on a clean clone fails until it exists | Fragile                                                                                                                                                                                                                                                                                                                            |
| 4   | A `.env` at the root                                                                                                            | no                                     | no                                 | n/a                                                                                                                                                                                                                                     | Wrangler looks in `.svelte-kit/cloudflare/`, not the root. README also says one file, no `.env`                                                                                                                                                                                                                                    |
| 5   | An adapter option or `cloudflare.config.ts` setting for `envFiles`                                                              | n/a                                    | n/a                                | n/a                                                                                                                                                                                                                                     | Does not exist in 10.0.2; `cloudflare.config.ts` has no field for it (the `@cloudflare/config` schema is Worker config). Would need an upstream change (a PR adding an `envFiles` adapter option that is forwarded to `getPlatformProxy`)                                                                                          |
| 6   | Wait for upstream                                                                                                               |                                        |                                    | n/a                                                                                                                                                                                                                                     | Nothing tracked for this exact change                                                                                                                                                                                                                                                                                              |

Recommendation: option 1. If a missing-file warning is wanted later, it is the same file in one place.

## Open points

- Preview: not verified that `vite preview` takes secrets from `process.env` set in `vite.config.ts`. Both commands load the same config file, so the same load runs first, and today's workaround (shell environment) already works for preview, which suggests the environment is what it reads. The developer should run `npm run preview` once after the change and watch for the warning and a working login. This session did not run the dev server.
- `process.loadEnvFile` version bounds and non-override behavior are Node documented behavior but the fetched page was truncated; the `--env-file` CLI page was read (v20.6.0, env wins over file, missing file errors; `--env-file-if-exists` v22.9.0). The spec should pin the repo's Node version (no `.nvmrc` or `engines` found).
- README lines about the workaround (around "In development, the two Worker secrets go in the root `.dev.vars`" and the login section) would be reworded: the root `.dev.vars` is loaded by `vite.config.ts`.

## Sources

- https://github.com/sveltejs/kit/issues/17968 and the linked https://github.com/sveltejs/kit/issues/17749
- `@sveltejs/adapter-cloudflare@10.0.2`: `platform.js`, `utils.js`, `index.js`
- `wrangler@4.177.0`: `wrangler-dist/cli.js` (`getVarsForDev`, `loadDotEnv`, `getPlatformProxy`) and `cli.d.ts` (`envFiles`)
- `@cloudflare/config@1.3.1`: `dist/index.mjs` (`secretsRequired` becomes `secrets.required`)
- `cf@1.3.0`, `@cloudflare/vite-plugin@2.2.3`, `miniflare@5.20261217.1` (searched, no relevant handling)
- https://nodejs.org/docs/latest/api/cli.html (`--env-file`, `--env-file-if-exists`)
