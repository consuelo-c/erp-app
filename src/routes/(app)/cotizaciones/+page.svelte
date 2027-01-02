<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge, { QUOTE_STATE_TONES } from '#lib/components/Badge.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import LabelledNotesMark from '#lib/components/LabelledNotesMark.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatLongDay } from '#lib/datetime.ts';
	import { formatListCount, formatPesos } from '#lib/format.ts';
	import { QUOTE_STATE_LABELS } from '#lib/labels.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import type { QuoteSummary } from '#lib/server/services/quotes.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const sort = $derived(getActiveSort(filters));

	const COLUMNS: ListingColumn[] = [
		{ key: 'id', label: '#', sort: 'id' },
		{ key: 'client', label: 'Cliente', main: true },
		{ key: 'date', label: 'Evento', sort: 'date' },
		{ key: 'validUntil', label: 'Válida hasta' },
		{ key: 'status', label: 'Estado', sort: 'status', badges: true },
		{ key: 'total', label: 'Total', end: true }
	];

	const countLabel = $derived(
		formatListCount(data.total, ['cotización', 'cotizaciones'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);

	function quoteHref(quote: QuoteSummary): string {
		return resolve('/(app)/cotizaciones/[id]', { id: String(quote.id) });
	}
</script>

<svelte:head>
	<title>Cotizaciones · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badge(quote: QuoteSummary)}
	<span class="badges">
		<Badge tone={QUOTE_STATE_TONES[quote.state]}>{QUOTE_STATE_LABELS[quote.state]}</Badge>
		{#if quote.hasNotes}<LabelledNotesMark />{/if}
	</span>
{/snippet}

{#snippet eventDate(quote: QuoteSummary)}
	{#if null === quote.eventDate}
		<span class="secondary">Sin fecha</span>
	{:else}
		{formatLongDay(quote.eventDate)}
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cotizaciones">
			{#snippet actions()}
				<ListAction label="Nueva cotización" href={resolve('/(app)/cotizaciones/nueva')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if !data.hasQuotes}
		<div class="empty">
			<p>Aún no hay cotizaciones.</p>
		</div>
	{:else}
		<ListSearchForm
			clearHref="{resolve('/(app)/cotizaciones')}?limpiar"
			dates={{ from: filters.from, to: filters.to }}
			kept={getSortParameters(filters)}
			allDatesLabel="Ver todas"
			text={{
				label: 'Nombre, teléfono, usuario (WA) o número',
				placeholder: 'Ej. Postobón, 576 5100 o 604',
				value: filters.text
			}}
		/>

		{#if 0 === data.quotes.length}
			<div class="none">
				<p>Ninguna cotización coincide con estos filtros.</p>
			</div>
		{:else}
			{#each data.quotes as quote (quote.id)}
				<ListingCard href={quoteHref(quote)}>
					{#snippet badges()}{@render badge(quote)}{/snippet}
					#{quote.id} · {quote.clientName}
					{#snippet secondary()}
						<div>{@render eventDate(quote)}</div>
						<div>Válida hasta {formatLongDay(quote.validUntil)}</div>
						{#if quote.isTransportPending}<div>Sin transporte</div>{/if}
					{/snippet}
					{#snippet amount()}{formatPesos(quote.quoteTotal)}{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.quotes}
				rowKey={(quote) => quote.id}
				active={sort}
				href={quoteHref}
			>
				{#snippet cell(quote, column)}
					{#if 'id' === column.key}
						<b class="figure">{quote.id}</b>
					{:else if 'client' === column.key}
						{quote.clientName}
					{:else if 'date' === column.key}
						{@render eventDate(quote)}
					{:else if 'validUntil' === column.key}
						{formatLongDay(quote.validUntil)}
					{:else}
						<b class="figure">{formatPesos(quote.quoteTotal)}</b>
						{#if quote.isTransportPending}
							<div class="secondary">Sin transporte</div>
						{/if}
					{/if}
				{/snippet}
				{#snippet badges(quote)}{@render badge(quote)}{/snippet}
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

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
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

	.secondary {
		color: var(--text-secondary);
	}
</style>
