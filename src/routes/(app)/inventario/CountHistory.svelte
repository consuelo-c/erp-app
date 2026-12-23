<script lang="ts">
	import Badge, { PRODUCT_COUNT_STATUS_TONES } from '#lib/components/Badge.svelte';
	import { formatInstantDate } from '#lib/datetime.ts';
	import { formatInteger } from '#lib/format.ts';
	import { PRODUCT_COUNT_STATUS_LABELS } from '#lib/labels.ts';
	import type { CountHistoryRow } from '#lib/server/services/inventory.ts';

	let { history }: { history: CountHistoryRow[] } = $props();
</script>

<h3 class="history-title">Últimos conteos</h3>
{#if 0 === history.length}
	<p class="meta">Nunca se ha contado.</p>
{:else}
	<ul class="history">
		{#each history as count (count.id)}
			<li>
				<span>{formatInstantDate(count.sentAt)} · {count.counter}</span>
				<span class="history__qty">{formatInteger(count.quantity)}</span>
				<span class="history__status">
					<Badge tone={PRODUCT_COUNT_STATUS_TONES[count.status]}>
						{PRODUCT_COUNT_STATUS_LABELS[count.status]}
					</Badge>
				</span>
				{#if count.rejectionNote}
					<span class="history__reason">«{count.rejectionNote}»</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.history-title {
		margin: var(--space-10) 0 var(--space-3);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-transform: uppercase;
	}

	.history {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.history li {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: var(--space-2) var(--space-6);
		align-items: center;
		padding: var(--space-3) 0;
		font-size: var(--text-sm);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.history__qty {
		font-weight: var(--weight-semibold);
		font-variant-numeric: tabular-nums;
	}

	.history__status {
		justify-self: end;
	}

	.history__reason {
		grid-column: 1 / -1;
		color: var(--text-secondary);
	}
</style>
