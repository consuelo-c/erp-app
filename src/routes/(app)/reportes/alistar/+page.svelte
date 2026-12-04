<script lang="ts">
	import { resolve } from '$app/paths';
	import ListSearchForm from '$lib/components/ListSearchForm.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatClockTime, formatInstant, formatShortDay } from '$lib/datetime';
	import type { ProductToReadyOrder } from '$lib/server/services/reports';
	import type { PageProps } from './$types';

	// What the warehouse must have clean and ready: the range's totals, then each delivery day's
	// products with the orders needing them. Plain on purpose: no categories, pills or colors.
	let { data }: PageProps = $props();

	const report = $derived(data.report);

	// Offline, an order opens only if Despachos' copy holds it: anything else would be an error page.
	function canOpen(orderId: number): boolean {
		return null === data.openOrderIds || data.openOrderIds.includes(orderId);
	}

	function orderLine(order: ProductToReadyOrder): string {
		const time = null === order.time ? [] : [formatClockTime(order.time)];
		return [`Pedido ${order.orderId}`, order.clientName, ...time].join(' · ');
	}
</script>

<svelte:head>
	<title>Alistar productos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Alistar productos" />
	{/snippet}

	<!-- No signal: the last copy loaded, whatever its range or day. -->
	{#if null !== data.capturedAt}
		<div class="offline">
			<Notice tone="warning">Sin conexión · Datos del {formatInstant(data.capturedAt)}</Notice>
		</div>
	{/if}

	<ListSearchForm from={report.from} to={report.to} />

	{#if 0 === report.totals.length}
		<p class="meta none">No hay productos por alistar en estas fechas.</p>
	{:else}
		<section>
			<h2 class="heading">Totales</h2>
			<ul class="totals">
				{#each report.totals as product (product.key)}
					<li>
						<span class="totals__name">{product.name}</span>
						<span class="totals__qty">{product.qty}</span>
					</li>
				{/each}
			</ul>
		</section>

		{#each report.days as day (day.date)}
			<section>
				<h2 class="heading">{formatShortDay(day.date)}</h2>
				{#each day.products as product (product.key)}
					<div class="product">
						<p class="product__row">
							<span class="product__name">{product.name}</span>
							<span class="product__qty">{product.qty}</span>
						</p>
						<ul class="orders">
							{#each product.orders as order (order.orderId)}
								<li>
									{#if canOpen(order.orderId)}
										<a
											class="orders__line"
											href={resolve('/(app)/despachos/[id]', { id: String(order.orderId) })}
											>{orderLine(order)}</a
										>
									{:else}
										<span class="orders__line">{orderLine(order)}</span>
									{/if}
									<span class="orders__qty">{order.qty}</span>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</section>
		{/each}
	{/if}
</Screen>

<style>
	p,
	h2,
	ul {
		padding: 0;
		margin: 0;
	}

	ul {
		list-style: none;
	}

	.offline {
		margin-bottom: var(--space-7);
	}

	.none {
		padding-top: var(--space-14);
		text-align: center;
	}

	.heading {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: var(--space-5) 0 var(--space-3);
		font-size: var(--text-md);
		font-weight: var(--weight-bold);
		background: var(--surface-page);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	section + section {
		margin-top: var(--space-9);
	}

	.totals li,
	.product__row,
	.orders li {
		display: flex;
		gap: var(--space-4);
		align-items: baseline;
		justify-content: space-between;
	}

	.totals li {
		padding: var(--space-4) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.totals__name {
		font-weight: var(--weight-bold);
	}

	.totals__qty {
		font-size: var(--text-2xl);
		font-weight: var(--weight-bold);
	}

	.totals__qty,
	.product__qty,
	.orders__qty {
		font-variant-numeric: tabular-nums;
	}

	.product {
		padding: var(--space-5) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.product__row {
		font-weight: var(--weight-semibold);
	}

	.orders {
		padding-left: var(--space-7);
		margin-top: var(--space-3);
		font-size: var(--text-sm);
	}

	/* A line the driver or warehouse taps: tall enough for a thumb. */
	.orders li {
		align-items: center;
		min-height: var(--tap-min);
	}
</style>
