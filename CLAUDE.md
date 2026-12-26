# erp-app

SvelteKit app for Banquetes Consuelo C, an event rental business in Medellín, deployed as a Cloudflare Worker.

- [Branding](https://github.com/consuelo-c/branding)
- [Design Artifact](https://claude.ai/artifact/TBE5f1FaBxQJxkKwncJspg)
- [`GLOSSARY.md`](GLOSSARY.md)
- [Issues/tickets](https://github.com/consuelo-c/erp-app/issues)
- [Milestones/Phases](https://github.com/consuelo-c/erp-app/milestones) (Ignore closed phases)

> [!IMPORTANT]
> We use the [Matt Pocock Skills](https://github.com/mattpocock/skills/) to plan and execute work and tasks

## Always

- **Claude takes the work from a branch to a green pull request; the developer merges.** Claude branches, commits, pushes, creates issues and pull requests, and runs `npm run test`, `lint`, `typecheck` and `db:generate`, as the `allow` list in `.claude/settings.json` permits. Never `gh pr merge`, a force push, a push to `main`, or deleting an issue (the `deny` list). npm install, Wrangler and `cf` D1/R2 commands, `db:reset`, priorities and board moves stay the developer's: propose the exact command and wait for the developer to say it ran. Issue bodies are written out in full, never compressed by a skill. On a `prototype/*` branch, [Prototypes](#prototypes) applies instead
- **Language.** Everything in English, in plain language (ISO 24495-1:2023): chat, code, docs, `README.md`, issues, comments, specs, pull requests and commits. Spanish only in the app's user-facing UI. Closed issues and old pull requests stay as they are
- **Scope.** Build what the ticket needs to work end to end, glue included; a feature or screen another ticket or a later phase owns gets a stub, not an implementation
- **No project state here or in Claude Code memory.** The plan and the state live in the issues: maps, specs and tickets
- **Rejected requests.** The reason goes in the issue's closing comment, never in an `.out-of-scope/` folder
- **Search** with `rg` and `fd`, instead of `grep` and `find`; outside this repo add `-u` (`--no-ignore`)

## When to read what

- **Sessions** — every one starts in auto mode, set by `defaultMode` in the developer's global settings (project settings can't turn it on). A startup hook reports whether the dev server is up. Grilling asks with AskUserQuestion, one question per call, the recommended option first; this replaces the `grilling` skill's numbered rounds. The archive is read-only: the guard hook denies any write to a local `erp-planning` clone
- **Building a phase** — the workflow in [Agent skills](#agent-skills): `/wayfinder` → `/to-spec` → `/to-tickets` → `/implement-spec`. Asked to build a phase any other way, suggest it
- **Starting a ticket** — its spec (the parent issue) and the decisions on the phase map; extending a frozen phase's code, its `erp-planning:phase-NN/planning.md` (the phase found through its `Phase NN` milestone), after the code
- **Building a screen** — only the canvas pages (`project/<page>`, read with the Artifact tool) of the screens its issue names; ask before reading another of the same phase (in an `/implement-spec` run, build without it and say so)
- **Finding a gap, ambiguity, error or contradiction in the planning** — in an `/implement-spec` run, see [Agent skills](#agent-skills); otherwise ask the developer
- **Creating an issue** — [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md)

## Stack

- D1 (binding `DB`) and R2 (binding `BUCKET`), declared in `cloudflare.config.ts`. A single environment: `main` is production
- Drizzle is only used to generate migrations (`src/lib/server/db/schema.ts` → `migrations/`); they are applied with `cf d1 migrations apply`

## Folder structure

What a screen or service does is read in its code, then in its spec issue or, for a frozen phase, its `planning.md`. Before writing a helper, look for it in `src/lib/` and `src/lib/server/`; `.claude/rules/` names the ones that must not be duplicated.

- `src/routes/(app)/` — the screens behind a session
- `src/lib/*.ts` — pure logic, outside `server/` so forms recalculate as they're typed
- `src/lib/components/` — the Design System's components in Svelte
- `src/lib/server/services/` — business logic, one file per module; see its `README.md`
- `src/lib/server/db/schema.ts` — Drizzle, source of `migrations/`

## Agent skills

Per phase: `/wayfinder` (the phase map and its decisions, canvas included) → `/to-spec` (the spec issue) → `/to-tickets` (its tickets) → `/implement-spec` (AFK) → the developer merges. One-off work: `/triage` → `/implement`.

- **Ticket size.** Tickets that touch the same screen or service, and only make sense together, are one ticket.

### Issue tracker

GitHub Issues in `consuelo-c/erp-app`; phase specs and tickets hang from the phase map. See `docs/agents/issue-tracker.md`.

### Triage labels

The two categories and five states, only on one-off issues. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.

### Running `/implement-spec`

These override the skill's defaults:

- **Before the first ticket.** While the developer is still at the terminal: if the session-start context says the dev server is down, ask them to start `npm run dev` and check once more. Implementer subagents never probe it; their brief names the URL, and the browser pass reuses it.
- **Sequential, in this tree.** One ticket at a time, each in a fresh implementer subagent using `/tdd`, working in this tree on the integration branch: no worktrees, no merger subagents.
- **Gaps.** A ticket that hits a gap, ambiguity or contradiction in the planning stops without committing, posts the question as a comment on the spec issue, and sends a push notification; it and the tickets it blocks wait, the rest go on. The developer's answer is recorded on the spec issue.
- **Test seams.** The seams the spec names count as confirmed. Where it names none, the implementer picks the highest existing seam that shows the behavior and names it in the commit body.
- **Checks.** Each ticket runs the full `npm run test` and `npm run typecheck` before its commit; the pre-commit hook lints its files. The full `npm run lint` and the browser checks run once, after the last ticket and before `/code-review`'s fixes; each ticket lists the screens it leaves for that pass.
- **Reviewing.** `/code-review`'s sub-agents get no word limit: their briefs ask for every finding, each stated briefly, instead of "Under 400 words".
- **Finishing.** After `/code-review` and its fixes, the PR body is written with `/pr`, closing the spec and every ticket; push, open the PR, and watch CI until it's green. The developer merges.

## Prototypes

`/prototype` work, on a `prototype/*` branch that never becomes a pull request:

- No tests, `lint` or `typecheck`; the dev server and the browser are the checks
- Runs on Sonnet (`claude --model sonnet`); independent UI variants go to parallel Sonnet subagents

## Hard rules

In [`.claude/rules/`](.claude/rules/), one file per area; Claude Code loads each only when working on the files its `paths` names, and one without `paths` (`git.md`) in every session.
