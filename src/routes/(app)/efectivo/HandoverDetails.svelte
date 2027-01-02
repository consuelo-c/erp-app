<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatInstant } from '#lib/datetime.ts';
	import { formatBalance, formatPesos, formatSignedPesos } from '#lib/format.ts';
	import { volverSearch } from '#lib/navigation.ts';
	import type { HandoverListRow } from '#lib/server/services/cash-handovers.ts';

	interface Props {
		row: HandoverListRow;
	}

	let { row }: Props = $props();

	function differenceText(difference: number | null): string {
		if (null === difference) {
			return '—';
		}
		return 0 === difference ? '$0' : formatSignedPesos(difference);
	}
</script>

<dl class="details">
	{#if null !== row.note}
		<dt>Nota</dt>
		<dd>{row.note}</dd>
	{/if}
	{#if 0 < row.orderIds.length}
		<dt>Depósitos de</dt>
		<dd>
			{#each row.orderIds as orderId, index (orderId)}{#if 0 < index},
				{/if}<a
					href="{resolve('/(app)/pedidos/[id]', { id: String(orderId) })}{volverSearch(page.url)}"
				>
					#{orderId}
				</a>{/each}
			· {formatPesos(row.depositsAmount)}
		</dd>
	{/if}
	{#if row.isCount}
		<dt>Tiene</dt>
		<dd>{null === row.difference ? '—' : formatBalance(row.amount - row.difference)}</dd>
		<dt>Diferencia</dt>
		<dd>{differenceText(row.difference)}</dd>
	{/if}
	<dt>Registró</dt>
	<dd>{row.recordedBy}</dd>
	{#if null !== row.recordedAt}
		<dt>Registrado</dt>
		<dd>{formatInstant(row.recordedAt)}</dd>
	{/if}
</dl>

<style>
	.details {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--space-2) var(--space-6);
		margin: 0;
	}

	dt {
		color: var(--text-secondary);
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
