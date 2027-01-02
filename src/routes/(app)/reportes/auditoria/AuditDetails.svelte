<script lang="ts">
	import { eventValueLabel } from '#lib/labels.ts';
	import type { AuditEvent } from '#lib/server/services/reports.ts';

	interface Props {
		event: AuditEvent;
	}

	let { event }: Props = $props();

	const ACCESS_ACTIONS = new Set(['LOGIN', 'LOGIN_FAILED', 'LOGOUT']);
</script>

<div class="event__body">
	{#if 0 < event.changes.length}
		<table class="event__changes">
			<tbody>
				{#each event.changes as change (change.column)}
					<tr>
						<td><code>{change.column}</code></td>
						<td>
							<code>{eventValueLabel(event.entityType, change.column, change.before)}</code>
						</td>
						<td aria-hidden="true">→</td>
						<td>
							<code>{eventValueLabel(event.entityType, change.column, change.after)}</code>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
	{#if event.reason || ACCESS_ACTIONS.has(event.action)}
		<ul class="detail-list">
			{#if event.reason}
				<li class="detail-list__row--plain"><span>Motivo</span><span>{event.reason}</span></li>
			{/if}
			{#if ACCESS_ACTIONS.has(event.action)}
				<li class="detail-list__row--plain">
					<span>IP</span><span><code>{event.ip ?? '—'}</code></span>
				</li>
				<li class="detail-list__row--plain">
					<span>Navegador</span><span class="event__agent">
						<code>{event.userAgent ?? '—'}</code>
					</span>
				</li>
			{/if}
		</ul>
	{/if}
</div>

<style>
	.event__body {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		font-size: var(--text-row-secondary);
	}

	.event__changes {
		border-collapse: collapse;
	}

	.event__changes td {
		padding: var(--space-1) var(--space-6) var(--space-1) 0;
		vertical-align: top;
	}

	code {
		padding: 1px 5px;
		font-family: var(--font-mono);
		overflow-wrap: anywhere;
		background: var(--surface-subtle);
		border-radius: var(--radius-sm);
	}

	.event__agent {
		max-width: 420px;
	}
</style>
