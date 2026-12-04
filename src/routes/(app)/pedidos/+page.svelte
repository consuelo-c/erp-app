<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge, { ORDER_STATUS_TONES } from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import NotesMark from '$lib/components/NotesMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import ListSearchForm from '$lib/components/ListSearchForm.svelte';
	import Pagination from '$lib/components/Pagination.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatLongDay } from '$lib/datetime';
	import { formatPesos } from '$lib/format';
	import { DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS } from '$lib/labels';
	import type { OrderSummary } from '$lib/server/services/orders';
	import type { PageProps } from './$types';

	// Every order delivered in «Desde»–«Hasta» (this week's by default), latest event first. Cards on
	// a phone, a table from 1024px; the search form always above, a GET form, so a search is a URL.
	let { data }: PageProps = $props();

	const filters = $derived(data.filters);

	const isFiltered = $derived(
		[filters.text, filters.from, filters.to, filters.hasIncident].some(
			(value) => undefined !== value
		)
	);
	const countLabel = $derived.by(() => {
		const count = `${data.total} ${1 === data.total ? 'pedido' : 'pedidos'}`;
		return 1 < data.pageCount ? `${count} · página ${filters.page} de ${data.pageCount}` : count;
	});
	// No order at all, as opposed to none matching.
	const isEmpty = $derived(!isFiltered && 0 === data.orders.length);

	// Another page of the same filters.
	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}
</script>

<svelte:head>
	<title>Pedidos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badges(order: OrderSummary)}
	<span class="badges">
		<Badge tone={ORDER_STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
		{#if order.hasIncident}
			<Badge tone="error">Con novedad</Badge>
		{/if}
		{#if order.hasNotes}<NotesMark />{/if}
	</span>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pedidos" />
	{/snippet}

	{#if isEmpty}
		<div class="empty">
			<p>Aún no hay pedidos.</p>
		</div>
	{:else}
		<ListSearchForm
			textLabel="Nombre, teléfono o usuario (WA)"
			placeholder="Ej. Restrepo o 310 442"
			text={filters.text}
			from={filters.from}
			to={filters.to}
		>
			<!-- Not a status: an order completed with damage is still completed. -->
			<div>
				<Chip
					name="novedad"
					value="1"
					label="Solo con novedad"
					checked={true === filters.hasIncident}
				/>
			</div>
		</ListSearchForm>
		<p class="meta count">{countLabel}</p>

		{#if 0 === data.orders.length}
			<div class="none">
				<p>Ningún pedido coincide con estos filtros.</p>
				<Button variant="secondary" inline href="{resolve('/pedidos')}?desde=&hasta="
					>Ver todos</Button
				>
			</div>
		{:else}
			<div class="phone-only">
				{#each data.orders as order (order.id)}
					<Card href={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}>
						{#snippet head()}
							<b>#{order.id}</b>
							{@render badges(order)}
						{/snippet}
						<p class="meta">{order.clientName} · {formatLongDay(order.eventDate)}</p>
						<p class="meta">{DELIVERY_METHOD_LABELS[order.deliveryMethod]}</p>
						<div class="card__amounts">
							<span class="card__amount">{formatPesos(order.orderTotal)}</span>
							{#if null !== order.receivableId}
								<span class="meta">CC Nº {order.receivableId}</span>
							{:else if 0 !== order.balanceDue}
								<span class="meta">Saldo {formatPesos(order.balanceDue)}</span>
							{/if}
						</div>
					</Card>
				{/each}
			</div>

			<table class="table desktop-only">
				<thead>
					<tr>
						<th>#</th>
						<th>Cliente</th>
						<th>Evento</th>
						<th>Estado</th>
						<th>Método de entrega</th>
						<th class="num">Total</th>
						<th class="num">Saldo</th>
					</tr>
				</thead>
				<tbody>
					{#each data.orders as order (order.id)}
						<tr>
							<td
								><a class="row-link" href={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}
									><b>{order.id}</b></a
								></td
							>
							<td>{order.clientName}</td>
							<td class="nowrap">{formatLongDay(order.eventDate)}</td>
							<td>{@render badges(order)}</td>
							<td>{DELIVERY_METHOD_LABELS[order.deliveryMethod]}</td>
							<td class="num nowrap"><b>{formatPesos(order.orderTotal)}</b></td>
							<td class="num nowrap balance">
								{#if null !== order.receivableId}
									CC Nº {order.receivableId}
								{:else if 0 !== order.balanceDue}
									{formatPesos(order.balanceDue)}
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>

			<div class="pages">
				<Pagination current={filters.page} count={data.pageCount} href={pageHref} />
			</div>
		{/if}
	{/if}

	<!-- No «Nuevo pedido»: every order is born from a quote, so the list points there. -->
	<div class="screen__action">
		<p class="meta origin">Un pedido se crea al convertir una cotización.</p>
		<Button variant="secondary" href={resolve('/cotizaciones')}>Ver cotizaciones</Button>
		<Button href={resolve('/cotizaciones/nueva')}>Nueva cotización</Button>
	</div>
</Screen>

<style>
	p {
		margin: 0;
	}

	.desktop-only {
		display: none;
	}

	.count {
		margin-bottom: var(--space-7);
	}

	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.card__amounts {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.card__amount {
		font: var(--weight-bold) var(--text-lg) / 1.3 var(--font-sans);
		font-variant-numeric: tabular-nums;
	}

	.empty,
	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		padding: var(--space-14) 0 var(--space-12);
		text-align: center;
	}

	.pages {
		margin-top: var(--space-8);
	}

	.table {
		width: 100%;
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		line-height: 1.5;
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.balance {
		color: var(--text-secondary);
	}

	.nowrap {
		white-space: nowrap;
	}

	/* The order number is the row's link, and its hit area covers the whole row. */
	.table tbody tr {
		position: relative;
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	@container (width >= 1024px) {
		.phone-only {
			display: none;
		}

		.desktop-only {
			display: block;
		}

		.table.desktop-only {
			display: table;
		}

		/* The sentence on the left, the buttons on the right. */
		.origin {
			margin-right: auto;
		}
	}
</style>
