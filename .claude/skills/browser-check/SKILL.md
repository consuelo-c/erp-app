---
name: browser-check
description: Browser check of a change in the local app with agent-browser. Use for "check it in the browser", the browser pass of /implement-spec, or confirming a screen works beyond its tests.
---

# Browser check

The commands come from `agent-browser skills get core`; this file holds only what is particular to this app.

1. **The app.** The developer keeps `npm run dev` on http://localhost:5173. Use the URL the session start or the run already confirmed; don't probe it again. Without one, open `/login` with agent-browser once; if it fails, ask the developer to start `npm run dev`, and start `npm run dev -- --port 5199 --strictPort` as a background task (stopped when done) only if they say so. In an unattended run, a server that's gone stops the pass with a push notification.
2. **The session.** zsh won't word-split a command held in a variable, so wrap the CLI in a function in every Bash call: `E() { agent-browser --session "$(agent-browser session id --scope worktree --prefix task)" "$@"; }`.
3. **Log in** as `admin`, the password passed through the shell so it stays out of the output: `set -a; . ./.dev.vars; set +a`, then `E fill <ref> -- "$ADMIN_PASSWORD"`. Read `.dev.vars` only by sourcing it.
4. **Check.** The sample data lives in October 2026 (e.g. `/pedidos?desde=2026-10-01&hasta=2026-10-18`). Have `E eval` return what the change claims (row order, counts, `aria-sort`, an `href`), at 1280×900 and at 390×844 (phone cards). Screenshot only a visual claim, into `$CLAUDE_JOB_DIR/tmp/`.

Done when every screen the change names is read at both sizes, each claim in its issue has an observed result, and `E close` has run.
