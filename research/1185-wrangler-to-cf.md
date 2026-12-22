# Which Wrangler commands can move to cf or run without wrangler.jsonc (#1185)

Research for map #1184. Facts only; the decision is for the grilling ticket. Date: 2026-12-22. Builds on [#1132](https://github.com/consuelo-c/erp-app/blob/research/1132-workers-config/research/1132-workers-config.md).

## Answer

Every command this repo runs can leave `wrangler.jsonc`, so `cloudflare.config.ts` can be the only Cloudflare config file.

- `d1 migrations apply`, `d1 execute --file`, `d1 create`, `r2 bucket create`, `r2 object put`: move to `cf` (all present in the installed `cf` 1.1.0; only the `--sql:file` flag needs `cf` >= 1.3.0).
- `d1 export --remote`: no `cf` command. Wrangler runs it with no config file, remote only, by database name.
- `scripts/wipe-d1-if-squashed.js`: can read `cloudflare.config.ts` (verified) and use `cf d1 query`, so it stops importing `wrangler`.
- Wrangler `d1 migrations apply` cannot run without a config file, and local Wrangler `d1 execute` cannot either; that is why those two must move to `cf`.
- The one Wrangler command left is `d1 export`; `wrangler` stays a devDependency only for that (or it is replaced by the D1 REST `POST /export`).

## Sources

- **cf 1.3.0 tarball** (`npm pack cf@1.3.0`, read only; also 1.1.0 and 1.2.0 tarballs for version comparison): `dist/d1-*.mjs`, `dist/r2-*.mjs`, `dist/file-options-*.mjs`, `dist/local-runtime-*.mjs`, `dist/context-*.mjs`, `dist/project-settings-*.mjs`, `dist/prompt-*.mjs`, `dist/output-*.mjs`. npm: `cf` latest 1.3.0 (2026-12-21); 1.1.0 (2026-12-10), 1.2.0 (2026-12-18).
- **`@cloudflare/config@1.3.0` tarball**: `dist/public-*.mjs` (`defineConfig`, `bindings.d1`), `dist/index.d.mts` (`loadAndParseConfig`).
- **Installed `cf` 1.1.0**: `npx cf <cmd> --help` for flags.
- **D1 docs**, Import and export data: <https://developers.cloudflare.com/d1/best-practices/import-export-data/> (also returned by `cf docs search`).
- **cf for Wrangler users**: <https://developers.cloudflare.com/cf/wrangler/index.md>.
- **Wrangler source on `main`** (`cloudflare/workers-sdk`, `packages/wrangler/src/`): `d1/utils.ts`, `d1/execute.ts`, `d1/export.ts`, `d1/create.ts`, `d1/migrations/apply.ts`, `r2/object.ts`. Read through raw GitHub, not through the installed package (the repo's guard hook blocks reading it). The installed Wrangler is ^4.173.1; `main` may be newer than it by days, so each Wrangler claim is "as of `main`".
- Repo: `package.json`, `.github/workflows/{deploy,backup-d1,verify}.yml`, `scripts/wipe-d1-if-squashed.js`, `wrangler.jsonc`, `cloudflare.config.ts`, `drizzle.config.ts`.

Nothing was run against local or remote D1 or R2. Where a claim needs a real run, it says "to verify".

## What `cf` does that matters here

- **Account**: `CLOUDFLARE_ACCOUNT_ID` first, then `accountId` from the nearest `cloudflare.config.ts` walking up from the working directory (cf `context-*.mjs`, source label `settings`). So `cf` commands run from the repo need no account env var and no `wrangler.jsonc`.
- **Database**: `cf d1` takes the database UUID only. "Database names and binding names are not accepted" (cf `d1-*.mjs`, `cf d1 migrations apply`; `d1 query` takes `<database-id>`). The UUID is in `cloudflare.config.ts` (`worker.env.DB.id`) and in the workflows today only as a name.
- **Remote is the default**; `--local` is opt-in (`--local` default `false`). Wrangler is the reverse for `d1 execute`/`d1 export`/`d1 migrations apply` (local default). A `cf` script meant to be local must say `--local`.
- **Local state**: `--local` runs Miniflare's local explorer API (cf `local-runtime-*.mjs`). State dir is `<--persist-to>/v3`, default `.cloudflare/state/v3` next to `cloudflare.config.ts`. This is the same directory `vite dev` (adapter 10) uses (#1132 section 3), so `--persist-to` is not needed. `cf d1 migrations create` rejects `--local`.
- **Output**: the API result as pretty JSON on stdout (cf `output-*.mjs`). `cf d1 query` prints the `/query` result array (`[{ results, success, meta }]`), the same shape the wipe script reads today from `wrangler ... --json` (`JSON.parse(output)[0].results`). `--json` is reserved as a "future" flag, not supported.
- **Prompts**: `d1 migrations apply` asks "About to apply N migration(s) ... continue?"; in a non-interactive session the helper answers yes (cf `prompt-*.mjs`, fallback `true`), so CI needs no flag.
- **File input**: any `cf` string flag without `allowFile: false` accepts `--<flag>:file <path>` to read its value from a file (cf `file-options-*.mjs`). Present in 1.3.0; absent in 1.1.0 and 1.2.0 (no `file-options` module). The D1 docs' form that works on every version is `--sql "$(cat file.sql)"`.

## Command by command

| Command                                                               | cf                         | Wrangler without config | Needs `wrangler.jsonc` |
| --------------------------------------------------------------------- | -------------------------- | ----------------------- | ---------------------- |
| `d1 migrations apply` (local `db:reset`, remote `deploy.yml`)         | yes                        | no                      | n/a                    |
| `d1 execute --file` (local `db:seed`, remote `settings-defaults.sql`) | yes                        | local no, remote yes    | n/a                    |
| `d1 export --remote` (`db:export`, `backup-d1.yml`)                   | no                         | yes, remote only        | no                     |
| `r2 object put` (`backup-d1.yml`)                                     | yes                        | yes                     | n/a                    |
| `d1 create`, `r2 bucket create` (`env:create`)                        | yes                        | yes                     | n/a                    |
| `scripts/wipe-d1-if-squashed.js`                                      | yes, through `cf d1 query` | n/a                     | no                     |

### `d1 migrations apply`

- Today: `wrangler d1 migrations apply consueloc-erp-db --local --persist-to .cloudflare/state` (`db:reset`) and `... --remote` (`deploy.yml`).
- Wrangler without a config: cannot. The handler starts with `if (!config.configPath) throw new UserError("No configuration file found. Create a wrangler.jsonc file to define your D1 database.")`, before `--local`/`--remote` is read (`d1/migrations/apply.ts`, `main`). `migrations_dir` and `migrations_table` come from the config entry through `resolveMigrationsConfig`.
- `cf`: `cf d1 migrations apply <database-id> [--local] [--dir ./migrations] [--pattern ...] [--table d1_migrations]` exists in 1.1.0 (help read) and 1.3.0 (source read).
  - `--dir` default is `./migrations`, this repo's folder, so no flag is needed. `--pattern` default is `<dir>/*.sql`; this repo's migrations are flat `0000_light_barracuda.sql` style files, so the default matches. (`--pattern "<dir>/*/migration.sql"` exists for Drizzle's nested layout and is not needed.)
  - Bookkeeping is wire-compatible with Wrangler: the command's own description says "same table shape, same --dir-relative recorded names, same ordering"; source creates `d1_migrations(id, name UNIQUE, applied_at)` and appends the file name after each file's SQL. So the existing remote database and the existing local state keep working and nothing re-applies. To verify once against a copy: `cf d1 migrations list <id>` shows nothing unapplied.
  - Each migration file runs as one batch with its `INSERT INTO d1_migrations` appended; SQL comments are kept and `\r\n` normalised before sending.
  - Needs: `CLOUDFLARE_API_TOKEN` (already in `deploy.yml`), the UUID `0af29ce1-8c74-466c-878f-9ad7d3371a00` (config file or a literal in the script/workflow), account from `cloudflare.config.ts`.
- The `migrations_dir` key of `wrangler.jsonc` has no `cloudflare.config.ts` counterpart (#1132), and none is needed: the `--dir` default equals it.
- To verify (not run): that `cf d1 migrations apply <id> --local` writes the same `.cloudflare/state/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite` file that `vite dev` reads, and that `--local` keys the file by the real UUID like Wrangler does (`execute.ts` uses `previewDatabaseUuid ?? uuid ?? binding`). The existing local file is `6180765027c02be0...sqlite`.

### `d1 execute --file`

- Today: `wrangler d1 execute consueloc-erp-db --local --persist-to .cloudflare/state --file scripts/<x>.sql` three times (`db:seed`: `settings-defaults.sql` 10.9 KB, `catalog.sql` 31.2 KB, `sample-data.sql` 48.5 KB) and `... --remote --file scripts/settings-defaults.sql` (`deploy.yml`).
- Wrangler without a config:
  - Local: cannot. `executeLocally` calls `getDatabaseInfoFromConfig(config, name)` and throws "Couldn't find a D1 DB with the name or binding '...' in your ... file" when nothing matches, with no fallback (`d1/execute.ts`).
  - Remote: can. `getDatabaseByNameOrBinding` treats an unmatched name as a literal and calls `GET /accounts/{id}/d1/database/{name}` for the UUID; defaults (`d1_migrations`) apply. A 404 gives "Couldn't find a D1 DB ..." (`d1/utils.ts`). The account comes from `requireAuth(config)`; the docs say both tools read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The exact `requireAuth` order was not read.
- `cf`: `cf d1 query <database-id> --sql "$(cat scripts/settings-defaults.sql)" [--local]`, or with `cf` >= 1.3.0 `--sql:file scripts/settings-defaults.sql`. `cf d1 raw` takes the same flags and returns row arrays instead of objects. There is no `--file` flag. The D1 docs name this form for "importing small `.sql` schema or seed files locally or in CI".
- Differences from Wrangler's remote `--file`: Wrangler uploads through the D1 `/import` API (init, upload, ingest, poll; up to 5 GiB; the database is unavailable during the import, `execute.ts`). `cf d1 query` sends one `/query` request ("Supports multiple statements, joined by semicolons, which will be executed as a batch"). The D1 docs give no numeric size cap for `/query`, only "small .sql files"; the per-statement limit is 100,000 bytes. `settings-defaults.sql` is 10.9 KB, in one `INSERT ... SELECT ... FROM (VALUES ...)` statement, well below both. Its idempotency is unchanged (same SQL).
- A shell argument holds the whole file in `"$(cat ...)"`: 48.5 KB is fine on macOS and below Linux's 128 KiB single-argument limit; `--sql:file` (>= 1.3.0) avoids it.
- To verify (not run): that the local explorer API accepts the three seed files as one batch each. `--local` dispatches through Miniflare and "does not implement" errors exist for unsupported routes (cf `local-runtime-*.mjs`), but `d1 query` and `d1 raw` are the routes `migrations apply --local` itself uses.

### `d1 export --remote`

- Today: `wrangler d1 export consueloc-erp-db --remote --output ...` in `db:export` and `backup-d1.yml`.
- `cf`: none. The installed help lists `create delete edit get insights list migrations query raw time-travel undelete`; the D1 docs say "`cf d1` does not yet provide an `export` command" and the comparison table says "Not yet available". `cf 1.2.0` and `1.3.0` add none (`d1-*.mjs` command list). The REST API has `POST /accounts/{id}/d1/database/{id}/export` (polling bookmark, then a `signed_url`; token needs Account > D1 > Edit).
- Wrangler without a config: works for `--remote`. `export.ts` has no config check; remote path is `requireAuth(config)` then `getDatabaseByNameOrBinding(config, accountId, name)`, which falls back to the API lookup by name as above. `--output` is required, `--remote` is explicit in both scripts. Local export would need the config (`getDatabaseInfoFromConfig`), but no script uses it.
- Needs without `wrangler.jsonc`: the database name `consueloc-erp-db` (positional), `CLOUDFLARE_API_TOKEN`, and the account: set `CLOUDFLARE_ACCOUNT_ID` in the workflow (a token with several accounts and no account id is the failing case noted in #1132's CI section). In `backup-d1.yml` only `CLOUDFLARE_API_TOKEN` is set today. The token also needs read access on D1 for the name lookup, which the export permission already implies.
- Known export limits (D1 docs): not supported with virtual tables; a running export blocks other requests; numeric values go through JavaScript's 52-bit precision. None is a change from today.

### `r2 object put`

- Today: `wrangler r2 object put "consueloc-erp-arch/backups/d1/<file>.gz" --file ... --content-type application/gzip --remote`.
- `cf`: `cf r2 objects put <object-key> --bucket-name consueloc-erp-arch --file <path> --content-type application/gzip` (1.1.0 help read). Remote by default. Key is `backups/d1/<file>.gz` (bucket is no longer part of the argument; slashes in the key are sent literally). Limit: 300 MB per object for this endpoint (help text); the backups are gzipped SQL of a database whose local file is about 0.7 MB.
- Wrangler without a config: works. The handler takes `config` only for `requireAuth(config)` and the local-bucket helper; a remote put calls `putRemoteObject` with the account (`r2/object.ts`). Not needed if `cf` is used.
- Needs: token with R2 write, account from `CLOUDFLARE_ACCOUNT_ID` or `cloudflare.config.ts`.

### `d1 create` and `r2 bucket create` (`env:create`)

- `cf d1 create --name consueloc-erp-db [--jurisdiction ...] [--primary-location-hint ...]` and `cf r2 buckets create --name consueloc-erp-arch [--location-hint ...] [--storage-class ...]` (1.1.0 help read). Both print the API result as JSON; the D1 result contains the UUID, which then goes into `cloudflare.config.ts` by hand.
- Wrangler `d1 create` also edits a config file; `createdResourceConfig(..., config.configPath, ...)` in `d1/create.ts` is where it adds the binding (that helper was not read). `cf` never edits the config. The #1132 docs summary says resource commands work in any directory in both tools.
- Needs: token, account (`cloudflare.config.ts` or env). No config entry is read.

### `scripts/wipe-d1-if-squashed.js`

- Reads only `d1_databases[0].database_name` through `unstable_readConfig({})` (`readDatabaseName`), then shells out to `npx wrangler d1 execute <name> --local --persist-to .cloudflare/state | --remote --command <sql> [--json]` (`executeArguments`, 3 query shapes, plus a `drop ...` batch).
- Reading `cloudflare.config.ts`: yes. Checked in this repo with Node 24.24.0 (native type stripping): `await import('./cloudflare.config.ts')` returns the default export, and `defineConfig` is the identity function (`@cloudflare/config` `public-*.mjs`: `function defineConfig(config) { return config; }`). `bindings.d1(options)` returns `{ type: 'd1', ...options }`, so `config.worker.env.DB` is `{ "type": "d1", "name": "consueloc-erp-db", "id": "0af29ce1-8c74-466c-878f-9ad7d3371a00" }` and `config.accountId` is present. Engines: `cf` needs Node `>=22.19.0` and CI runs Node 24, both strip types without a flag. An alternative that needs no type stripping is `loadAndParseConfig(path, { isPreview: false })` from `@cloudflare/config` (what `cf` itself uses), but that is a transitive dependency of `cf`, not a direct one.
- What changes in the script: the database identifier becomes the UUID (`id`) instead of the name; `executeArguments` becomes `['cf', 'd1', 'query', id, '--sql', sql]` plus `--local` when local (the `--persist-to` argument can go, since the default equals `.cloudflare/state`); and remote is no longer implied by omitting `--local`, it is the default, so the local case must always pass `--local`. `--json` is dropped (`cf` already prints JSON). The first line of the printed result is JSON on stdout; progress text goes to stderr only when stderr is a TTY (`output-*.mjs`), so `JSON.parse(stdout)[0].results` should keep working. The messages that say "`wrangler d1 migrations apply`" become `cf d1 migrations apply`.
- Exported helpers `resolveMigrationDrift` and `executeArguments` have tests in the repo; `executeArguments` is the part whose output changes.
- To verify (not run): `cf d1 query ... --sql "select count(*) as count from orders"` returns the same JSON array shape as Wrangler's `--json` on both targets, including for `--local`.

## Version floor

- `cf` ^1.1.0 (installed 1.1.0) already has `d1 migrations apply|list|create`, `d1 query|raw|create`, `r2 objects put`, `r2 buckets create`, `--local`, `--persist-to`. Verified by `npx cf <cmd> --help`.
- `cf` >= 1.3.0 is needed only for `--sql:file`. `package.json` edits belong to the developer (`npm i cf@latest`); with `"$(cat file)"` no bump is needed.
- `wrangler` is needed only for `d1 export`. If that moves to the REST `POST /export` (a `curl` and a poll in `backup-d1.yml`), `wrangler` can leave `devDependencies` too; not examined further.

## What each caller would need once `wrangler.jsonc` is gone

| Caller                   | After                                                                                                                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db:reset`               | `cf d1 migrations apply <id> --local`, then `db:seed`                                                                                                                                                                   |
| `db:seed`                | `cf d1 query <id> --local --sql "$(cat scripts/<x>.sql)"` three times                                                                                                                                                   |
| `db:export`              | `wrangler d1 export consueloc-erp-db --remote --output db-export.sql` with `CLOUDFLARE_ACCOUNT_ID` set (locally: after `wrangler login`, which opens the account choice)                                                |
| `env:create`             | `cf d1 create --name ...` and `cf r2 buckets create --name ...`                                                                                                                                                         |
| `deploy.yml`             | `cf d1 migrations apply <id>` and `cf d1 query <id> --sql "$(cat scripts/settings-defaults.sql)"`, token only; account comes from `cloudflare.config.ts`                                                                |
| `backup-d1.yml`          | `wrangler d1 export consueloc-erp-db --remote --output ...` with `CLOUDFLARE_ACCOUNT_ID` in `env`; `cf r2 objects put backups/d1/<file>.gz --bucket-name consueloc-erp-arch --file ... --content-type application/gzip` |
| `verify.yml`             | no Wrangler command (`cf deploy --prebuilt --dry-run` only)                                                                                                                                                             |
| `wipe-d1-if-squashed.js` | as above                                                                                                                                                                                                                |

Side effects of deleting `wrangler.jsonc` that this research did not cover: `.claude/rules/config.md` (names both files and a test), the config-sync test of #1172, `.claude/hooks` guard rules (the guard blocks `wrangler`, not `cf`), the README, and `wrangler d1 info`/`wrangler secret` mentioned in the rules.

## Not settled by the sources

- Whether `cf d1 ... --local` and `vite dev` address the same Miniflare database file for UUID `0af29ce1-...` (the local explorer API maps a database ID to a file; Wrangler's rule is read, `cf`'s was not traced).
- Whether `requireAuth` in Wrangler picks the account without `CLOUDFLARE_ACCOUNT_ID` for a single-account token (the docs say both tools read the variable; its absence was not read in code).
- The size limit of the D1 `/query` endpoint for a single request.
- Whether the installed Wrangler 4.173.1 equals `main` on the behaviours quoted above.
