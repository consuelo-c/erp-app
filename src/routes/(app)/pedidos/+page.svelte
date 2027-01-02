<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import LabelledIcon from '#lib/components/LabelledIcon.svelte';
	import ListingEmpty from '#lib/components/ListingEmpty.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import HelpCallout from '#lib/components/HelpCallout.svelte';
	import LabelledNotesMark from '#lib/components/LabelledNotesMark.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import {
		FRANJA_LABELS,
		franjaOfTime,
		readTripTime,
		readTripTimeKind,
		type Franja
	} from '#lib/franja.ts';
	import { formatListCount, formatPesos } from '#lib/format.ts';
	import { DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS } from '#lib/labels.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import type { DeliveryMethod, OrderSummary } from '#lib/server/services/orders.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'id', label: '#', sort: 'id' },
		{ key: 'client', label: 'Cliente', sort: 'client', main: true },
		{ key: 'date', label: 'Evento', sort: 'date' },
		{ key: 'status', label: 'Estado', sort: 'status', badges: true },
		{ key: 'delivery', label: 'Entrega', sort: 'delivery' },
		{ key: 'method', label: 'Método', sort: 'method' },
		{ key: 'total', label: 'Total', sort: 'total', end: true },
		{ key: 'balance', label: 'Saldo', sort: 'balance', end: true }
	];

	const METHOD_ICONS = {
		COMPANY_DELIVERY: 'truck',
		CLIENT_PICKUP: 'store',
		EXTERNAL_CARRIER: 'package'
	} as const satisfies Record<DeliveryMethod, string>;

	const FRANJA_ICONS = { MORNING: 'sun', AFTERNOON: 'sunset' } as const satisfies Record<
		Franja,
		string
	>;

	const openHref = (id: number) => resolve('/(app)/pedidos/[id]', { id: String(id) });

	const filters = $derived(data.filters);
	const sort = $derived(getActiveSort(filters));

	const countLabel = $derived(
		formatListCount(data.total, ['pedido', 'pedidos'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);
	const isEmpty = $derived(!data.hasRecords);
</script>

<svelte:head>
	<title>Pedidos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet statusBadges(order: OrderSummary)}
	<Badge tone={ORDER_STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
	{#if order.hasIncident}
		<Badge tone="error">Con novedad</Badge>
	{/if}
	{#if order.hasNotes}<LabelledNotesMark />{/if}
{/snippet}

{#snippet method(order: OrderSummary)}
	<LabelledIcon
		name={METHOD_ICONS[order.deliveryMethod]}
		label={DELIVERY_METHOD_LABELS[order.deliveryMethod]}
	/>
{/snippet}

{#snippet delivery(order: OrderSummary)}
	{@const trip = { time: order.deliveryTime, driver_set: order.isDeliveryTimeSet || undefined }}
	{@const franja = 'FRANJA' === readTripTimeKind(trip) ? franjaOfTime(order.deliveryTime) : null}
	{formatShortDay(order.deliveryDate)} ·
	{#if null !== franja}
		<LabelledIcon name={FRANJA_ICONS[franja]} label={FRANJA_LABELS[franja]} />
	{:else}
		{readTripTime(trip).text}
	{/if}
{/snippet}

{#snippet balance(order: OrderSummary, isCard: boolean)}
	{#if null !== order.receivableId}
		<span class="text-secondary">CC Nº {order.receivableId}</span>
	{:else if order.balanceDue < 0}
		<span class="text-credit">
			{`${isCard ? 'Saldo a favor' : 'A favor'} ${formatPesos(-order.balanceDue)}`}
		</span>
	{:else if 0 === order.balanceDue}
		<span class="text-secondary">Pagado</span>
	{:else}
		<span class="text-secondary">{isCard ? 'Saldo ' : ''}{formatPesos(order.balanceDue)}</span>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pedidos">
			{#snippet actions()}
				<HelpCallout label="Un pedido se crea al convertir una cotización">
					Un pedido se crea al convertir <a href={resolve('/(app)/cotizaciones')}>
						una cotización
					</a>.
				</HelpCallout>
				<ListAction label="Nueva cotización" href={resolve('/(app)/cotizaciones/nueva')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if isEmpty}
		<ListingEmpty><p>Aún no hay pedidos.</p></ListingEmpty>
	{:else}
		<ListSearchForm
			fieldNames={['novedad']}
			clearHref="{resolve('/(app)/pedidos')}?limpiar"
			dates={{ from: filters.from, to: filters.to }}
			kept={getSortParameters(filters)}
			allDatesLabel="Ver todos"
			text={{
				label: 'Nombre, teléfono, usuario (WA) o número',
				placeholder: 'Ej. Restrepo, 310 442 o 604',
				value: filters.text
			}}
		>
			{#snippet fields()}
				<Chip
					id="search-novedad"
					name="novedad"
					value="1"
					label="Solo con novedad"
					checked={true === filters.hasIncident}
				/>
			{/snippet}
		</ListSearchForm>

		{#if 0 === data.orders.length}
			<ListingEmpty><p>Ningún pedido coincide con estos filtros.</p></ListingEmpty>
		{:else}
			{#each data.orders as order (order.id)}
				<ListingCard href={openHref(order.id)}>
					{#snippet badges()}{@render statusBadges(order)}{/snippet}
					#{order.id} · {order.clientName}
					{#snippet secondary()}
						<div>{formatLongDay(order.eventDate)}</div>
						<div class="delivery">
							{@render method(order)}
							{@render delivery(order)}
						</div>
						<div>{@render balance(order, true)}</div>
					{/snippet}
					{#snippet amount()}{formatPesos(order.orderTotal)}{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.orders}
				rowKey={(order) => order.id}
				active={sort}
				href={(order) => openHref(order.id)}
			>
				{#snippet cell(order, column)}
					{#if 'id' === column.key}
						<b class="figure">{order.id}</b>
					{:else if 'client' === column.key}
						{order.clientName}
					{:else if 'date' === column.key}
						{formatLongDay(order.eventDate)}
					{:else if 'delivery' === column.key}
						{@render delivery(order)}
					{:else if 'method' === column.key}
						{@render method(order)}
					{:else if 'total' === column.key}
						<b class="figure">{formatPesos(order.orderTotal)}</b>
					{:else}
						{@render balance(order, false)}
					{/if}
				{/snippet}
				{#snippet badges(order)}{@render statusBadges(order)}{/snippet}
			</ListingTable>
			<ListCount>{countLabel}</ListCount>
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.delivery {
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}
</style>
