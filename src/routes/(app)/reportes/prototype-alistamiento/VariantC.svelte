<script lang="ts">
	// PROTOTYPE (#834) C, «Por día»: the range's totals first, as a compact table; then one section
	// per delivery day, each with that day's products and the orders that take them. Answers
	// «what goes out Friday» before «how many all week».
	import { formatShortDay } from '$lib/datetime';
	import { STUB_PRODUCTS, total } from './stub';

	const days = [
		...new Set(STUB_PRODUCTS.flatMap((product) => product.lines.map((line) => line.deliveryDate)))
	].sort();

	function productsOn(day: string) {
		return STUB_PRODUCTS.map((product) => ({
			name: product.name,
			lines: product.lines.filter((line) => line.deliveryDate === day)
		})).filter((product) => 0 < product.lines.length);
	}
</script>

<h2 class="heading">Total del rango</h2>
<table class="totals">
	<tbody>
		{#each STUB_PRODUCTS as product (product.name)}
			<tr><td>{product.name}</td><td class="num">{total(product)}</td></tr>
		{/each}
	</tbody>
</table>

{#each days as day (day)}
	<h2 class="heading day">{formatShortDay(day)}</h2>
	{#each productsOn(day) as product (product.name)}
		<div class="product">
			<span>{product.name}</span>
			<b class="num">{product.lines.reduce((sum, line) => sum + line.qty, 0)}</b>
			<div class="chips">
				{#each product.lines as line (line.orderId)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
					<a class="chip" href="#pedido-{line.orderId}"
						>{line.orderId} · {line.client} · {line.deliveryTime}: {line.qty}</a
					>
				{/each}
			</div>
		</div>
	{/each}
{/each}

<style>
	.heading {
		margin: var(--space-8) 0 var(--space-3);
		font-size: var(--text-md);
	}

	.day {
		padding: var(--space-3) var(--space-4);
		color: var(--text-on-brand, #fff);
		background: var(--brand-primary, #333);
		border-radius: var(--radius-sm, 6px);
	}

	.totals {
		width: 100%;
		font-size: var(--text-sm);
		border-collapse: collapse;
	}

	.totals td {
		padding: var(--space-2) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.product {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-2);
		padding: var(--space-4) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		grid-column: 1 / -1;
		gap: var(--space-2);
	}

	.chip {
		padding: var(--space-1) var(--space-3);
		font-size: var(--text-xs, 0.75rem);
		color: inherit;
		text-decoration: none;
		border: var(--border-w-hair) solid var(--border-default);
		border-radius: 999px;
	}

	.num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
</style>
