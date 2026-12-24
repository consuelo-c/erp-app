#!/usr/bin/env node
// SessionStart: report whether the dev server is up, so it's asked for while
// the developer is still at the terminal, not in the middle of a run.
const url = 'http://localhost:5173/login';
const up = await fetch(url, { signal: AbortSignal.timeout(2000) })
	.then((response) => response.ok)
	.catch(() => false);

process.stdout.write(
	JSON.stringify(
		up
			? {
					hookSpecificOutput: {
						hookEventName: 'SessionStart',
						additionalContext: `Dev server up on ${url}; don't probe it again this session.`
					}
				}
			: {
					systemMessage:
						'Dev server down on 5173: start npm run dev before browser checks or unattended runs.',
					hookSpecificOutput: {
						hookEventName: 'SessionStart',
						additionalContext: `Dev server down on ${url}. Before any browser check or unattended run, ask the developer to start npm run dev; start one yourself only if they say so.`
					}
				}
	)
);
