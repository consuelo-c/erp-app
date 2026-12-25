<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { formatLongDay } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS } from '#lib/labels.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import type { OrderSummary } from '#lib/server/services/orders.ts';
	import { proto } from '#lib/prototype-state.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const sort = $derived(getActiveSort(filters));

	const isFiltered = $derived(
		[filters.text, filters.from, filters.to, filters.hasIncident].some(
			(value) => undefined !== value
		)
	);
	const countLabel = $derived.by(() => {
		const count = `${data.total} ${1 === data.total ? 'pedido' : 'pedidos'}`;
		return 1 < data.pageCount ? `${count} · página ${filters.page} de ${data.pageCount}` : count;
	});
	const isEmpty = $derived(!isFiltered && 0 === data.orders.length);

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

{#snippet savedChip()}
	<span class="saved saved--{proto.variant}">
		Filtros guardados ·
		<a class="saved__clear" href="{resolve('/(app)/pedidos')}?limpiar">Limpiar</a>
	</span>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pedidos">
			{#snippet actions()}
				<ListAction label="Nueva cotización" href={resolve('/(app)/cotizaciones/nueva')} />
			{/snippet}
		</ScreenHeader>
		<p class="meta origin">Un pedido se crea al convertir una cotización.</p>
		{#if 'C' === proto.variant}<div class="saved-row">{@render savedChip()}</div>{/if}
	{/snippet}

	{#if isEmpty}
		<div class="empty">
			<p>Aún no hay pedidos.</p>
		</div>
	{:else}
		{#if 'B' === proto.variant}<div class="saved-top">{@render savedChip()}</div>{/if}
		<ListSearchForm
			dates={{ from: filters.from, to: filters.to }}
			kept={getSortParameters(filters)}
			text={{
				label: 'Nombre, teléfono, usuario (WA) o número',
				placeholder: 'Ej. Restrepo, 310 442 o 604',
				value: filters.text
			}}
		>
			{#snippet fields()}
				<Field label="Novedad" id="search-novedad">
					<Chip
						id="search-novedad"
						name="novedad"
						value="1"
						label="Solo con novedad"
						checked={true === filters.hasIncident}
					/>
				</Field>
			{/snippet}
		</ListSearchForm>
		<p class={['meta count', 'A' === proto.variant && 'count--chip']}>
			<span>{countLabel}</span>{#if 'A' === proto.variant}{@render savedChip()}{/if}
		</p>

		{#if 0 === data.orders.length}
			<div class="none">
				<p>Ningún pedido coincide con estos filtros.</p>
				<Button variant="secondary" inline href="{resolve('/(app)/pedidos')}?desde=&hasta=">
					Ver todos
				</Button>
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
							{:else if order.balanceDue < 0}
								<span class="meta credit">Saldo a favor {formatPesos(-order.balanceDue)}</span>
							{:else if 0 === order.balanceDue}
								<span class="meta">Pagado</span>
							{:else}
								<span class="meta">Saldo {formatPesos(order.balanceDue)}</span>
							{/if}
						</div>
					</Card>
				{/each}
			</div>

			<table class="table desktop-only">
				<thead>
					<tr>
						<SortHeader label="#" column="id" active={sort} />
						<th>Cliente</th>
						<SortHeader label="Evento" column="date" active={sort} />
						<SortHeader label="Estado" column="status" active={sort} />
						<th>Método de entrega</th>
						<th class="num">Total</th>
						<th class="num">Saldo</th>
					</tr>
				</thead>
				<tbody>
					{#each data.orders as order (order.id)}
						<tr>
							<td>
								<a class="row-link" href={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}>
									<b>{order.id}</b>
								</a>
							</td>
							<td>{order.clientName}</td>
							<td class="nowrap">{formatLongDay(order.eventDate)}</td>
							<td>{@render badges(order)}</td>
							<td>{DELIVERY_METHOD_LABELS[order.deliveryMethod]}</td>
							<td class="num nowrap"><b>{formatPesos(order.orderTotal)}</b></td>
							{#if null !== order.receivableId}
								<td class="num nowrap secondary">CC Nº {order.receivableId}</td>
							{:else if order.balanceDue < 0}
								<td class="num nowrap credit">A favor {formatPesos(-order.balanceDue)}</td>
							{:else if 0 === order.balanceDue}
								<td class="num nowrap secondary">Pagado</td>
							{:else}
								<td class="num nowrap secondary">{formatPesos(order.balanceDue)}</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>

			<div class="pages">
				<Pagination current={filters.page} count={data.pageCount} href={pageHref} />
			</div>
		{/if}
	{/if}
</Screen>

<style>
	/* stylelint-disable */
	.saved {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		padding: 2px 4px 2px 10px;
		font: var(--weight-semibold) 13px / 1.2 var(--font-sans);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border: 1px solid var(--selected-border);
		border-radius: 999px;
	}

	.saved__clear {
		display: inline-flex;
		align-items: center;
		min-height: 28px;
		padding: 0 8px;
		color: var(--brand-ink);
		text-decoration: underline;
	}

	.saved--C {
		border-radius: var(--radius-md);
	}

	.saved-top {
		margin-bottom: var(--space-6);
	}

	.saved-row {
		padding: 0
			max(var(--screen-pad-x), calc((100% - var(--content-max-w)) / 2 + var(--screen-pad-x)));
		margin-bottom: var(--space-4);
	}

	p {
		margin: 0;
	}

	.desktop-only {
		display: none;
	}

	.count {
		margin-bottom: var(--space-7);
	}

	.count--chip {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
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

	.table :global(th) {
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

	.secondary {
		color: var(--text-secondary);
	}

	.credit {
		color: var(--success-fg);
	}

	.nowrap {
		white-space: nowrap;
	}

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

	.origin {
		padding-inline: max(
			var(--screen-pad-x),
			calc((100% - var(--content-max-w)) / 2 + var(--screen-pad-x))
		);
		margin: calc(-1 * var(--space-4)) 0 var(--space-6);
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
	}
</style>
