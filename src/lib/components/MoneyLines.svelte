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
		{line.label} <b>{line.amount}</b>
		{#if line.detail}<span class="money-line__detail">· {line.detail}</span>{/if}
	</p>
{/each}

<style>
	.money-line {
		margin: var(--space-4) 0 0;
		font-size: var(--text-base);
	}

	.money-line__detail {
		font-size: var(--text-sm);
	}

	.money-line--collect {
		color: var(--success-fg);
	}

	.money-line--return {
		color: var(--violet-fg);
	}

	.money-line--receivable {
		color: var(--info-fg);
	}
</style>
