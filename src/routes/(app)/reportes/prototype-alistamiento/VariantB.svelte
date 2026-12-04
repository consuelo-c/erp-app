<script lang="ts">
	// PROTOTYPE (#834) B, «Lista abierta»: the issue's example as is. Everything open, nothing to
	// tap; sticky category headings while scrolling; each product a big total, its orders beneath.
	import { formatShortDay } from '$lib/datetime';
	import { byCategory, STUB_PRODUCTS, total } from './stub';
</script>

{#each byCategory(STUB_PRODUCTS) as group (group.category)}
	<section>
		<h2 class="category">{group.category}</h2>
		{#each group.items as product (product.name)}
			<div class="product">
				<div class="product__head">
					<span class="product__name">{product.name}</span>
					<span class="product__total">{total(product)}</span>
				</div>
				{#each product.lines as line (line.orderId)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
					<a class="line" href="#pedido-{line.orderId}">
						<span>Pedido {line.orderId} · {line.client} · {formatShortDay(line.deliveryDate)}</span>
						<span class="num">{line.qty}</span>
					</a>
				{/each}
			</div>
		{/each}
	</section>
{/each}

<style>
	.category {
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

	.product__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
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
