# ERP Banquetes Consuelo C

## Requirements

- Node 24 and npm (a version manager such as mise or nvm works)
- The `gh` command
- A Cloudflare account and a GitHub account
- A Claude account with access to the design canvas (see [Design](#design))

## Local development

```bash
git clone git@github.com:consuelo-c/erp-app.git
cd erp-app
npm ci
```

Create the root `.dev.vars` (one file, no `.env`; it stays out of the repository, and `npm run dev` and `npm run preview` read it). Use a `PASSWORD_PEPPER` different from production's:

```bash
echo "ADMIN_PASSWORD=..." >> .dev.vars
echo "PASSWORD_PEPPER=$(openssl rand -base64 32)" >> .dev.vars
```

Create the local database, with the sample data, and start the app:

```bash
npm run db:reset
npm run dev
```

Log in as `admin` with `ADMIN_PASSWORD`'s value. After editing `cloudflare.config.ts`, run `npm run typecheck` to regenerate the types (`.cloudflare/types`).

## Cloudflare

### Create the `API Token`

Needed to deploy from GitHub. Go to _My Profile -> API Tokens -> Create Token -> Create Custom Token_ and add the `Edit` permission, of type `Account`, to:

- Workers Scripts
- D1
- Workers R2 Storage

> [!CAUTION]
> Copy the `API Token`: it is never shown again, and the GitHub secret needs it

### Create the D1 database and the R2 bucket

```bash
npx wrangler login
npx wrangler whoami # Make sure it's the right account
npm run env:create
```

`env:create` creates the database `consueloc-erp-db` and the bucket `consueloc-erp-arch` in the account. `cf` doesn't edit the config, so copy by hand:

- The `Account ID` (from `wrangler whoami`) into `cloudflare.config.ts`'s `accountId`. It's public, and lives in the file, not in an environment variable, so a deploy can't land in the wrong account.
- The database's ID, printed by `env:create`, into `cloudflare.config.ts`'s `env.DB.id`, and into the `package.json` scripts and the workflows, where the `cf` flags need the UUID literally.

## GitHub

The repository is assumed to exist.

### Protect the `main` branch

Go to _Settings -> Rules -> Rulesets -> New branch ruleset_ and create a rule with these parameters:

- _Enforcement status_: `Active`
- Branch `main`
- _Restrict deletions_ and _Block force pushes_
- _Require a pull request before merging_
- **Pending**: _Require status checks to pass_ with the `test`, `lint` and `typecheck` jobs

> [!NOTE]
> The pending rule can only be created after GitHub Actions has run once

### Add Cloudflare's `API Token` as a secret

```bash
gh secret set CLOUDFLARE_API_TOKEN # Have the token at hand
gh secret list
```

### Let `gh` read and edit projects

```bash
gh auth login
gh auth refresh -s project,read:project
```

## Deploy

> [!NOTE]
> The app has been in production since November 23, 2026 (the first real order). Production data is the company's record: nothing wipes or truncates it, and `migrations/` is append-only.

There is a single environment: `main` is production. This assumes [Cloudflare](#cloudflare) and [GitHub](#github) are done.

### Secrets and identifiers

| Name                   | What it's for                                          | Where it lives                             | How it's set                              |
| ---------------------- | ------------------------------------------------------ | ------------------------------------------ | ----------------------------------------- |
| `CLOUDFLARE_API_TOKEN` | Lets GitHub Actions deploy to Cloudflare               | GitHub Secrets                             | `gh secret set CLOUDFLARE_API_TOKEN`      |
| `ADMIN_PASSWORD`       | The password the Worker creates the `admin` login with | Worker secret                              | `npx wrangler secret put ADMIN_PASSWORD`  |
| `PASSWORD_PEPPER`      | A random value mixed into every password's hash        | Worker secret                              | `npx wrangler secret put PASSWORD_PEPPER` |
| `accountId`            | Which Cloudflare account to deploy to                  | `cloudflare.config.ts`                     | Copied from `npx wrangler whoami`         |
| `DB.id`                | Which D1 database the Worker uses                      | `cloudflare.config.ts`, scripts, workflows | Printed by `npm run env:create`           |

The `DB` and `BUCKET` bindings and the secrets' names are declared in `cloudflare.config.ts`; declaring a secret there never sets its value. `app.consueloc.com` isn't in the config: the domain stays in the dashboard.

### Worker secrets

Stored in the Worker and kept across deploys, so this is done once. Without them nobody can log in. List which exist, then create the missing ones (`wrangler` asks for the password in the terminal; the pepper is generated with `openssl`):

```bash
npx wrangler secret list
npx wrangler secret put ADMIN_PASSWORD
openssl rand -base64 32 | npx wrangler secret put PASSWORD_PEPPER
```

> [!CAUTION]
> If `PASSWORD_PEPPER` is already listed, **never regenerate it**: every user loses access. Keeping `openssl`'s output in Bitwarden may be a good idea.

> [!IMPORTANT]
> `ADMIN_PASSWORD` is only read while the `admin` login doesn't exist, that is, until the first login attempt. After that, change the password in the app, in _Logins → `admin` → Cambiar contraseña_.

### Cloudflare's dashboard

Two things don't live in the repository. Do them after the first deploy, because before it there's no Worker to point at.

- **The app's domain.** _Workers & Pages -> `consueloc-erp` -> Settings -> Domains & Routes -> Add -> Custom domain_: `app.consueloc.com`. Cloudflare creates the DNS record and the certificate, which can take a few minutes.
- **The login attempts limit.** _`consueloc.com` -> Security -> WAF -> Rate limiting rules_: a rule covering `POST` requests to `app.consueloc.com/login`. The free plan includes one rule.

### First-run data

A new install starts with no business data. Every deploy applies `scripts/settings-defaults.sql` (it only adds missing keys), and the Worker creates `admin` on the first login. By hand, only on an empty database, before the first order:

- **`COMPANY_WHATSAPP` and `TERMS_CONDITIONS`** arrive empty: fill them in from _Configuración_.
- **The catalog**, once. `deploy.yml` never applies it: a product renamed in _Productos_ would come back as a duplicate. A name that already exists is skipped, so running it again is harmless.

  ```bash
  npx cf d1 query 0af29ce1-8c74-466c-878f-9ad7d3371a00 --sql:file scripts/catalog.sql
  ```

- **Document numbers**, in _Admin → Numeración_ with the `ADMIN` role, so the first documents follow the paper numbering. A number can be raised above the last one used, and lowered again while no document has used it. Each change is recorded in _Reportes → Auditoría_.

> [!CAUTION]
> `scripts/sample-data.sql` is for development only. Never run it in production.

### Deploy

`deploy.yml` runs on every merge to `main`, or with `gh workflow run`. Neither works while it's disabled:

```bash
gh workflow list --all --repo consuelo-c/erp-app
gh workflow enable deploy.yml --repo consuelo-c/erp-app
gh workflow run deploy.yml --ref main --repo consuelo-c/erp-app
gh run watch --exit-status --repo consuelo-c/erp-app
```

> [!IMPORTANT]
> While the workflow is enabled, **every merge to `main` deploys to production**. To deploy only on purpose, disable it again when done: `gh workflow disable deploy.yml --repo consuelo-c/erp-app`

While it's disabled, deploy from the terminal, from `main`, in this order:

```bash
npx cf d1 migrations apply 0af29ce1-8c74-466c-878f-9ad7d3371a00
npx cf d1 query 0af29ce1-8c74-466c-878f-9ad7d3371a00 --sql:file scripts/settings-defaults.sql
npm run build
npx cf deploy --prebuilt
```

### Rollback

Roll the Worker back to its previous version, from the dashboard or with `npx wrangler rollback`. `main` keeps the code and the fix goes forward. A rollback only moves the code: migrations stay applied.

### After a deploy

Check in the browser at `https://app.consueloc.com`:

- [ ] The `/` page loads and shows the logo and the «Empleados» link
- [ ] `/login` lets you in with `admin` and the password stored in `ADMIN_PASSWORD`
- [ ] D1 read (open a list), D1 write (save something small) and R2 (open or upload a file) work
- [ ] _Productos_ shows the imported catalog
- [ ] _Configuración_ shows the company's details
- [ ] An installed device picks up the new service worker and its precache

> [!WARNING]
> Don't create test orders in production. An order takes a number from the `orders` sequence, so a test order would leave a gap in the paper numbering, and it would stay in the company's record, which is never deleted.

## Backups

`backup-d1.yml` exports the production database every other day and uploads it, gzipped, to the private bucket `consueloc-erp-arch`. To back up on demand, before a risky migration: `gh workflow run backup-d1.yml --ref main --repo consuelo-c/erp-app`.

> [!WARNING]
> Dumps expire 60 days after upload. If the backups fail for 60 days in a row, **no backup is left**: don't ignore the workflow's failure emails.

### Get a dump

Download it from the dashboard (_R2 -> `consueloc-erp-arch` -> `backups/d1/`_), or from the terminal with the key of the one you want. For a fresh dump right now, `npm run db:export` writes `db-export.sql`.

```bash
npx wrangler r2 object get consueloc-erp-arch/backups/d1/consueloc-erp-db-2026-11-25T08-00-00Z.sql.gz --file dump.sql.gz --remote
gunzip dump.sql.gz
```

### Restore it

Load it into an **empty** database: the dump creates the tables, so it fails on one that already has them. To check a dump, create a scratch database first (`npx cf d1 create --name <scratch-name>`) and use its ID:

```bash
npx cf d1 query <database-id> --sql:file dump.sql
```

> [!CAUTION]
> To restore production, `consueloc-erp-db` must be emptied or re-created first; if it's re-created, update its ID in `cloudflare.config.ts`, `package.json` and the workflows.

## Test with the sample data

Local data lives in `.cloudflare/state`, shared by `vite dev` and every local `cf` command (they pass `--local`). Run `npm run db:reset` to start from a clean slate: it also runs `npm run db:seed`, which loads `scripts/sample-data.sql` after the settings and the catalog. Everything lives in **October 2026**, read as if today were **Wednesday 14 October**: open each screen on those dates, not on today's.

### Logins

| Login           | Role          | Employee               |
| --------------- | ------------- | ---------------------- |
| `admin`         | Administrator | none                   |
| `gerente`       | Manager       | Gloria Patricia Arango |
| `representante` | Sales         | Natalia Cardona        |
| `bodega`        | Warehouse     | Jhon Fredy Osorio      |
| `conductor`     | Driver        | Luis Alberto Mejía     |

The sample logins have no password. Sign in as `admin` (see [Local development](#local-development)) and give each one a password in _Logins → login → Cambiar contraseña_.

### Where the data is

| Module               | Dates                                                  | Where to look                                                                 |
| -------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Orders and Despachos | 55 orders, deliveries and pickups from 1 to 18 October | `/pedidos`, `/despachos` (move to the day), `/pedidos/disponibilidad`         |
| Inventory counts     | Two pending counts and one rejected count              | `/inventario`                                                                 |
| Quotes               | Six quotes, created from 10 September to 14 October    | `/cotizaciones`                                                               |
| Cuentas de cobro     | Nº 4794 to 4796, issued from 9 to 14 October           | `/cuentas-de-cobro`                                                           |
| Caja                 | Movements from 22 September to 8 December              | `/caja` (Reportes → Movimientos caja), `/reportes/perdidas-y-ganancias`       |
| Entregas de efectivo | 22 entregas from 9 to 15 October                       | `/efectivo`, `/efectivo/[persona]`, `/efectivo/entrega`, `/reportes/efectivo` |
| Hours and payroll    | Punches from 10 to 18 October                          | `/horas` (the week of Monday 12), `/nomina` (Saturday 10 to Friday 16)        |

Details worth knowing:

- **Orders.** Statuses read as of Wednesday 14: orders picked up before it are completed, after it confirmed, and a few are cancelled. #1043, #1047 (delivered, to try editing and an extension) and #1051 are the Design Brief's. #1043 and #1031 deliver at the same date and time, and chairs and tables are short on Friday 16, so each warning shows. Monday 12 is a holiday with trips.
- **Cuentas de cobro.** Postobón's. Nº 4794 bills #1060 and #1061 and is unpaid; Nº 4795 (#1073) was paid and then the order was cancelled, so it reads «Anulada»; Nº 4796 (#1074) has an advance and prints «ABONOS» and «SALDO A PAGAR». #1072 is unbilled, to try «Emitir cuenta de cobro». The next one issued is Nº 4797.
- **Entregas de efectivo.** `/efectivo` shows Luis with $120.400 and Natalia with $110.000 to hand in. `/reportes/efectivo` over October has two pages. One entrega has no receiver, so it reads «Caja». #1043's $200.000 deposit goes from Luis to Natalia on 13 October and from Natalia to Gloria on 14 October. Each row opens `/efectivo/[persona]`; «Registrar entrega», on both, opens `/efectivo/entrega`. Sign in as `conductor` or `representante` to see only their own row on `/efectivo`, and set their statement's range to October to see their own tab.
- **Depósitos de clientes.** Past the deposits cutover (7 December), Natalia takes #1025's $50.000 cash deposit on 7 December, refunded by transfer on the 8th, so it moves to her Por entregar as «devuelto por transferencia», and holds #1027's $50.000 deposit, taken on the 8th. Until 8 December is today, open her statement with `?hasta=2026-12-08`.
- **Payroll.** Nobody has a settlement: Nómina works out the draft for the week of Saturday 10 when it opens. That week fills every overtime and surcharge row: night work, daytime and night overtime, recargo festivo on Sunday 11 and Monday 12, and holiday overtime. Nobody punched on Thursday 15.

### Printouts

The half-letter printouts (Remisión and quote) place the lines in two columns. These sample documents test the page breaks:

| Document    | Lines | Sheets                                                 |
| ----------- | ----- | ------------------------------------------------------ |
| Quote #4    | 20    | One. The longest document that fits on one sheet       |
| Order #1075 | 20    | Two. The totals and signature move to the second sheet |
| Order #1076 | 30    | Two. The totals and signature move to the second sheet |
| Quote #5    | 30    | Two. The totals move to the second sheet               |
| Order #1077 | 50    | Two                                                    |
| Quote #6    | 50    | Two                                                    |

The other orders and quotes fit on one sheet.

## Design

The brand lives in [`consuelo-c/branding`](https://github.com/consuelo-c/branding), the Design System in the code (`DESIGN.md`), and the screens and printouts in the canvas, [Consuelo C ERP Canvas](https://claude.ai/artifact/TBE5f1FaBxQJxkKwncJspg): one page per section, with its frames.

The canvas is a private artifact: only the Claude account that created it and the people it's shared with, from the artifact itself, can see it. Open the link while signed into Claude; to change a screen, open it in its editor and ask in the chat. The artifact gallery is at <https://claude.ai/code/artifacts>.

## Development workflow

Every session runs in this repository with Claude Code and [Matt Pocock's skills](https://github.com/mattpocock/skills), configured in `docs/agents/` and `CLAUDE.md`. Claude takes the work to a green pull request; the developer merges. Start each session in auto mode (project settings can't turn it on; without the flag a startup hook reminds you):

```bash
claude --permission-mode auto
```

### A phase

1. Create the `Phase NN` milestone, then `/wayfinder` with a loose description: Claude grills you and charts the map.
2. `/wayfinder <map>` in a fresh session per ticket, until no ticket is left on the map.
3. `/to-spec` publishes the spec, after confirming the test seams with you.
4. `/to-tickets #<spec>`: review the slices and their blocking edges.
5. `/implement-spec #<spec>` builds it unattended; answer on the spec any question Claude posts about a gap in the planning.
6. Review the pull request and merge it; close the map and the milestone.

### One-off work

1. Create the issue, then `/triage #N`.
2. `/implement #N` in a fresh session.
3. Review the pull request and merge it.
