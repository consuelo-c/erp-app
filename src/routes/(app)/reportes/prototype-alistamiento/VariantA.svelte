<script lang="ts">
	// PROTOTYPE (#834) A, «Acordeón»: one closed row per product (name, total), grouped by category;
	// a tap opens its orders. Like Subalquiler on a phone.
	import { formatShortDay } from '$lib/datetime';
	import { byCategory, STUB_PRODUCTS, total } from './stub';
</script>

{#each byCategory(STUB_PRODUCTS) as group (group.category)}
	<h2 class="category">{group.category}</h2>
	{#each group.items as product (product.name)}
		<details class="product">
			<summary>
				<span>{product.name}</span>
				<b class="num">{total(product)}</b>
			</summary>
			<ul class="orders">
				{#each product.lines as line (line.orderId)}
					<li>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
						<span
							><a href="#pedido-{line.orderId}">Pedido {line.orderId}</a> · {line.client} · {formatShortDay(
								line.deliveryDate
							)}</span
						>
						<b class="num">{line.qty}</b>
					</li>
				{/each}
			</ul>
		</details>
	{/each}
{/each}

<style>
	.category {
		margin: var(--space-8) 0 var(--space-2);
		font-size: var(--text-sm);
		color: var(--text-secondary);
		text-transform: uppercase;
	}

	.product {
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		font-size: var(--text-base);
		cursor: pointer;
		list-style: none;
	}

	.orders {
		padding: 0 0 var(--space-5) var(--space-6);
		margin: 0;
		font-size: var(--text-sm);
		list-style: none;
	}

	.orders li {
		display: flex;
		gap: var(--space-4);
		justify-content: space-between;
		padding: var(--space-3) 0;
		border-top: var(--border-w-hair) dashed var(--border-default);
	}

	.num {
		font-variant-numeric: tabular-nums;
	}
</style>
