<script lang="ts">
	import { moneyLines, type MoneyLinesOrder } from '#lib/dispatch.ts';

	interface Props {
		order: MoneyLinesOrder;
		direction?: 'delivery' | 'pickup';
	}

	let { order, direction }: Props = $props();
	const lines = $derived(moneyLines(order, direction));
</script>

{#each lines as line (line.kind)}
	<p class="money-line money-line--{line.kind}">
		{line.label} <b>{line.amount}</b>{line.detail ? ` · ${line.detail}` : ''}
	</p>
{/each}

<style>
	.money-line {
		margin: var(--space-4) 0 0;
		font-size: var(--text-base);
	}

	.money-line :global(b) {
		font: var(--type-amount);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.money-line--collect {
		color: var(--message-success-fg);
	}

	.money-line--return {
		color: var(--status-out-pickup-fg);
	}

	.money-line--receivable {
		color: var(--message-info-fg);
	}
</style>
