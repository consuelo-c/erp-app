#!/usr/bin/env node
// SessionStart: remind the developer to restart in auto mode (project settings
// can't turn it on; only the launch flag or Shift+Tab can), and report whether
// the dev server is up, so it's asked for while the developer is at the terminal.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const shown = [];
const context = [];

if ('auto' !== input.permission_mode) {
	const message =
		'string' === typeof input.permission_mode
			? `This session is in ${input.permission_mode} mode. For unattended work, restart with: claude --permission-mode auto`
			: 'Unattended work runs in auto mode. If this session is not in it, restart with: claude --permission-mode auto';
	shown.push(message);
	context.push(
		`${message}. If the developer asks for an unattended run (e.g. /implement-spec) outside auto mode, remind them of this once before starting.`
	);
}

const url = 'http://localhost:5173/login';
const up = await fetch(url, { signal: AbortSignal.timeout(2000) })
	.then((response) => response.ok)
	.catch(() => false);
if (up) {
	context.push(`Dev server up on ${url}; don't probe it again this session.`);
} else {
	shown.push(
		'Dev server down on 5173: start npm run dev before browser checks or unattended runs.'
	);
	context.push(
		`Dev server down on ${url}. Before any browser check or unattended run, ask the developer to start npm run dev; start one yourself only if they say so.`
	);
}

process.stdout.write(
	JSON.stringify({
		...(shown.length ? { systemMessage: shown.join(' ') } : {}),
		hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context.join(' ') }
	})
);
