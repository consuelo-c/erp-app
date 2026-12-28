<script lang="ts">
	import { resolve } from '$app/paths';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatInstant, formatShortDay } from '#lib/datetime.ts';
	import { readTripTime } from '#lib/franja.ts';
	import { matchesEveryWord } from '#lib/format.ts';
	import type { ProductToReadyOrder } from '#lib/server/services/reports.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const report = $derived(data.report);

	const isTyped = (product: { name: string }): boolean => matchesEveryWord(product.name, data.text);
	const totals = $derived(report.totals.filter(isTyped));
	const days = $derived(
		report.days
			.map((day) => ({ ...day, products: day.products.filter(isTyped) }))
			.filter((day) => 0 < day.products.length)
	);

	let view = $state<'days' | 'totals'>('days');

	function distinctOrders(day: (typeof days)[number]): ProductToReadyOrder[] {
		const all = day.products.flatMap((product) => product.orders);
		const distinct = all.filter(
			(order, index) => index === all.findIndex((other) => other.orderId === order.orderId)
		);
		return distinct.toSorted(
			(first, second) =>
				Number(null === first.time) - Number(null === second.time) ||
				(first.time ?? '').localeCompare(second.time ?? '') ||
				first.orderId - second.orderId
		);
	}

	function canOpen(orderId: number): boolean {
		return null === data.openOrderIds || data.openOrderIds.includes(orderId);
	}

	function clientAndTime(order: ProductToReadyOrder): string {
		const time =
			null === order.time
				? []
				: [readTripTime({ time: order.time, driver_set: order.isMarked }).text];
		return [order.clientName, ...time].map((part) => ` · ${part}`).join('');
	}
</script>

<svelte:head>
	<title>Alistar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Alistar" />
	{/snippet}

	{#if null !== data.capturedAt}
		<div class="offline">
			<Notice tone="warning">Sin conexión · Datos del {formatInstant(data.capturedAt)}</Notice>
		</div>
	{/if}

	<ListSearchForm
		clearHref={resolve('/(app)/alistar')}
		dates={{ from: report.from, to: report.to, isRequired: true }}
		text={{ label: 'Producto', value: data.text }}
	/>

	{#if 0 === report.totals.length}
		<p class="meta none">No hay productos por alistar en estas fechas.</p>
	{:else if 0 === totals.length}
		<p class="meta none">Ningún producto coincide con la búsqueda.</p>
	{:else}
		<div class="tabs" role="tablist" aria-label="Vista">
			<button
				type="button"
				role="tab"
				id="tab-dias"
				class="tabs__tab"
				aria-controls="por-dia"
				aria-selected={'days' === view}
				onclick={() => (view = 'days')}
			>
				Por día
			</button>
			<button
				type="button"
				role="tab"
				id="tab-totales"
				class="tabs__tab"
				aria-controls="totales"
				aria-selected={'totals' === view}
				onclick={() => (view = 'totals')}
			>
				Totales
			</button>
		</div>

		<div id="totales" role="tabpanel" aria-labelledby="tab-totales" hidden={'totals' !== view}>
			<ul class="totals">
				{#each totals as product (product.key)}
					<li>
						<span>{product.name}</span>
						<span class="totals__qty">{product.qty}</span>
					</li>
				{/each}
			</ul>
		</div>

		<div id="por-dia" role="tabpanel" aria-labelledby="tab-dias" hidden={'days' !== view}>
			{#each days as day, index (day.date)}
				{@const orders = distinctOrders(day)}
				<details class="day" open={0 === index}>
					<summary class="day__summary">
						<span>{formatShortDay(day.date)}</span>
						<span class="meta">· {orders.length} {1 === orders.length ? 'pedido' : 'pedidos'}</span>
					</summary>
					<ul class="totals">
						{#each day.products as product (product.key)}
							<li>
								<span>{product.name}</span>
								<span class="totals__qty">{product.qty}</span>
							</li>
						{/each}
					</ul>
					<h2 class="day__orders-title">Pedidos</h2>
					<ul class="orders">
						{#each orders as order (order.orderId)}
							{@const label = `Pedido ${order.orderId}`}
							<li>
								<span>
									{#if canOpen(order.orderId)}
										<a href={resolve('/(app)/despachos/[id]', { id: String(order.orderId) })}>
											{label}
										</a>{:else}{label}{/if}{clientAndTime(order)}
								</span>
							</li>
						{/each}
					</ul>
				</details>
			{/each}
		</div>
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

	.tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		max-width: 360px;
		margin: var(--space-7) 0 var(--space-6);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.tabs__tab {
		min-height: 48px;
		font: inherit;
		color: var(--text-body);
		cursor: pointer;
		background: var(--control-bg);
		border: 0;
	}

	.tabs__tab + .tabs__tab {
		border-left: var(--border-w) solid var(--control-border);
	}

	.tabs__tab[aria-selected='true'] {
		font-weight: var(--weight-semibold);
		color: var(--selected-fg);
		background: var(--selected-bg);
	}

	.totals li,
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

	.totals__qty {
		font-size: var(--text-2xl);
		font-variant-numeric: tabular-nums;
	}

	.orders {
		padding-left: var(--space-7);
		margin-top: var(--space-3);
		font-size: var(--text-sm);
	}

	.orders a {
		display: inline-block;
		padding-block: var(--space-3);
		margin-block: calc(-1 * var(--space-3));
	}

	.day {
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.day__summary {
		display: flex;
		gap: var(--space-3);
		align-items: baseline;
		min-height: 48px;
		padding: var(--space-5) 0;
		font-size: var(--text-md);
		font-weight: var(--weight-bold);
		cursor: pointer;
	}

	.day__orders-title {
		margin: var(--space-7) 0 0;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--text-secondary);
	}

	.day .orders {
		padding: 0 0 var(--space-7);
	}

	.day .orders li {
		align-items: center;
		min-height: var(--tap-min);
	}
</style>
