<script lang="ts">
	// PROTOTYPE (#834) D, «Por día, lista abierta»: C's information in B's look. The range's totals
	// first, then one sticky heading per delivery day, its products open with their orders beneath.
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

<section>
	<h2 class="heading">Total del rango</h2>
	{#each STUB_PRODUCTS as product (product.name)}
		<div class="product product--total">
			<span class="product__name">{product.name}</span>
			<span class="product__total">{total(product)}</span>
		</div>
	{/each}
</section>

{#each days as day (day)}
	<section>
		<h2 class="heading">{formatShortDay(day)}</h2>
		{#each productsOn(day) as product (product.name)}
			<div class="product">
				<div class="product__head">
					<span class="product__name">{product.name}</span>
					<span class="product__total"
						>{product.lines.reduce((sum, line) => sum + line.qty, 0)}</span
					>
				</div>
				{#each product.lines as line (line.orderId)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
					<a class="line" href="#pedido-{line.orderId}">
						<span>Pedido {line.orderId} · {line.client} · {line.deliveryTime}</span>
						<span class="num">{line.qty}</span>
					</a>
				{/each}
			</div>
		{/each}
	</section>
{/each}

<style>
	.heading {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: var(--space-4) 0;
		margin: var(--space-6) 0 0;
		font-size: var(--text-md);
		background: var(--surface-page, #fff);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.product {
		padding: var(--space-5) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.product--total,
	.product__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.product--total {
		padding: var(--space-3) 0;
	}

	.product__name {
		font-size: var(--text-md);
		font-weight: var(--weight-semibold);
	}

	.product__total {
		font-size: var(--text-lg, 1.5rem);
		font-weight: var(--weight-bold);
		font-variant-numeric: tabular-nums;
	}

	.line {
		display: flex;
		gap: var(--space-4);
		justify-content: space-between;
		padding: var(--space-2) 0 var(--space-2) var(--space-6);
		font-size: var(--text-sm);
		color: var(--text-secondary);
		text-decoration: none;
	}

	.num {
		font-variant-numeric: tabular-nums;
	}
</style>
