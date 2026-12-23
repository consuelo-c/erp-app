<script lang="ts">
	// PROTOTYPE for #1204, throwaway: the last 5 counts, shared by both popups.
	import { formatInteger } from '#lib/format.ts';
	import { day, STATUS_LABELS, type Count } from './state.svelte';

	let { counts }: { counts: Count[] } = $props();
</script>

<h3 class="title">Últimos conteos</h3>
{#if 0 === counts.length}
	<p class="meta">Nunca se ha contado.</p>
{:else}
	<ul class="list">
		{#each counts as count (count.id)}
			<li>
				<span class="when">{day(count.at)} · {count.by}</span>
				<span class="qty">{formatInteger(count.quantity)}</span>
				<span class={['status', `status--${count.status.toLowerCase()}`]}>
					{STATUS_LABELS[count.status]}
				</span>
				{#if count.rejectNote}<span class="reason">«{count.rejectNote}»</span>{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.title {
		margin: var(--space-10) 0 var(--space-3);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-transform: uppercase;
	}

	.list {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.list li {
		display: grid;
		grid-template-columns: 1fr auto 84px;
		gap: var(--space-2) var(--space-6);
		align-items: center;
		padding: var(--space-3) 0;
		font-size: var(--text-sm);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.qty {
		font-weight: var(--weight-semibold);
		font-variant-numeric: tabular-nums;
	}

	.status {
		justify-self: end;
		font-size: var(--text-xs);
		font-weight: var(--weight-bold);
	}

	.status--approved {
		color: var(--success-fg);
	}

	.status--rejected {
		color: var(--error-fg);
	}

	.status--pending {
		color: var(--warning-fg);
	}

	.reason {
		grid-column: 1 / -1;
		color: var(--text-secondary);
	}
</style>
