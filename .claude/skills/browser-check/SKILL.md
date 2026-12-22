---
name: browser-check
description: Browser check of a change in the local app with agent-browser. Use for "check it in the browser", the browser pass of /implement-spec, or confirming a screen works beyond its tests.
---

# Browser check

Drive the local app with `agent-browser` and read the screens a change touched. `agent-browser skills get core` is the CLI's own guide; read it once if the commands below aren't enough.

## 1. Start the app

Run `npm run dev -- --port 5199 --strictPort` as a background task, then poll `curl -s -m 5 -o /dev/null -w "%{http_code}" http://localhost:5199/login` for up to a minute until it prints `200`. If it never does, read the task's output.

If it exits with `Found another Vite dev process for this project at <url>`, the developer's server is already running this tree: use that URL for the rest of the check and leave that server running.

## 2. Open a session

Take a session name with `agent-browser session id --scope worktree --prefix task`, then wrap the CLI in a function in every Bash call. zsh runs `$E open …` from a variable as one word, so a function is the only form that works:

```bash
E() { agent-browser --session <name> "$@"; }
```

## 3. Log in

The login is `admin`. Its password reaches the browser through the shell, so it stays out of the output:

```bash
set -a; . ./.dev.vars; set +a
E open http://localhost:5199/login; E snapshot -i
E fill <user-ref> admin; E fill <password-ref> -- "$ADMIN_PASSWORD"; E click <submit-ref>
```

Read `.dev.vars` only by sourcing it as above.

## 4. Check the screens

The sample data lives in October 2026 (README, «Test with the sample data»). Open each list or report on those dates, e.g. `/pedidos?desde=2026-10-01&hasta=2026-10-18`.

- Check with `E snapshot -i` and `E eval "<js>"`. Have `eval` return what the change claims: row order, counts, `aria-sort`, an `href`, `location.href` after a click.
- Check both sizes: `E set viewport 1280 900` (desktop) and `E set viewport 390 844` (phone cards).
- Take a screenshot only for a visual claim (alignment, layout, a badge's look). Save it to `$CLAUDE_JOB_DIR/tmp/` when that is set, otherwise to the system temp folder, and read it back.

The check is done when every screen the change names has been read at both sizes and each claim in its issue has an observed result.

## 5. Clean up

Run `E close`, and stop the dev server by its background task ID.
