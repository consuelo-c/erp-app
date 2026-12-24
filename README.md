# ERP Banquetes Consuelo C

The ERP for Banquetes Consuelo C, an event rental business in Medellín: a SvelteKit app on a Cloudflare Worker with D1 and R2, live at <https://app.consueloc.com>. The rules the agents follow are in [`CLAUDE.md`](CLAUDE.md) and `.claude/rules/`, the design system in [`DESIGN.md`](DESIGN.md), the ticket and triage conventions in [`docs/agents/`](docs/agents/), and the vocabulary in [`GLOSSARY.md`](GLOSSARY.md). The code map is `CLAUDE.md`'s [Folder structure](CLAUDE.md#folder-structure).

## 1. Requirements

| Tool                                                            | Why                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `git`                                                           | The repository, with an SSH key added to your GitHub account              |
| Node 24 and `npm`                                               | The version CI uses (`node-version: 24`); `mise` or `nvm` can pin it      |
| [`gh`](https://cli.github.com)                                  | Issues, pull requests, checks and workflows; sign in with `gh auth login` |
| [`gitleaks`](https://github.com/gitleaks/gitleaks)              | The pre-commit hook scans staged files for secrets and fails without it   |
| `openssl`                                                       | Generates the password pepper (already on macOS and Linux)                |
| [Claude Code](https://code.claude.com)                          | The agents plan and write the work, see [section 4](#4-agent-skills)      |
| [`agent-browser`](https://github.com/vercel-labs/agent-browser) | Optional: the browser checks the agents run                               |

You also need accounts on GitHub, Cloudflare and Claude (the design canvas below is a private Claude artifact).

## 2. Clone and install

```bash
git clone git@github.com:consuelo-c/erp-app.git
cd erp-app
npm ci
```

`npm ci` also installs the git hooks (`prepare` runs `husky`).

## 3. Environment variables

Create the root `.dev.vars` (one file, no `.env`; it stays out of the repository, and `npm run dev` and `npm run preview` read it). Use a `PASSWORD_PEPPER` different from production's:

```bash
echo "ADMIN_PASSWORD=choose-one" >> .dev.vars
echo "PASSWORD_PEPPER=$(openssl rand -base64 32)" >> .dev.vars
```

| Name                   | What it's for                                          | Where it lives                   | How it's set                              |
| ---------------------- | ------------------------------------------------------ | -------------------------------- | ----------------------------------------- |
| `ADMIN_PASSWORD`       | The password the Worker creates the `admin` login with | `.dev.vars`, and a Worker secret | `npx wrangler secret put ADMIN_PASSWORD`  |
| `PASSWORD_PEPPER`      | A random value mixed into every password's hash        | `.dev.vars`, and a Worker secret | `npx wrangler secret put PASSWORD_PEPPER` |
| `CLOUDFLARE_API_TOKEN` | Lets GitHub Actions deploy to Cloudflare               | GitHub Secrets                   | `gh secret set CLOUDFLARE_API_TOKEN`      |
| `accountId`            | Which Cloudflare account to deploy to                  | `cloudflare.config.ts`           | Copied from the Cloudflare dashboard      |
| `DB.id`                | Which D1 database the Worker uses                      | `cloudflare.config.ts`           | Printed by `npm run env:create`           |

The `DB` and `BUCKET` bindings and the secrets' names are declared in `cloudflare.config.ts`; declaring a secret never sets its value. After editing that file, run `npm run typecheck` to regenerate the types in `.cloudflare/types`.

`ADMIN_PASSWORD` is only read while the `admin` login doesn't exist: changing it later has no effect until `npm run db:reset`.

Before any remote command (`db:query:remote`, `db:export`, `wrangler secret put`, restore), sign in to Cloudflare: `npx wrangler login` for `wrangler`, `npx cf login` for `cf` and the `db:*` scripts. If a script still can't authenticate, set `CLOUDFLARE_API_TOKEN` in the environment (not confirmed here).

## 4. Agent skills

Claude Code works here with [Matt Pocock's skills](https://github.com/mattpocock/skills) and Impeccable (design). They are installed per machine and git-ignored (`.agents/`, `.claude/skills/`). Commands to run from the repository root:

```bash
npx skills add mattpocock/skills
npx skills experimental_install
npx impeccable skills install
```

`experimental_install` restores the skills pinned in `skills-lock.json` (`agent-browser`, `svelte-code-writer`, `svelte-core-bestpractices`). Claude sessions start in auto mode through `"defaultMode": "auto"` in your global `~/.claude/settings.json`; project settings can't set it. The phase workflow (`/wayfinder`, `/to-spec`, `/to-tickets`, `/implement-spec`) and the one-off one (`/triage`, `/implement`) are in [`CLAUDE.md`](CLAUDE.md).

## 5. Git workflow

Before going through the traditional _Git Branch -> Git Add -> Git Commit -> Git Push -> GH Merge -> GH Deploy_ workflow, consider the following:

- **`main` is protected by a ruleset** (_Settings -> Rules -> Rulesets_): it can't be deleted or force-pushed, and it only changes through a pull request. A `git push origin main` is rejected for that reason. The required status check is `test`, Verify's main job (pending: it can only be added after Actions has run once). Don't add `lint` or `typecheck`: they only run in Deploy after the merge, so they would block every PR.
- **Work comes from the [Issues](https://github.com/consuelo-c/erp-app/issues) and [Milestones](https://github.com/consuelo-c/erp-app/milestones).** The agents open the pull requests and the developer merges.
- **Every change is a branch and a pull request.** Branches are `<type>/<issue>-<slug>` with `feat`, `fix`, `chore` or `docs`, for example `fix/412-order-total` ([`.claude/rules/git.md`](.claude/rules/git.md)). Open it with `gh pr create`.
- **Commit messages go through commitlint** (conventional commits: `type: subject`). A message like `fixed stuff` is rejected by the `commit-msg` hook. Every subject ends with its issue number, for example `fix: the total ignores the deposit (#412)`.
- **The pre-commit hook** runs `gitleaks` on the staged files, then `lint-staged`: ESLint, Prettier and Stylelint fix the staged files and `vitest related` runs their tests. A commit fails if a check does; fix the cause and commit again, never `--no-verify`.
- **Verify runs on every pull request** (`.github/workflows/verify.yml`): `npm run verify` re-runs the lint-staged checks over the whole diff against `origin/main` and fails if they would change a file, then `npm run build` and `cf deploy --dry-run`. Run `npm run test`, `npm run lint` and `npm run typecheck` before you push.
- **Every merge to `main` deploys to production** (`.github/workflows/deploy.yml`): test, lint and typecheck, then the migrations, `scripts/settings-defaults.sql`, the build and the deploy. Review before you merge.

## 6. Run the app and test it in a browser

```bash
npm run db:reset   # a fresh local database with sample data, see section 7
npm run dev        # http://localhost:5173
```

Run the tests with `npm run test` (or `npm run test:watch`). Log in as `admin` with `ADMIN_PASSWORD`'s value from `.dev.vars`. These logins come with the sample data:

| Login           | Role          | Employee               |
| --------------- | ------------- | ---------------------- |
| `admin`         | Administrator | none                   |
| `gerente`       | Manager       | Gloria Patricia Arango |
| `representante` | Sales         | Natalia Cardona        |
| `bodega`        | Warehouse     | Jhon Fredy Osorio      |
| `conductor`     | Driver        | Luis Alberto Mejía     |

The sample logins have no password: as `admin`, give each one a password in _Admin -> Logins -> login -> Cambiar contraseña_. The data lives in **October 2026**, read as if today were Wednesday 14 October: open each screen on those dates, for example `/pedidos?desde=2026-10-01&hasta=2026-10-18`.

The app is used mostly on phones. In the browser's developer tools, switch to a phone-width viewport (390×844) to see the bottom bar and the card layouts, and check every screen at that size and at desktop width (1280×900).

## 7. Reset, seed and drop the local database

Local data lives in `.cloudflare/state`, shared by `vite dev`. Local queries run through Node's `node:sqlite` (`cf d1 query` has no `--local`); local migrations still go through `cf`. The `db:*` scripts go through `scripts/d1.js`, which reads the database ID from `cloudflare.config.ts` and refuses to run without an explicit `--local` or `--remote`.

```bash
npm run db:reset    # drop, migrate and seed: a clean slate
npm run db:drop     # delete the local database
npm run db:migrate  # apply migrations/ to the local database
npm run db:seed     # settings defaults, catalog and sample data
```

`scripts/sample-data.sql` is for development only: never run it in production.

## 8. Query the database

Pass the SQL after `--`, quoted. `db:query` reads the local database and `db:query:remote` reads **production**: use it only for `SELECT`.

```bash
npm run db:query -- "SELECT key, value FROM settings WHERE key LIKE 'COMPANY_%'"
npm run db:query:remote -- "SELECT count(*) AS orders FROM orders"
npm run db:query -- "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
```

## 9. Change the schema

Edit `src/lib/server/db/schema.ts`, run `npm run db:generate` and `npm run db:migrate`, then commit `migrations/` (append-only; production applies them on the next deploy).

## 10. ER diagram of the tables

`scripts/er-diagram.js` applies `migrations/` to an in-memory SQLite database and prints a Mermaid `erDiagram` (tables, columns, primary and foreign keys). It needs no install and no local database. Paste the output into <https://mermaid.live>, or into a `mermaid` code fence in a Markdown file that GitHub or VS Code previews:

```bash
npm run db:diagram | pbcopy   # macOS; elsewhere, redirect to a file
```

The schema's source is `src/lib/server/db/schema.ts`.

## 11. Configure the app

The seed adds the defaults; the company's own values are set by hand with the `admin` login, in the _Admin_ menu. The screens that print or calculate read these:

| What                                                                   | Menu path                          | Notes                                                                |
| ---------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| Company name, address, phone and **WhatsApp number**                   | _Admin -> Configuración_           | Also the quote validity days and the freeze day for cuentas de cobro |
| **Payment QR** and key for Bre-B                                       | _Admin -> Pagos Bre-B_             | Both arrive empty                                                    |
| **Terms and conditions** printed on orders                             | _Admin -> Términos_                | Arrives empty                                                        |
| **Payroll values** (minimum wage, factors, night hours, contributions) | _Admin -> Nómina_                  | Defaults for 2026                                                    |
| Holidays                                                               | _Admin -> Festivos_                | Seeded for 2026 and 2027; add later years before they start          |
| Vacation seasons                                                       | _Admin -> Temporada de vacaciones_ | Arrives empty                                                        |
| **Document numbering**                                                 | _Admin -> Numeración_              | So the first documents follow the paper numbering                    |
| Contact labels                                                         | _Admin -> Etiquetas_               |                                                                      |
| In-app help text                                                       | _Admin -> Editar ayuda_            |                                                                      |

The defaults come from `scripts/settings-defaults.sql`, applied on every deploy (it only adds missing keys). In production, also load the catalog once, with `node scripts/d1.js query --remote --sql:file scripts/catalog.sql`: `deploy.yml` never applies it, because a product renamed in _Productos_ would come back as a duplicate.

## 12. Deploy, roll back, back up

A deploy is a merge to `main`. To run it by hand: `gh workflow run deploy.yml --ref main` and `gh run watch --exit-status`. One-time Cloudflare work (the Worker secrets, `app.consueloc.com` and the `/login` rate-limit rule) lives in the dashboard.

> [!CAUTION]
> The app has been in production since November 23, 2026. Its data is the company's record: nothing wipes or truncates it, and `migrations/` is append-only. Never regenerate `PASSWORD_PEPPER` (every user loses access), and don't create test orders in production: they leave gaps in the paper numbering.

- **Roll back:** `npx wrangler rollback`, or the dashboard. It only moves the code, the migrations stay applied, so the fix goes forward through `main`.
- **Back up:** `backup-d1.yml` exports the database to the private bucket `consueloc-erp-arch` (`backups/d1/`) and dumps expire after 60 days. On demand: `gh workflow run backup-d1.yml --ref main`. A dump right now: `npm run db:export` writes `db-export.sql`.
- **Restore:** download the dump from the bucket (`npx wrangler r2 object get consueloc-erp-arch/backups/d1/<file>.sql.gz --file dump.sql.gz --remote`, then `gunzip`) and load it into an **empty** database with `node scripts/d1.js query --remote --sql:file dump.sql`. To restore production, empty or re-create `consueloc-erp-db` first, then update its ID in `cloudflare.config.ts` before loading.

## 13. Design

The design canvas, [Consuelo C ERP Canvas](https://claude.ai/artifact/TBE5f1FaBxQJxkKwncJspg), is private: open it signed into Claude. The brand lives in [`consuelo-c/branding`](https://github.com/consuelo-c/branding).
